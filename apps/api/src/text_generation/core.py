"""
Core text generation functionality.
"""

import asyncio
import importlib.util
import logging
import os
from typing import Dict, Optional, Tuple

from tenacity import (
    RetryCallState,
    retry,
    retry_if_exception_type,
    stop_after_attempt,
    wait_exponential,
)

from ..types.providers import (
    AnthropicConfig,
    GeminiConfig,
    GenerationOptions,
    LLMProvider,
    OpenAIConfig,
    ProviderType,
)
from .rate_limiter import (
    OperationType,
    RateLimitExceededError,
    get_rate_limiter,
)

logger = logging.getLogger(__name__)

try:
    import openai  # type: ignore
except ImportError:  # pragma: no cover
    openai = None  # type: ignore

try:
    import anthropic  # type: ignore
except ImportError:  # pragma: no cover
    anthropic = None  # type: ignore

try:
    from google import genai  # type: ignore
    from google.genai import errors as genai_errors  # type: ignore
except ImportError:  # pragma: no cover
    genai = None  # type: ignore
    genai_errors = None  # type: ignore

# What a dropped connection or a timeout looks like when an SDK lets its HTTP
# client's own exception through. Some SDKs use httpx, some its fork httpx2.
_TRANSPORT_ERRORS: Tuple[type, ...] = (
    ConnectionError,
    TimeoutError,
    *(
        importlib.import_module(name).TransportError
        for name in ("httpx", "httpx2")
        if importlib.util.find_spec(name)
    ),
)


class TextGenerationError(Exception):
    """Exception raised for errors in the text generation process."""

    pass


class TransientProviderError(TextGenerationError):
    """The provider couldn't answer just now, but may if it is asked again."""

    def __init__(self, message: str, retry_after: Optional[float] = None):
        super().__init__(message)
        self.retry_after = retry_after


# ---------------------------------------------------------------------------
# Retries
# ---------------------------------------------------------------------------
# One policy for every provider. The SDKs' own retries are switched off, or a
# single failure would be tried 3 x 3 times.

MAX_RETRY_WAIT_SECONDS = 30
_backoff = wait_exponential(multiplier=2, max=MAX_RETRY_WAIT_SECONDS)


def _retry_wait(state: RetryCallState) -> float:
    """The wait the provider asked for, or 2 then 4 seconds if it named none."""
    error = state.outcome.exception() if state.outcome else None
    retry_after = getattr(error, "retry_after", None)
    if retry_after is None:
        return _backoff(state)
    return min(retry_after, MAX_RETRY_WAIT_SECONDS)


LLM_RETRY = retry(
    stop=stop_after_attempt(3),
    wait=_retry_wait,
    retry=retry_if_exception_type(TransientProviderError),
    reraise=True,
    before_sleep=lambda retry_state: logger.warning(
        "LLM call attempt %d failed (%s), retrying in %.1fs ...",
        retry_state.attempt_number,
        retry_state.outcome.exception() if retry_state.outcome else "unknown",
        retry_state.next_action.sleep if retry_state.next_action else 0,
    ),
)


def _retry_after_seconds(error: Exception) -> Optional[float]:
    """The Retry-After header of the response behind an SDK error, in seconds."""
    headers = getattr(getattr(error, "response", None), "headers", None)
    try:
        return max(0.0, float(headers["retry-after"]))
    except (KeyError, TypeError, ValueError):
        return None


def _status_error(name: str, status: int, error: Exception) -> TextGenerationError:
    """The error for an HTTP status: one worth retrying, or one that isn't."""
    if status in (401, 403):
        return TextGenerationError(f"{name} authentication failed: {error}")
    if status == 429:
        message = f"{name} rate limit exceeded: {error}"
        # An account out of credit also answers 429, and waiting won't fix that.
        if getattr(error, "code", None) == "insufficient_quota":
            return TextGenerationError(message)
        return TransientProviderError(message, _retry_after_seconds(error))
    message = f"{name} API error (status {status}): {error}"
    if status in (408, 409) or status >= 500:
        return TransientProviderError(message, _retry_after_seconds(error))
    return TextGenerationError(message)


def _sdk_error(name: str, sdk, error: Exception) -> TextGenerationError:
    """Turn an OpenAI or Anthropic SDK exception into ours.

    The two SDKs share their exception names.
    """

    def is_a(attr: str) -> bool:
        cls = getattr(sdk, attr, None)
        return isinstance(cls, type) and isinstance(error, cls)

    if is_a("APITimeoutError"):
        return TransientProviderError(
            f"{name} request timed out after {LLM_API_TIMEOUT}s: {error}"
        )
    if is_a("APIConnectionError") or isinstance(error, _TRANSPORT_ERRORS):
        return TransientProviderError(f"{name} connection error: {error}")

    status = getattr(error, "status_code", None)
    if is_a("AuthenticationError"):
        status = 401
    elif is_a("RateLimitError"):
        status = 429
    if isinstance(status, int):
        return _status_error(name, status, error)
    return TextGenerationError(f"{name} error: {error}")


class RateLimitError(TextGenerationError):
    """Exception raised when rate limit is exceeded."""

    def __init__(
        self,
        message: str,
        operation_type: Optional[OperationType] = None,
        wait_time: Optional[float] = None,
    ):
        super().__init__(message)
        self.operation_type = operation_type
        self.wait_time = wait_time


def generate_text(
    prompt: str,
    provider: LLMProvider,
    options: Optional[GenerationOptions] = None,
    operation_type: Optional[OperationType] = None,
    check_rate_limit: bool = True,
) -> str:
    """
    Generate text using the specified LLM provider.

    Args:
        prompt: The prompt to generate text from.
        provider: The LLM provider to use.
        options: Options for text generation.
        operation_type: Type of operation for rate limiting (e.g., 'analysis', 'generation').
        check_rate_limit: Whether to check rate limits before calling the provider.

    Returns:
        The generated text.

    Raises:
        TextGenerationError: If an error occurs during text generation.
        RateLimitError: If rate limit is exceeded.
    """
    options = options or GenerationOptions()
    op_type = operation_type or OperationType.DEFAULT

    # Check rate limit if enabled
    if check_rate_limit:
        try:
            # Run async rate limit check in sync context
            loop = asyncio.get_event_loop()
            if loop.is_running():
                # If we're in an async context, create a task
                future = asyncio.ensure_future(_check_rate_limit(op_type))
                # We can't await here in sync function, so we check synchronously
                rate_limiter = get_rate_limiter()
                if not rate_limiter.check_limit(op_type):
                    bucket = rate_limiter._buckets[op_type]
                    wait_time = bucket.get_wait_time()
                    limit = rate_limiter.get_limit(op_type)
                    logger.warning(
                        "Rate limit would be exceeded for %s: limit=%d/min, wait=%.2fs",
                        op_type.value,
                        limit,
                        wait_time,
                    )
                    raise RateLimitError(
                        f"Rate limit exceeded for {op_type.value}. "
                        f"Limit: {limit}/min. Please wait {wait_time:.2f}s before retrying.",
                        operation_type=op_type,
                        wait_time=wait_time,
                    )
                # Manually consume a token for sync context
                bucket = rate_limiter._buckets[op_type]
                bucket._refill()
                if bucket.tokens >= 1.0:
                    bucket.tokens -= 1.0
            else:
                # Run the async check synchronously
                loop.run_until_complete(_check_rate_limit(op_type))
        except RuntimeError:
            # No event loop running, create one
            asyncio.run(_check_rate_limit(op_type))
        except RateLimitExceededError as e:
            raise RateLimitError(
                str(e),
                operation_type=e.operation_type,
                wait_time=e.wait_time,
            ) from e

    if provider.type == "openai":
        return generate_with_openai(prompt, provider.config, options)
    elif provider.type == "anthropic":
        return generate_with_anthropic(prompt, provider.config, options)
    elif provider.type == "gemini":
        return generate_with_gemini(prompt, provider.config, options)
    else:
        raise TextGenerationError(f"Unsupported provider: {provider.type}")


async def _check_rate_limit(operation_type: OperationType) -> None:
    """Async helper to check rate limit."""
    rate_limiter = get_rate_limiter()
    await rate_limiter.acquire(operation_type=operation_type, wait=False)


async def generate_text_async(
    prompt: str,
    provider: LLMProvider,
    options: Optional[GenerationOptions] = None,
    operation_type: Optional[OperationType] = None,
    check_rate_limit: bool = True,
    wait_for_rate_limit: bool = True,
) -> str:
    """
    Generate text using the specified LLM provider (async version).

    This async version properly integrates with the rate limiter and can
    wait for rate limits to clear before proceeding.

    Args:
        prompt: The prompt to generate text from.
        provider: The LLM provider to use.
        options: Options for text generation.
        operation_type: Type of operation for rate limiting.
        check_rate_limit: Whether to check rate limits before calling the provider.
        wait_for_rate_limit: Whether to wait for rate limits to clear (if True)
                            or raise immediately (if False).

    Returns:
        The generated text.

    Raises:
        TextGenerationError: If an error occurs during text generation.
        RateLimitError: If rate limit is exceeded and wait_for_rate_limit is False.
    """
    options = options or GenerationOptions()
    op_type = operation_type or OperationType.DEFAULT

    # Check rate limit if enabled
    if check_rate_limit:
        try:
            rate_limiter = get_rate_limiter()
            await rate_limiter.acquire(
                operation_type=op_type,
                wait=wait_for_rate_limit,
            )
        except RateLimitExceededError as e:
            raise RateLimitError(
                str(e),
                operation_type=e.operation_type,
                wait_time=e.wait_time,
            ) from e

    # Run the synchronous generation in a thread pool
    loop = asyncio.get_running_loop()
    return await loop.run_in_executor(
        None,
        lambda: _generate_text_internal(prompt, provider, options),
    )


def _generate_text_internal(
    prompt: str,
    provider: LLMProvider,
    options: GenerationOptions,
) -> str:
    """Internal text generation without rate limiting."""
    if provider.type == "openai":
        return generate_with_openai(prompt, provider.config, options)
    elif provider.type == "anthropic":
        return generate_with_anthropic(prompt, provider.config, options)
    elif provider.type == "gemini":
        return generate_with_gemini(prompt, provider.config, options)
    else:
        raise TextGenerationError(f"Unsupported provider: {provider.type}")


# Default timeout for LLM API calls (in seconds)
LLM_API_TIMEOUT = int(os.environ.get("LLM_API_TIMEOUT", "60"))

# Models used when OPENAI_MODEL, ANTHROPIC_MODEL or GEMINI_MODEL is not set.
DEFAULT_OPENAI_MODEL = "gpt-6-luna"
DEFAULT_ANTHROPIC_MODEL = "claude-sonnet-5-5"
DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite"


def openai_request_params(model: str, prompt: str, max_tokens: int) -> dict:
    """Build the body of an OpenAI chat completion request.

    Current OpenAI models reason before they answer. They can reject sampling
    settings and max_tokens, so none are sent, and without "none" the
    reasoning would use up the token limit.
    """
    return {
        "model": model,
        "messages": [{"role": "user", "content": prompt}],
        "max_completion_tokens": max_tokens,
        "reasoning_effort": "none",
    }


def anthropic_request_params(model: str, prompt: str, max_tokens: int) -> dict:
    """Build the body of a Claude Messages request.

    Current Claude models reject sampling settings such as temperature and
    top_p, so none are sent. ANTHROPIC_EFFORT (default "low", which suits
    writing) sets how much the model thinks; set it to an empty string for
    an older model that doesn't accept an effort level.
    """
    params: dict = {
        "model": model,
        "max_tokens": max_tokens,
        "messages": [{"role": "user", "content": prompt}],
    }
    effort = os.environ.get("ANTHROPIC_EFFORT", "low").strip()
    if effort:
        # Sent as extra_body so it works whatever SDK version is installed.
        params["extra_body"] = {"output_config": {"effort": effort}}
    return params


def extract_anthropic_text(response) -> str:
    """Return the text of a Claude response.

    Current models can put thinking blocks before the text, so text blocks
    are read by type rather than by position.
    """
    if getattr(response, "stop_reason", None) == "refusal":
        raise TextGenerationError("Claude declined this request")
    if not response.content:
        raise TextGenerationError("Anthropic returned empty response (no content)")
    text = "".join(
        block.text
        for block in response.content
        if getattr(block, "type", None) == "text" and getattr(block, "text", None)
    )
    if not text:
        raise TextGenerationError("Anthropic returned empty text content")
    return text


_openai_clients: Dict[Tuple[str, int], "openai.OpenAI"] = {}
_anthropic_clients: Dict[Tuple[str, int], "anthropic.Anthropic"] = {}


def _get_openai_client(api_key: str, timeout: int):
    key = (api_key, timeout)
    client = _openai_clients.get(key)
    if client is None:
        if openai is None:
            raise TextGenerationError(
                "OpenAI package not installed. Install it with 'pip install openai'."
            )

        client = openai.OpenAI(api_key=api_key, timeout=timeout, max_retries=0)
        _openai_clients[key] = client
    return client


def _get_anthropic_client(api_key: str, timeout: int):
    key = (api_key, timeout)
    client = _anthropic_clients.get(key)
    if client is None:
        if anthropic is None:
            raise TextGenerationError(
                "Anthropic package not installed. Install it with 'pip install anthropic'."
            )

        client = anthropic.Anthropic(
            api_key=api_key, timeout=timeout, max_retries=0
        )
        _anthropic_clients[key] = client
    return client


def close_llm_clients() -> None:
    """Close any cached LLM clients (used during shutdown)."""
    for client in list(_openai_clients.values()):
        try:
            close = getattr(client, "close", None)
            if callable(close):
                close()
        except Exception as e:
            logger.warning("Failed to close OpenAI client: %s", e)
    for client in list(_anthropic_clients.values()):
        try:
            close = getattr(client, "close", None)
            if callable(close):
                close()
        except Exception as e:
            logger.warning("Failed to close Anthropic client: %s", e)
    _openai_clients.clear()
    _anthropic_clients.clear()


@LLM_RETRY
def generate_with_openai(
    prompt: str, config: OpenAIConfig, options: GenerationOptions
) -> str:
    """
    Generate text using OpenAI.

    Args:
        prompt: The prompt to generate text from.
        config: The OpenAI configuration.
        options: Options for text generation.

    Returns:
        The generated text.

    Raises:
        TextGenerationError: If an error occurs during text generation.
    """
    if openai is None:
        raise TextGenerationError(
            "OpenAI package not installed. Install it with 'pip install openai'."
        )

    try:
        client = _get_openai_client(config.api_key, LLM_API_TIMEOUT)
        response = client.chat.completions.create(
            **openai_request_params(config.model, prompt, options.max_tokens)
        )
    except Exception as e:
        raise _sdk_error("OpenAI", openai, e) from e

    # Validate response structure before accessing
    if not response.choices:
        raise TextGenerationError("OpenAI returned empty response (no choices)")
    if not response.choices[0].message or not response.choices[0].message.content:
        raise TextGenerationError("OpenAI returned empty message content")

    return response.choices[0].message.content


@LLM_RETRY
def generate_with_anthropic(
    prompt: str, config: AnthropicConfig, options: GenerationOptions
) -> str:
    """
    Generate text using Anthropic.

    Args:
        prompt: The prompt to generate text from.
        config: The Anthropic configuration.
        options: Options for text generation.

    Returns:
        The generated text.

    Raises:
        TextGenerationError: If an error occurs during text generation.
    """
    if anthropic is None:
        raise TextGenerationError(
            "Anthropic package not installed. Install it with 'pip install anthropic'."
        )

    try:
        client = _get_anthropic_client(config.api_key, LLM_API_TIMEOUT)
        response = client.messages.create(
            **anthropic_request_params(config.model, prompt, options.max_tokens)
        )
    except Exception as e:
        raise _sdk_error("Anthropic", anthropic, e) from e
    return extract_anthropic_text(response)


GEMINI_NOT_INSTALLED = (
    "The google-genai package is not installed. "
    "Install it with 'pip install -r requirements-gemini.txt'."
)


def gemini_request_config(options: GenerationOptions, timeout: int):
    """Build the settings of a Gemini request; `timeout` is in seconds."""
    return genai.types.GenerateContentConfig(
        temperature=options.temperature,
        top_p=options.top_p,
        max_output_tokens=options.max_tokens,
        http_options=genai.types.HttpOptions(
            timeout=timeout * 1000,
            retry_options=genai.types.HttpRetryOptions(attempts=1),
        ),
    )


def gemini_error(error: Exception) -> TextGenerationError:
    """Turn a google-genai exception into ours."""
    if isinstance(error, _TRANSPORT_ERRORS):
        return TransientProviderError(f"Gemini connection error: {error}")
    if genai_errors is not None and isinstance(error, genai_errors.APIError):
        return _status_error("Gemini", error.code, error)
    return TextGenerationError(f"Gemini error: {error}")


@LLM_RETRY
def generate_with_gemini(
    prompt: str, config: GeminiConfig, options: GenerationOptions
) -> str:
    """
    Generate text using Google's Gemini.

    Args:
        prompt: The prompt to generate text from.
        config: The Gemini configuration.
        options: Options for text generation.

    Returns:
        The generated text.

    Raises:
        TextGenerationError: If an error occurs during text generation.
    """
    if genai is None:
        raise TextGenerationError(GEMINI_NOT_INSTALLED)

    try:
        # Named because the SDK closes a client's connections when it is garbage
        # collected, which for an unnamed one is before the request.
        client = genai.Client(api_key=config.api_key)
        response = client.models.generate_content(
            model=config.model,
            contents=prompt,
            config=gemini_request_config(options, LLM_API_TIMEOUT),
        )
    except Exception as e:
        raise gemini_error(e) from e

    # Empty when the answer was blocked or the token limit left no room for text.
    if not response.text:
        raise TextGenerationError("Gemini returned empty response text")

    return response.text


def create_provider_from_env(provider_type: Optional[ProviderType] = None) -> LLMProvider:
    """
    Create a provider from environment variables.

    Args:
        provider_type: The type of provider to create.

    Returns:
        The created provider.

    Raises:
        TextGenerationError: If an error occurs during provider creation.
    """
    if not provider_type:
        # Imported lazily: src.config is heavy and core is imported widely.
        from src.config import get_default_llm_provider

        provider_type = get_default_llm_provider()

    if provider_type == "openai":
        api_key = os.environ.get("OPENAI_API_KEY")
        if not api_key:
            raise TextGenerationError("OPENAI_API_KEY environment variable not set")

        model = os.environ.get("OPENAI_MODEL") or DEFAULT_OPENAI_MODEL
        config = OpenAIConfig(api_key=api_key, model=model)
        return LLMProvider(type=provider_type, config=config)

    elif provider_type == "anthropic":
        api_key = os.environ.get("ANTHROPIC_API_KEY")
        if not api_key:
            raise TextGenerationError("ANTHROPIC_API_KEY environment variable not set")

        model = os.environ.get("ANTHROPIC_MODEL") or DEFAULT_ANTHROPIC_MODEL
        config = AnthropicConfig(api_key=api_key, model=model)
        return LLMProvider(type=provider_type, config=config)

    elif provider_type == "gemini":
        api_key = os.environ.get("GEMINI_API_KEY")
        if not api_key:
            raise TextGenerationError("GEMINI_API_KEY environment variable not set")

        model = os.environ.get("GEMINI_MODEL") or DEFAULT_GEMINI_MODEL
        config = GeminiConfig(api_key=api_key, model=model)
        return LLMProvider(type=provider_type, config=config)

    else:
        raise TextGenerationError(f"Unsupported provider type: {provider_type}")
