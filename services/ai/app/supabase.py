"""Minimal Supabase calls over httpx (Auth + PostgREST), made as the calling user."""

from typing import Any

import httpx

from .config import Settings


class SupabaseError(Exception):
    """Supabase answered with an unexpected error."""


class Supabase:
    def __init__(self, settings: Settings, client: httpx.AsyncClient) -> None:
        self._settings = settings
        self._client = client

    def _headers(self, access_token: str) -> dict[str, str]:
        return {
            "apikey": self._settings.supabase_anon_key,
            "Authorization": f"Bearer {access_token}",
        }

    async def get_user(self, access_token: str) -> dict[str, Any] | None:
        """Ask Supabase Auth who owns this token. None if the token is invalid or expired."""
        response = await self._client.get(
            f"{self._settings.supabase_url}/auth/v1/user", headers=self._headers(access_token)
        )
        if response.status_code == 200:
            return response.json()
        if response.status_code in (401, 403):
            return None
        raise SupabaseError(f"auth check failed with status {response.status_code}")

    async def get_profile(self, access_token: str, user_id: str) -> dict[str, Any] | None:
        """Read the user's profile with their own token, so row-level security applies."""
        response = await self._client.get(
            f"{self._settings.supabase_url}/rest/v1/profiles",
            headers=self._headers(access_token),
            params={
                "id": f"eq.{user_id}",
                "select": "id,name,role,branch,semester,reputation,college:colleges(id,name)",
            },
        )
        if response.status_code != 200:
            raise SupabaseError(f"profile read failed with status {response.status_code}")
        rows = response.json()
        return rows[0] if rows else None
