"""`complete()`: the one way the app talks to a model.

Order of checks (decision 0014): provider configured -> global kill switch -> redaction ->
cache -> the student's daily limit -> provider. Any "no" raises `AiUnavailable` with a reason
the UI can show; callers then keep their deterministic content.
"""

import hashlib
import logging
from dataclasses import dataclass

from ..privacy import redact
from ..supabase import Supabase, SupabaseError
from .providers import Provider, ProviderError

DAILY_LIMIT = 20  # with the server's model (we pay)
OWN_KEY_DAILY_LIMIT = 200  # with a student's own key (they pay; a sanity cap against runaway use)
DAY = "86400 seconds"
DEFAULT_MAX_TOKENS = 800
log = logging.getLogger("studypilot.ai")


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

    own_key = bool(getattr(provider, "own_key", False))
    if user_id is not None:
        action, limit = ("ai_own", OWN_KEY_DAILY_LIMIT) if own_key else ("ai", DAILY_LIMIT)
        allowed = await supabase.rpc_scalar(
            "hit_rate_limit",
            {"p_user": user_id, "p_action": action, "p_limit": limit, "p_window": DAY},
        )
        if allowed is False:
            raise AiUnavailable(f"You have used today's {limit} AI requests")

    try:
        text = await provider.generate(system, prompt, max_tokens)
    except ProviderError as exc:
        if not own_key:  # the built-in AI: the admin needs the reason (never contains the key)
            log.warning(
                "Built-in AI failed: provider=%s model=%s status=%s reason=%s detail=%s",
                provider.name, provider.model, exc.status, exc.reason, exc.detail or "-",
            )  # fmt: skip
        # With their own key the student needs to know why (e.g. key rejected, no credit).
        raise AiUnavailable(
            exc.reason if own_key else "The AI model is not answering right now"
        ) from exc
    if not text:
        raise AiUnavailable("The AI model gave an empty answer")
    await supabase.upsert_as_service(
        "llm_cache",
        [{"input_hash": key, "provider": provider.name, "model": provider.model, "output": text}],
        on_conflict="input_hash",
    )
    return Completion(text, cached=False)
