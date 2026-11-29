"""Model providers behind one small interface: Ollama (local dev) and the Claude API."""

from typing import Any, Protocol

import httpx

from ..config import Settings

OLLAMA_DEFAULT_MODEL = "llama3.2"
CLAUDE_DEFAULT_MODEL = "claude-opus-5-5"
TIMEOUT_SECONDS = 60.0


class ProviderError(Exception):
    """The model could not answer (down, refused, misconfigured)."""


class Provider(Protocol):
    name: str
    model: str

    async def generate(self, system: str, prompt: str, max_tokens: int) -> str: ...


class OllamaProvider:
    name = "ollama"

    def __init__(self, client: httpx.AsyncClient, url: str, model: str) -> None:
        self._client = client
        self._url = url
        self.model = model or OLLAMA_DEFAULT_MODEL

    async def generate(self, system: str, prompt: str, max_tokens: int) -> str:
        body = {
            "model": self.model,
            "system": system,
            "prompt": prompt,
            "stream": False,
            "options": {"num_predict": max_tokens},
        }
        try:
            response = await self._client.post(
                f"{self._url}/api/generate", json=body, timeout=TIMEOUT_SECONDS
            )
        except httpx.HTTPError as exc:
            raise ProviderError(f"Ollama unreachable: {exc.__class__.__name__}") from exc
        if response.status_code != 200:
            raise ProviderError(f"Ollama answered {response.status_code}")
        return str(response.json().get("response", "")).strip()


class ClaudeProvider:
    """The Claude API through the official SDK (installed only once approved)."""

    name = "anthropic"

    def __init__(self, api_key: str, model: str) -> None:
        try:
            import anthropic  # noqa: PLC0415 - optional dependency, see decision 0014
        except ImportError as exc:
            raise ProviderError("The anthropic package is not installed") from exc
        self._anthropic: Any = anthropic
        self._client = anthropic.AsyncAnthropic(api_key=api_key, timeout=TIMEOUT_SECONDS)
        self.model = model or CLAUDE_DEFAULT_MODEL

    async def generate(self, system: str, prompt: str, max_tokens: int) -> str:
        try:
            response = await self._client.beta.messages.create(
                model=self.model,
                max_tokens=max_tokens,
                system=system,
                messages=[{"role": "user", "content": prompt}],
                output_config={"effort": "low"},
                betas=["server-side-fallback-2026-07-01"],
                fallbacks="default",
            )
        except self._anthropic.APIError as exc:
            raise ProviderError(f"Claude API error: {exc.__class__.__name__}") from exc
        if response.stop_reason == "refusal":
            raise ProviderError("The model declined this request")
        return "".join(b.text for b in response.content if b.type == "text").strip()


def get_provider(settings: Settings, client: httpx.AsyncClient) -> Provider | None:
    """The configured provider, or None when AI is off or cannot start."""
    try:
        if settings.llm_provider == "ollama":
            return OllamaProvider(client, settings.ollama_url, settings.llm_model)
        if settings.llm_provider == "anthropic" and settings.anthropic_api_key:
            return ClaudeProvider(settings.anthropic_api_key, settings.llm_model)
    except ProviderError:
        return None
    return None
