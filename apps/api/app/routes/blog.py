"""
Blog generation endpoints.

Authorization:
- Blog generation requires content.create permission in the organization
- Pass the organization ID via X-Organization-ID header for org-scoped access
"""

import asyncio
import json
import logging
import threading
import uuid
from datetime import datetime
from functools import partial
from typing import Any, AsyncIterator, Dict, List

from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.encoders import jsonable_encoder
from fastapi.responses import StreamingResponse

from src.blog.make_blog import (
    RESEARCH_NOT_SET_UP,
    BlogGenerationError,
    generate_blog_post,
    generate_blog_post_with_research,
    post_process_blog_post,
)
from src.blog.stages import (
    OnStage,
    StageEvent,
    StageName,
    ignore_stage,
)
from src.brand.storage import get_brand_voice_storage
from src.config import get_default_llm_provider, get_settings
from src.fact_checking.fact_checker import check_facts
from src.organizations import AuthorizationContext
from src.research.web_researcher import ResearchNotConfigured
from src.seo.optimization_loop import optimize_until_threshold
from src.seo.serp_analyzer import analyze_serp
from src.text_generation.core import (
    GenerationOptions,
    RateLimitError,
    TextGenerationError,
    create_provider_from_env,
)
from src.types.seo import SEOOptimizationResult, SEOThresholds
from src.webhooks import webhook_service

from ..auth import verify_api_key
from ..dependencies import require_content_creation
from ..error_handlers import sanitize_error_message
from ..middleware import (
    check_generation_rate_limit,
    increment_usage_for_operation,
    require_pro_tier,
    require_quota,
    require_starter_tier,
)
from ..models import BlogGenerationRequest
from ..storage import conversations
from ..websocket import manager

logger = logging.getLogger(__name__)

router = APIRouter(tags=["blog"])

# Seconds of silence before the stream sends a comment, so that no proxy
# between here and the browser takes a long section for a dead connection.
STREAM_KEEPALIVE_SECONDS = 15


@router.post(
    "/generate-blog",
    status_code=status.HTTP_201_CREATED,
    summary="Generate a blog post",
    description="""
Generate an AI-powered blog post on any topic.

The generated blog includes:
- SEO-optimized title and description
- Structured sections with subtopics
- Relevant tags
- Optional web research integration
- Proofreading and humanization passes

**Quota Usage**: Each blog generation counts as 1 generation toward your monthly limit.

**Authorization:** Requires content.create permission in the organization.
Pass the organization ID via X-Organization-ID header.
    """,
    responses={
        201: {
            "description": "Blog post generated successfully",
            "content": {
                "application/json": {
                    "example": {
                        "success": True,
                        "type": "blog",
                        "content": {
                            "title": "The Future of AI in Healthcare",
                            "description": "Explore how AI is transforming patient care...",
                            "date": "2024-01-24",
                            "tags": ["AI", "Healthcare"],
                            "sections": [
                                {
                                    "title": "Introduction",
                                    "subtopics": [
                                        {
                                            "title": "The AI Revolution",
                                            "content": "..."
                                        }
                                    ]
                                }
                            ]
                        }
                    }
                }
            }
        },
        400: {"description": "Invalid request parameters"},
        401: {"description": "Missing or invalid API key"},
        403: {"description": "Insufficient permissions"},
        429: {"description": "Rate limit or quota exceeded"},
        502: {"description": "AI provider error"},
    }
)
async def generate_blog(
    request: BlogGenerationRequest,
    auth_ctx: AuthorizationContext = Depends(require_content_creation),
):
    """
    Generate a blog post.

    Args:
        request: The blog generation request parameters.
        auth_ctx: The authorization context with user and org info.

    Returns:
        The generated blog post content.
    """
    _log_request(request, auth_ctx)
    try:
        provider_type = await _check_request(request, auth_ctx.user_id)
        return await _write_post(request, auth_ctx, provider_type)
    except Exception as e:
        raise _http_error(e) from e


@router.post(
    "/generate-blog/stream",
    summary="Generate a blog post, reporting each stage",
    description="""
The same request as `POST /generate-blog`, answered with Server-Sent Events while
the post is written.

- `plan`: `{"stages": [...]}`, the stages this request goes through, in order
- `stage`: `{"stage", "status": "started" | "done" | "skipped"}`, with `current`
  and `total` for a stage in parts, and `reason` for a skipped one
- `complete`: the body `POST /generate-blog` returns
- `error`: `{"status", "detail"}`, the status that endpoint would have answered

A request that is refused before writing starts (sign-in, plan, quota, rate limit,
invalid input) gets an ordinary HTTP error, not a stream. Closing the connection
stops the writing, and a post that didn't finish doesn't count toward the quota.
    """,
    responses={
        200: {
            "description": "Stages, then the finished post",
            "content": {"text/event-stream": {}},
        },
        400: {"description": "Invalid request parameters"},
        401: {"description": "Missing or invalid API key"},
        403: {"description": "Insufficient permissions"},
        429: {"description": "Rate limit or quota exceeded"},
    },
)
async def generate_blog_stream(
    request: BlogGenerationRequest,
    auth_ctx: AuthorizationContext = Depends(require_content_creation),
) -> StreamingResponse:
    """Generate a blog post and stream its stages."""
    _log_request(request, auth_ctx)
    try:
        provider_type = await _check_request(request, auth_ctx.user_id)
    except Exception as e:
        raise _http_error(e) from e
    return StreamingResponse(
        _stream_post(request, auth_ctx, provider_type),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


def _planned_stages(request: BlogGenerationRequest) -> List[StageName]:
    """The stages this request goes through, in order."""
    stages: Dict[StageName, bool] = {
        "research": request.research,
        "outline": True,
        "sections": True,
        "proofread": request.proofread,
        "humanize": request.humanize,
        "seo": request.seo_optimize,
        "fact_check": request.fact_check,
    }
    return [stage for stage, wanted in stages.items() if wanted]


async def _check_request(request: BlogGenerationRequest, user_id: str) -> str:
    """Refuse what this user or server can't do, before spending on generation.

    Returns the provider to write with.
    """
    # Enforce per-user generation rate limit BEFORE any expensive work.
    # This prevents a single user from overwhelming the LLM backend.
    await check_generation_rate_limit(user_id)

    # Paid-tier features, checked BEFORE quota so we never decrement quota
    # for gated features. Research mode is sold from the Starter plan up;
    # brand voice is a Pro feature (see PRICING_TIERS / the pricing page).
    # The SEO loop and fact-check are Pro too; gate them here, not after
    # the post has been written, or a lower tier pays for a full
    # generation with our tokens and gets a 403 instead of the draft.
    if request.brand_profile_id or request.seo_optimize or request.fact_check:
        await require_pro_tier(user_id)
    elif request.research:
        await require_starter_tier(user_id)

    # Enforce quota before doing any expensive generation work.
    # We call the dependency directly so we reuse the already-authenticated user_id.
    await require_quota(user_id)

    # Refuse someone else's conversation before spending on generation.
    if not await conversations.verify_ownership(request.conversation_id, user_id):
        raise PermissionError("Not authorized for this conversation")

    provider_type = request.provider_type or get_default_llm_provider()
    if provider_type not in get_settings().llm.available_providers:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Provider not configured: {provider_type}",
        )
    return provider_type


async def _write_post(
    request: BlogGenerationRequest,
    auth_ctx: AuthorizationContext,
    provider_type: str,
    on_stage: OnStage = ignore_stage,
) -> Dict[str, Any]:
    """Write the post and record it; the response body of both endpoints.

    Args:
        request: The blog generation request parameters.
        auth_ctx: The authorization context with user and org info.
        provider_type: The provider to write with.
        on_stage: Told about each stage; called from worker threads.
    """
    user_id = auth_ctx.user_id
    skipped_stages: List[Dict[str, str]] = []

    def report(event: StageEvent) -> None:
        if event.status == "skipped":
            skipped_stages.append({"stage": event.stage, "reason": event.reason or ""})
        on_stage(event)

    # Create generation options
    options = GenerationOptions(
        temperature=0.7,
        max_tokens=4000,
        top_p=0.9,
        frequency_penalty=0.0,
        presence_penalty=0.0,
    )

    brand_voice = None
    if request.brand_profile_id:
        try:
            storage = get_brand_voice_storage()
            fingerprint = await storage.get_fingerprint(user_id, request.brand_profile_id)
            if fingerprint and fingerprint.voice_summary:
                brand_voice = fingerprint.voice_summary
        except Exception as e:
            logger.debug("Failed to load brand voice fingerprint: %s", e)

    # Generate blog post (run sync functions in thread pool to avoid blocking)
    if request.research:
        blog_post = await asyncio.to_thread(
            partial(
                generate_blog_post_with_research,
                title=request.topic,
                keywords=request.keywords,
                tone=request.tone,
                brand_voice=brand_voice,
                provider_type=provider_type,
                options=options,
                on_stage=report,
                write_without_sources=True,
            )
        )
    else:
        blog_post = await asyncio.to_thread(
            partial(
                generate_blog_post,
                title=request.topic,
                keywords=request.keywords,
                tone=request.tone,
                brand_voice=brand_voice,
                provider_type=provider_type,
                options=options,
                on_stage=report,
            )
        )

    # Post-process blog post (run sync functions in thread pool)
    if request.proofread or request.humanize:
        provider = await asyncio.to_thread(create_provider_from_env, provider_type)
        blog_post = await asyncio.to_thread(
            partial(
                post_process_blog_post,
                blog_post=blog_post,
                proofread=request.proofread,
                humanize=request.humanize,
                provider=provider,
                options=options,
                on_stage=report,
            )
        )

    # SEO optimization loop (Pro tier, opt-in)
    seo_result = None
    if request.seo_optimize:
        await require_pro_tier(user_id)
        report(StageEvent("seo", "started"))
        try:
            seo_thresholds = (
                SEOThresholds(**request.seo_thresholds)
                if request.seo_thresholds
                else SEOThresholds()
            )
            # Run SERP analysis for the primary keyword
            primary_keyword = request.keywords[0] if request.keywords else request.topic
            provider = await asyncio.to_thread(create_provider_from_env, provider_type)
            serp = await asyncio.to_thread(
                partial(
                    analyze_serp,
                    primary_keyword,
                    provider=provider,
                    options=options,
                )
            )
            # Run optimization loop
            seo_result = await asyncio.to_thread(
                partial(
                    optimize_until_threshold,
                    blog_post=blog_post,
                    keyword=primary_keyword,
                    serp_analysis=serp,
                    thresholds=seo_thresholds,
                    provider_type=provider_type,
                    options=options,
                )
            )
            logger.info(
                "SEO optimization complete: score=%.1f passed=%s passes=%d",
                seo_result.score.overall_score,
                seo_result.passed,
                seo_result.passes_used,
            )
            report(StageEvent("seo", "done"))
        except Exception as e:
            logger.warning("SEO optimization failed, continuing without: %s", e)
            reason = (
                "The SEO pass didn't work this time."
                if get_settings().research.has_serp_analysis
                else "Google results aren't set up on this server."
            )
            report(StageEvent("seo", "skipped", reason=reason))

    # Fact-checking (Pro tier, opt-in)
    fact_check_result = None
    if request.fact_check:
        await require_pro_tier(user_id)
        report(StageEvent("fact_check", "started"))
        try:
            # Gather sources from blog post if available
            blog_sources = [
                {"title": str(getattr(s, "title", "")), "url": str(getattr(s, "url", "")),
                 "snippet": str(getattr(s, "snippet", ""))}
                for s in getattr(blog_post, "sources", []) or []
            ]
            full_text = "\n\n".join(
                subtopic.content or ""
                for section in blog_post.sections
                for subtopic in section.subtopics
            )
            fact_check_result = await asyncio.to_thread(
                partial(
                    check_facts,
                    content=full_text,
                    sources=blog_sources if blog_sources else None,
                    provider_type=provider_type,
                    options=options,
                )
            )
            logger.info(
                "Fact-check complete: confidence=%.2f verified=%d contradicted=%d",
                fact_check_result.overall_confidence,
                fact_check_result.verified_count,
                fact_check_result.contradicted_count,
            )
            report(StageEvent("fact_check", "done"))
        except Exception as e:
            logger.warning("Fact-checking failed, continuing without: %s", e)
            reason = (
                RESEARCH_NOT_SET_UP
                if isinstance(e, ResearchNotConfigured)
                else "The fact check didn't work this time."
            )
            report(StageEvent("fact_check", "skipped", reason=reason))

    # Convert blog post to JSON-serializable format
    blog_post_data = {
        "title": blog_post.title,
        "description": blog_post.description,
        "date": blog_post.date,
        "image": blog_post.image,
        "tags": blog_post.tags,
        "sections": [],
    }

    sources = []
    for s in getattr(blog_post, "sources", []) or []:
        try:
            sources.append(
                {
                    "id": int(getattr(s, "id", 0) or 0),
                    "title": str(getattr(s, "title", "") or ""),
                    "url": str(getattr(s, "url", "") or ""),
                    "snippet": str(getattr(s, "snippet", "") or ""),
                    "provider": str(getattr(s, "provider", "") or ""),
                }
            )
        except Exception:
            continue
    if sources:
        blog_post_data["sources"] = sources

    for section in blog_post.sections:
        section_data = {"title": section.title, "subtopics": []}

        for subtopic in section.subtopics:
            subtopic_data = {"title": subtopic.title, "content": subtopic.content}
            section_data["subtopics"].append(subtopic_data)

        blog_post_data["sections"].append(section_data)

    if seo_result:
        blog_post_data["seo_score"] = {
            "overall_score": seo_result.score.overall_score,
            "topic_coverage": seo_result.score.topic_coverage,
            "term_usage": seo_result.score.term_usage,
            "structure_score": seo_result.score.structure_score,
            "readability_score": seo_result.score.readability_score,
            "word_count_score": seo_result.score.word_count_score,
            "passed": seo_result.passed,
            "passes_used": seo_result.passes_used,
            "suggestions_applied": seo_result.suggestions_applied,
        }

    if fact_check_result:
        blog_post_data["fact_check"] = {
            "overall_confidence": fact_check_result.overall_confidence,
            "verified_count": fact_check_result.verified_count,
            "unverified_count": fact_check_result.unverified_count,
            "contradicted_count": fact_check_result.contradicted_count,
            "summary": fact_check_result.summary,
            "claims": [
                {
                    "text": v.claim.text,
                    "status": v.status.value,
                    "confidence": v.confidence,
                    "explanation": v.explanation,
                    "supporting_sources": v.supporting_sources,
                }
                for v in fact_check_result.claims
            ],
        }

    # Add user message to conversation (with persistence and ownership)
    user_message = {
        "role": "user",
        "content": "Generate a blog post",  # Sanitized - don't log actual topic
        "timestamp": datetime.now().isoformat(),
    }
    await conversations.append(request.conversation_id, user_message, user_id=user_id)

    # Add assistant message to conversation (with persistence)
    assistant_message = {
        "role": "assistant",
        "content": f"Generated blog post: {blog_post.title[:50]}",  # Truncated
        "timestamp": datetime.now().isoformat(),
    }
    await conversations.append(request.conversation_id, assistant_message, user_id=user_id)

    # Send messages via WebSocket
    await manager.send_message(
        {"type": "message", **user_message}, request.conversation_id
    )
    await manager.send_message(
        {"type": "message", **assistant_message}, request.conversation_id
    )

    # Org-level usage tracking (if in org context)
    if auth_ctx.organization_id:
        await increment_usage_for_operation(
            user_id=auth_ctx.organization_id,
            operation_type="blog_org",
            tokens_used=4000,
            metadata={
                "actual_user": user_id,
                "topic": request.topic[:50],
            },
        )

    # Increment usage quota after successful generation
    await increment_usage_for_operation(
        user_id=user_id,
        operation_type="blog",
        tokens_used=4000,  # Estimated tokens
        metadata={
            "topic": request.topic[:50],
            "research": request.research,
            "provider_type": provider_type,
        },
    )

    # Calculate word count for webhook
    word_count = sum(
        len(subtopic.content.split())
        for section in blog_post.sections
        for subtopic in section.subtopics
    )

    # Emit webhook event for content generation (non-blocking)
    content_id = str(uuid.uuid4())
    try:
        await webhook_service.emit_content_generated(
            user_id=user_id,
            content_type="blog",
            title=blog_post.title,
            content_id=content_id,
            word_count=word_count,
            metadata={
                "topic": request.topic[:100],
                "tone": request.tone,
                "research": request.research,
                "keywords": request.keywords[:5] if request.keywords else [],
            },
        )
    except Exception as webhook_error:
        # Best-effort: never fail the main request if webhook emission fails.
        logger.warning(f"Failed to emit webhook: {webhook_error}")

    logger.info(f"Blog generated successfully: {blog_post.title}")
    return {
        "success": True,
        "type": "blog",
        "content": blog_post_data,
        "skipped_stages": skipped_stages,
    }


def _http_error(e: Exception) -> HTTPException:
    """The response for an error raised while checking or writing a request."""
    if isinstance(e, HTTPException):
        # Preserve explicit HTTP errors (e.g., quota/auth failures).
        return e
    if isinstance(e, ValueError):
        logger.warning(f"Validation error in blog generation: {str(e)}")
        return HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=sanitize_error_message(str(e)),
        )
    if isinstance(e, RateLimitError):
        logger.warning(f"Rate limit exceeded in blog generation: {str(e)}")
        return HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=f"Rate limit exceeded. Please wait {e.wait_time or 60:.0f}s before retrying.",
        )
    if isinstance(e, TextGenerationError):
        logger.error(f"Text generation error in blog: {str(e)}")
        return HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Failed to generate content from AI provider. Please try again.",
        )
    if isinstance(e, BlogGenerationError):
        logger.error(f"Blog generation error: {str(e)}")
        return HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to generate blog post. Please try again later.",
        )
    if isinstance(e, PermissionError):
        return HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You don't have access to this conversation",
        )
    # Defensive catch-all: BaseHTTPMiddleware can surface exceptions as
    # ExceptionGroups; normalize to a 500 response for clients/tests.
    logger.error(f"Unexpected error generating blog: {str(e)}", exc_info=e)
    return HTTPException(
        status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        detail="An unexpected error occurred. Please try again later.",
    )


def _log_request(request: BlogGenerationRequest, auth_ctx: AuthorizationContext) -> None:
    logger.info(
        f"Blog generation requested by user: {auth_ctx.user_id[:8]}... "
        f"in org {auth_ctx.organization_id}, topic_length: {len(request.topic)}"
    )


def _sse(event: str, data: Dict[str, Any]) -> str:
    return f"event: {event}\ndata: {json.dumps(jsonable_encoder(data))}\n\n"


async def _stream_post(
    request: BlogGenerationRequest,
    auth_ctx: AuthorizationContext,
    provider_type: str,
) -> AsyncIterator[str]:
    """Write the post, sending each stage as it happens and then the result.

    Everything lives in this one request, so it works where the next request may
    reach another server.
    """
    loop = asyncio.get_running_loop()
    events: asyncio.Queue = asyncio.Queue()
    reader_left = threading.Event()

    def on_stage(event: StageEvent) -> None:
        if reader_left.is_set():
            # Stops the worker thread before its next model call.
            raise asyncio.CancelledError
        loop.call_soon_threadsafe(events.put_nowait, event)

    writing = asyncio.create_task(
        _write_post(request, auth_ctx, provider_type, on_stage)
    )
    writing.add_done_callback(lambda _: events.put_nowait(None))
    try:
        yield _sse("plan", {"stages": _planned_stages(request)})
        while True:
            try:
                event = await asyncio.wait_for(events.get(), STREAM_KEEPALIVE_SECONDS)
            except asyncio.TimeoutError:
                yield ": still writing\n\n"
                continue
            if event is None:
                break
            yield _sse("stage", event.to_dict())
        yield _sse("complete", writing.result())
    except Exception as e:
        error = _http_error(e)
        yield _sse("error", {"status": error.status_code, "detail": error.detail})
    finally:
        reader_left.set()
        writing.cancel()
