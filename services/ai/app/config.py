"""Service settings, read from environment variables.

Secrets (the Supabase service-role key) live only here, on the server.
For local development a `services/ai/.env` file is read too; real environment
variables always win over the file.
"""

import os
from functools import lru_cache
from pathlib import Path

from pydantic import BaseModel

ENV_FILE = Path(__file__).resolve().parent.parent / ".env"


class Settings(BaseModel):
    supabase_url: str
    supabase_anon_key: str
    supabase_service_role_key: str = ""
    allowed_origins: list[str] = []
    resend_api_key: str = ""
    resend_from: str = ""
    telegram_bot_token: str = ""
    telegram_webhook_secret: str = ""
    # off | ollama | anthropic | any provider id in app/llm/providers.py (decisions 0014, 0017)
    llm_provider: str = "off"
    llm_model: str = ""
    llm_api_key: str = ""  # the built-in AI's key (server only), e.g. a free Groq or Gemini key
    ollama_url: str = "http://127.0.0.1:11434"
    anthropic_api_key: str = ""


def parse_env_file(text: str) -> dict[str, str]:
    """Parse simple KEY=VALUE lines. Ignores blanks, comments and malformed lines."""
    values: dict[str, str] = {}
    for raw in text.splitlines():
        line = raw.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        values[key.strip()] = value.strip().strip("\"'")
    return values


def split_origins(value: str) -> list[str]:
    """'a, b,,c' -> ['a', 'b', 'c'] (trailing slashes removed)."""
    return [o.strip().rstrip("/") for o in value.split(",") if o.strip()]


def load_settings(environ: dict[str, str], env_file_text: str = "") -> Settings:
    merged = {**parse_env_file(env_file_text), **environ}
    missing = [k for k in ("SUPABASE_URL", "SUPABASE_ANON_KEY") if not merged.get(k)]
    if missing:
        raise RuntimeError(f"Missing environment variables: {', '.join(missing)}")
    return Settings(
        supabase_url=merged["SUPABASE_URL"].rstrip("/"),
        supabase_anon_key=merged["SUPABASE_ANON_KEY"],
        supabase_service_role_key=merged.get("SUPABASE_SERVICE_ROLE_KEY", ""),
        allowed_origins=split_origins(merged.get("ALLOWED_ORIGINS", "")),
        resend_api_key=merged.get("RESEND_API_KEY", ""),
        resend_from=merged.get("RESEND_FROM", ""),
        telegram_bot_token=merged.get("TELEGRAM_BOT_TOKEN", ""),
        telegram_webhook_secret=merged.get("TELEGRAM_WEBHOOK_SECRET", ""),
        llm_provider=merged.get("LLM_PROVIDER", "off").strip().lower() or "off",
        llm_model=merged.get("LLM_MODEL", "").strip(),
        llm_api_key="".join(merged.get("LLM_API_KEY", "").split()),  # drop pasted spaces/newlines
        ollama_url=merged.get("OLLAMA_URL", "http://127.0.0.1:11434").rstrip("/"),
        anthropic_api_key=merged.get("ANTHROPIC_API_KEY", ""),
    )


@lru_cache
def get_settings() -> Settings:
    text = ENV_FILE.read_text() if ENV_FILE.exists() else ""
    return load_settings(dict(os.environ), text)
