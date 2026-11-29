"""`complete()`: the one way the app talks to a model.

Order of checks (decision 0014): provider configured -> global kill switch -> redaction ->
cache -> the student's daily limit -> provider. Any "no" raises `AiUnavailable` with a reason
the UI can show; callers then keep their deterministic content.
"""

import hashlib
from dataclasses import dataclass

from ..privacy import redact
from ..supabase import Supabase, SupabaseError
from .providers import Provider, ProviderError

DAILY_LIMIT = 20
DAY = "86400 seconds"
DEFAULT_MAX_TOKENS = 800


class AiUnavailable(Exception):
    def __init__(self, reason: str) -> None:
        super().__init__(reason)
        self.reason = reason


@dataclass(frozen=True)
class Completion:
    text: str
    cached: bool


def input_hash(provider: Provider, system: str, prompt: str) -> str:
    key = "\x1f".join([provider.name, provider.model, system, prompt])
    return hashlib.sha256(key.encode()).hexdigest()


async def ai_switched_on(supabase: Supabase) -> bool:
    """The admins' kill switch (`app_flags.ai`). Missing row = on; unreadable = off."""
    try:
        rows = await supabase.select_as_service("app_flags", {"key": "eq.ai", "select": "enabled"})
    except SupabaseError:
        return False
    return bool(rows[0]["enabled"]) if rows else True


async def complete(
    supabase: Supabase,
    provider: Provider | None,
    prompt: str,
    *,
    system: str,
    user_id: str | None,
    max_tokens: int = DEFAULT_MAX_TOKENS,
) -> Completion:
    """Model text for `prompt`. `user_id=None` is for system jobs (no per-student limit)."""
    if provider is None:
        raise AiUnavailable("AI is not set up on this server")
    if not await ai_switched_on(supabase):
        raise AiUnavailable("AI features are switched off right now")

    prompt = redact(prompt)
    key = input_hash(provider, system, prompt)
    cached = await supabase.select_as_service(
        "llm_cache", {"input_hash": f"eq.{key}", "select": "output"}
    )
    if cached:
        return Completion(cached[0]["output"], cached=True)

    if user_id is not None:
        allowed = await supabase.rpc_scalar(
            "hit_rate_limit",
            {"p_user": user_id, "p_action": "ai", "p_limit": DAILY_LIMIT, "p_window": DAY},
        )
        if allowed is False:
            raise AiUnavailable(f"You have used today's {DAILY_LIMIT} AI requests")

    try:
        text = await provider.generate(system, prompt, max_tokens)
    except ProviderError as exc:
        raise AiUnavailable("The AI model is not answering right now") from exc
    if not text:
        raise AiUnavailable("The AI model gave an empty answer")
    await supabase.upsert_as_service(
        "llm_cache",
        [{"input_hash": key, "provider": provider.name, "model": provider.model, "output": text}],
        on_conflict="input_hash",
    )
    return Completion(text, cached=False)
