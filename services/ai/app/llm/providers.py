"""Model providers behind one small interface (decisions 0014 and 0016).

- Server provider ("StudyPilot AI", the built-in choice, decision 0017): Ollama (local dev), Claude,
  or any provider in the list below with the server's own key, chosen by LLM_PROVIDER and
  LLM_API_KEY (off by default).
- A student's own key (change request #11): one of a FIXED list of providers. Most speak the
  OpenAI-compatible chat API; Claude uses the official SDK. There are no custom URLs, so the
  server can never be pointed at internal addresses. Keys are never logged or put in errors.
"""

import re
from dataclasses import dataclass
from typing import Any, Literal, Protocol

import httpx

from ..config import Settings

OLLAMA_DEFAULT_MODEL = "llama3.2"
CLAUDE_DEFAULT_MODEL = "claude-opus-5-5"
TIMEOUT_SECONDS = 60.0
# Claude models that support the server-side refusal fallback (Claude API docs).
CLAUDE_FALLBACK_MODELS = frozenset(
    {"claude-opus-5-5", "claude-sonnet-5-5", "claude-opus-5", "claude-fable-5-2"}
)


class ProviderError(Exception):
    """The model could not answer. `reason` is safe to show the student (never contains the key)."""

    def __init__(self, reason: str, status: int | None = None, detail: str = "") -> None:
        super().__init__(reason)
        self.reason = reason
        self.status = status  # the provider's HTTP status, for the server log
        self.detail = (
            detail  # the provider's own error text (key-like strings removed), for the log
        )


class Provider(Protocol):
    name: str
    model: str
    own_key: bool

    async def generate(self, system: str, prompt: str, max_tokens: int) -> str: ...


@dataclass(frozen=True)
class ProviderInfo:
    id: str
    label: str
    api: Literal["openai", "anthropic"]
    base_url: str
    example_model: str


# The only places a student's key is ever sent.
PROVIDERS: dict[str, ProviderInfo] = {
    p.id: p
    for p in [
        ProviderInfo("openai", "OpenAI", "openai", "https://api.openai.com/v1", "gpt-4o-mini"),
        ProviderInfo(
            "gemini",
            "Google Gemini",
            "openai",
            "https://generativelanguage.googleapis.com/v1beta/openai",
            "gemini-2.5-flash",
        ),
        ProviderInfo(
            "groq", "Groq", "openai", "https://api.groq.com/openai/v1", "llama-3.3-70b-versatile"
        ),
        ProviderInfo(
            "openrouter",
            "OpenRouter (many models)",
            "openai",
            "https://openrouter.ai/api/v1",
            "openai/gpt-4o-mini",
        ),
        ProviderInfo(
            "deepseek", "DeepSeek", "openai", "https://api.deepseek.com/v1", "deepseek-chat"
        ),
        ProviderInfo(
            "mistral", "Mistral", "openai", "https://api.mistral.ai/v1", "mistral-small-latest"
        ),
        ProviderInfo(
            "anthropic",
            "Anthropic Claude",
            "anthropic",
            "https://api.anthropic.com",
            CLAUDE_DEFAULT_MODEL,
        ),
    ]
}


KEY_LIKE = re.compile(r"\b(?:sk|gsk|AIza|xai|pk)[-_A-Za-z0-9*]{6,}")
DETAIL_LENGTH = 300


def error_detail(response: httpx.Response, api_key: str) -> str:
    """The provider's error message for the server log, with the key and key-like text removed."""
    try:
        body = response.json()
        error = body.get("error", body) if isinstance(body, dict) else body
        text = str(error.get("message", error) if isinstance(error, dict) else error)
    except ValueError:
        text = response.text
    if api_key:
        text = text.replace(api_key, "[key]")
    return KEY_LIKE.sub("[key]", " ".join(text.split()))[:DETAIL_LENGTH]


def status_reason(status: int) -> str:
    """A plain message for a provider's HTTP status."""
    if status in (401, 403):
        return "The provider rejected this key. Check it was copied fully."
    if status == 404:
        return "The provider doesn't know that model name. Check the spelling."
    if status == 429:
        return "The provider says you've hit your limit or run out of credit."
    if status == 400:
        return "The provider refused the request. Check the model name."
    return "The AI provider isn't answering right now."


class OllamaProvider:
    name = "ollama"
    own_key = False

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
            raise ProviderError("The local AI model (Ollama) isn't running.") from exc
        if response.status_code != 200:
            raise ProviderError(status_reason(response.status_code), response.status_code)
        return str(response.json().get("response", "")).strip()


class OpenAICompatibleProvider:
    """Chat Completions API spoken by OpenAI, Gemini, Groq, OpenRouter, DeepSeek, Mistral, ..."""

    def __init__(
        self,
        client: httpx.AsyncClient,
        info: ProviderInfo,
        api_key: str,
        model: str,
        own_key: bool = True,
    ) -> None:
        self.own_key = own_key
        self._client = client
        self._info = info
        self._key = api_key
        self.name = info.id
        self.model = model or info.example_model

    async def generate(self, system: str, prompt: str, max_tokens: int) -> str:
        body = {
            "model": self.model,
            "messages": [
                {"role": "system", "content": system},
                {"role": "user", "content": prompt},
            ],
            "max_tokens": max_tokens,
        }
        try:
            response = await self._client.post(
                f"{self._info.base_url}/chat/completions",
                json=body,
                headers={"Authorization": f"Bearer {self._key}"},
                timeout=TIMEOUT_SECONDS,
            )
        except httpx.HTTPError as exc:
            raise ProviderError(f"Couldn't reach {self._info.label}.") from exc
        if response.status_code != 200:
            raise ProviderError(
                status_reason(response.status_code),
                response.status_code,
                error_detail(response, self._key),
            )
        try:
            content = response.json()["choices"][0]["message"]["content"]
        except (KeyError, IndexError, TypeError, ValueError) as exc:
            raise ProviderError(f"{self._info.label} sent an answer we couldn't read.") from exc
        return str(content or "").strip()


class ClaudeProvider:
    """The Claude API through the official SDK (approved 2026-11-30)."""

    name = "anthropic"

    def __init__(self, api_key: str, model: str, own_key: bool = False) -> None:
        try:
            import anthropic  # noqa: PLC0415 - optional dependency
        except ImportError as exc:
            raise ProviderError("The Claude option isn't installed on this server.") from exc
        self._anthropic: Any = anthropic
        self._client = anthropic.AsyncAnthropic(
            api_key=api_key, timeout=TIMEOUT_SECONDS, max_retries=1
        )
        self.model = model or CLAUDE_DEFAULT_MODEL
        self.own_key = own_key

    async def generate(self, system: str, prompt: str, max_tokens: int) -> str:
        extra: dict[str, Any] = {}
        if self.model in CLAUDE_FALLBACK_MODELS:
            extra = {"betas": ["server-side-fallback-2026-07-01"], "fallbacks": "default"}
        a = self._anthropic
        try:
            response = await self._client.beta.messages.create(
                model=self.model,
                max_tokens=max_tokens,
                system=system,
                messages=[{"role": "user", "content": prompt}],
                **extra,
            )
        except a.AuthenticationError as exc:
            raise ProviderError(status_reason(401)) from exc
        except a.PermissionDeniedError as exc:
            raise ProviderError(status_reason(403)) from exc
        except a.NotFoundError as exc:
            raise ProviderError(status_reason(404)) from exc
        except a.RateLimitError as exc:
            raise ProviderError(status_reason(429)) from exc
        except a.BadRequestError as exc:
            raise ProviderError(status_reason(400)) from exc
        except a.APIConnectionError as exc:
            raise ProviderError("Couldn't reach Anthropic.") from exc
        except a.APIError as exc:
            raise ProviderError(status_reason(500)) from exc
        if response.stop_reason == "refusal":
            raise ProviderError("The model declined this request.")
        return "".join(b.text for b in response.content if b.type == "text").strip()


def get_provider(settings: Settings, client: httpx.AsyncClient) -> Provider | None:
    """The server's provider, or None when server AI is off or cannot start."""
    name = settings.llm_provider
    try:
        if name == "ollama":
            return OllamaProvider(client, settings.ollama_url, settings.llm_model)
        if name == "anthropic":
            key = settings.llm_api_key or settings.anthropic_api_key
            return ClaudeProvider(key, settings.llm_model) if key else None
        info = PROVIDERS.get(name)
        if info is not None and settings.llm_api_key:
            return OpenAICompatibleProvider(
                client, info, settings.llm_api_key, settings.llm_model, own_key=False
            )
    except ProviderError:
        return None
    return None


def user_provider(
    client: httpx.AsyncClient, provider_id: str, model: str, api_key: str
) -> Provider:
    """A provider for a student's own key. Raises ProviderError for unknown providers."""
    info = PROVIDERS.get(provider_id)
    if info is None:
        raise ProviderError("That AI provider isn't supported.")
    if info.api == "anthropic":
        return ClaudeProvider(api_key, model or info.example_model, own_key=True)
    return OpenAICompatibleProvider(client, info, api_key, model)
