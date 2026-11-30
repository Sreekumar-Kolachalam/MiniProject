"""Endpoints for a student's own AI key (change request #11, decision 0016).

The key comes in once (HTTPS), is tested with one tiny call to the provider, and is saved in
Supabase Vault through a service-role function. It is never logged, never returned, and only
the last 4 characters are shown back.
"""

import re
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field, field_validator

from ..auth import CurrentUser, current_user, get_supabase
from ..ratelimit import rate_limit
from ..supabase import Supabase
from .providers import PROVIDERS, ProviderError, user_provider

router = APIRouter(prefix="/llm", tags=["llm"])
TEST_SYSTEM = "You are a connection test. Reply with the single word OK."
TEST_PROMPT = "Reply with OK."
MODEL_NAME = re.compile(r"^[A-Za-z0-9._:/@-]{1,100}$")


class ProviderOut(BaseModel):
    id: str
    label: str
    example_model: str


class KeyIn(BaseModel):
    provider: str
    model: str = Field(default="", max_length=100)
    api_key: str = Field(min_length=10, max_length=400)

    @field_validator("api_key")
    @classmethod
    def no_spaces(cls, v: str) -> str:
        v = v.strip()
        if any(c.isspace() for c in v):
            raise ValueError("The key shouldn't contain spaces or line breaks")
        return v

    @field_validator("model")
    @classmethod
    def model_name(cls, v: str) -> str:
        v = v.strip()
        if v and not MODEL_NAME.match(v):
            raise ValueError("That doesn't look like a model name")
        return v


class KeySaved(BaseModel):
    provider: str
    model: str
    key_hint: str


def key_hint(api_key: str) -> str:
    """The last 4 characters, the only part ever shown again."""
    return api_key[-4:]


@router.get("/providers")
async def providers() -> list[ProviderOut]:
    return [
        ProviderOut(id=p.id, label=p.label, example_model=p.example_model)
        for p in PROVIDERS.values()
    ]


@router.post("/key", dependencies=[Depends(rate_limit("llm_key"))])
async def save_key(
    body: KeyIn,
    user: Annotated[CurrentUser, Depends(current_user)],
    supabase: Annotated[Supabase, Depends(get_supabase)],
) -> KeySaved:
    info = PROVIDERS.get(body.provider)
    if info is None:
        raise HTTPException(status_code=400, detail="That AI provider isn't supported.")
    model = body.model or info.example_model
    try:
        provider = user_provider(supabase.http, info.id, model, body.api_key)
        await provider.generate(TEST_SYSTEM, TEST_PROMPT, max_tokens=16)
    except ProviderError as exc:
        raise HTTPException(status_code=400, detail=exc.reason) from exc
    hint = key_hint(body.api_key)
    await supabase.rpc_scalar(
        "save_llm_key",
        {
            "p_user": user.id,
            "p_provider": info.id,
            "p_model": model,
            "p_key": body.api_key,
            "p_hint": hint,
        },
    )
    return KeySaved(provider=info.id, model=model, key_hint=hint)


@router.delete("/key", status_code=204)
async def delete_key(
    user: Annotated[CurrentUser, Depends(current_user)],
    supabase: Annotated[Supabase, Depends(get_supabase)],
) -> None:
    await supabase.rpc_scalar("delete_llm_key", {"p_user": user.id})
