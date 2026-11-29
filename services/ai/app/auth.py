"""Every protected endpoint depends on `current_user`: no valid Supabase token -> 401."""

from collections.abc import AsyncIterator
from dataclasses import dataclass
from typing import Annotated

import httpx
from fastapi import Depends, HTTPException, Request, status

from .config import Settings, get_settings
from .supabase import Supabase


@dataclass(frozen=True)
class CurrentUser:
    id: str
    email: str | None
    access_token: str


async def get_http_client(request: Request) -> AsyncIterator[httpx.AsyncClient]:
    """The shared client created at startup (see main.lifespan)."""
    yield request.app.state.http


def get_supabase(
    settings: Annotated[Settings, Depends(get_settings)],
    client: Annotated[httpx.AsyncClient, Depends(get_http_client)],
) -> Supabase:
    return Supabase(settings, client)


def bearer_token(authorization: str | None) -> str | None:
    """'Bearer abc' -> 'abc'; anything else -> None."""
    if not authorization:
        return None
    scheme, _, token = authorization.partition(" ")
    if scheme.lower() != "bearer" or not token.strip():
        return None
    return token.strip()


def _unauthorized(detail: str) -> HTTPException:
    return HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail=detail,
        headers={"WWW-Authenticate": "Bearer"},
    )


async def current_user(
    request: Request, supabase: Annotated[Supabase, Depends(get_supabase)]
) -> CurrentUser:
    token = bearer_token(request.headers.get("authorization"))
    if token is None:
        raise _unauthorized("Missing bearer token")
    user = await supabase.get_user(token)
    if not user or not user.get("id"):
        raise _unauthorized("Invalid or expired token")
    return CurrentUser(id=user["id"], email=user.get("email"), access_token=token)
