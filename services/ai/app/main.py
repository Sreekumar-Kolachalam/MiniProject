"""StudyPilot AI / data service entry point."""

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from typing import Annotated

import httpx
from fastapi import Depends, FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

from .account import router as account_router
from .ai import router as ai_router
from .announcements import router as announcements_router
from .assistant.router import router as assistant_router
from .auth import CurrentUser, current_user, get_supabase
from .config import get_settings
from .learner.router import router as learner_router
from .llm.router import router as llm_router
from .note_pages import router as note_pages_router
from .notes import router as notes_router
from .papers import router as papers_router
from .plans import router as plans_router
from .search import router as search_router
from .subjects import router as subjects_router
from .supabase import Supabase
from .telegram import router as telegram_router
from .tutor.router import router as tutor_router

SERVICE_NAME = "studypilot-ai"
VERSION = "0.1.0"


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    async with httpx.AsyncClient(timeout=10) as client:
        app.state.http = client
        yield


def create_app(allowed_origins: list[str]) -> FastAPI:
    app = FastAPI(title="StudyPilot AI service", version=VERSION, lifespan=lifespan)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=allowed_origins,
        allow_methods=["GET", "POST", "DELETE"],
        allow_headers=["Authorization", "Content-Type"],
    )
    app.get("/health")(health)
    app.get("/me")(me)
    app.include_router(papers_router)
    app.include_router(subjects_router)
    app.include_router(plans_router)
    app.include_router(account_router)
    app.include_router(notes_router)
    app.include_router(note_pages_router)
    app.include_router(announcements_router)
    app.include_router(telegram_router)
    app.include_router(search_router)
    app.include_router(ai_router)
    app.include_router(assistant_router)
    app.include_router(llm_router)
    app.include_router(learner_router)
    app.include_router(tutor_router)
    return app


class Health(BaseModel):
    status: str
    service: str
    version: str


class College(BaseModel):
    id: str
    name: str


class Me(BaseModel):
    id: str
    email: str | None
    name: str | None
    role: str
    branch: str | None
    semester: int | None
    reputation: int
    college: College | None


def health() -> Health:
    """Liveness check used by local dev, CI and the hosting platform. No auth."""
    return Health(status="ok", service=SERVICE_NAME, version=VERSION)


async def me(
    user: Annotated[CurrentUser, Depends(current_user)],
    supabase: Annotated[Supabase, Depends(get_supabase)],
) -> Me:
    """The caller's own profile. Used by the web app as a connection check."""
    profile = await supabase.get_profile(user.access_token, user.id)
    if profile is None:
        raise HTTPException(status_code=404, detail="Profile not found")
    return Me(email=user.email, **profile)


def _origins() -> list[str]:
    try:
        return get_settings().allowed_origins
    except RuntimeError:
        return []  # settings errors surface on the first request that needs them


app = create_app(_origins())
