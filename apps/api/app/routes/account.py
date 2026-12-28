"""
Account endpoint: a signed-in user deletes their own account data.

Only a Clerk session may do this. An API key cannot, so a leaked key can't erase
an account. The web app calls this, then deletes the Clerk user.
"""

import logging
from typing import Annotated, Optional

from fastapi import APIRouter, Depends, Header, HTTPException, status

from app.auth import verify_api_key
from src.account import deletion

logger = logging.getLogger(__name__)

router = APIRouter(tags=["account"])


async def require_session_user(
    authorization: Annotated[Optional[str], Header(alias="Authorization")] = None,
    user_id: str = Depends(verify_api_key),
) -> str:
    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Sign in to delete your account; an API key can't do it.",
        )
    return user_id


@router.delete("/account")
async def delete_account(user_id: str = Depends(require_session_user)) -> dict:
    try:
        result = await deletion.delete_account(user_id)
    except deletion.AccountDeletionError as e:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"Your account was not deleted: {e}. Nothing was removed.",
        ) from e
    return {
        "deleted": True,
        "rows_deleted": result.rows_deleted,
        "subscriptions_cancelled": len(result.subscriptions_cancelled),
    }
