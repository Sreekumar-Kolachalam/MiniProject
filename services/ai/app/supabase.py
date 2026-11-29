"""Minimal Supabase calls over httpx.

User calls send the caller's token (row-level security applies).
Service calls use the service-role key and run only inside this server.
"""

from typing import Any

import httpx

from .config import Settings

PAPERS_BUCKET = "papers"


class SupabaseError(Exception):
    """Supabase answered with an unexpected error."""


class Supabase:
    def __init__(self, settings: Settings, client: httpx.AsyncClient) -> None:
        self._settings = settings
        self._client = client
        self._url = settings.supabase_url

    @property
    def settings(self) -> Settings:
        return self._settings

    @property
    def http(self) -> httpx.AsyncClient:
        return self._client

    # -- headers -------------------------------------------------------------
    def _user_headers(self, access_token: str) -> dict[str, str]:
        return {
            "apikey": self._settings.supabase_anon_key,
            "Authorization": f"Bearer {access_token}",
        }

    def _service_headers(self) -> dict[str, str]:
        key = self._settings.supabase_service_role_key
        if not key:
            raise SupabaseError("SUPABASE_SERVICE_ROLE_KEY is not set")
        return {"apikey": key, "Authorization": f"Bearer {key}"}

    @staticmethod
    def _check(response: httpx.Response, what: str) -> httpx.Response:
        if response.status_code >= 400:
            raise SupabaseError(f"{what} failed with status {response.status_code}")
        return response

    # -- auth / profile (as the user) ----------------------------------------
    async def get_user(self, access_token: str) -> dict[str, Any] | None:
        """Ask Supabase Auth who owns this token. None if the token is invalid or expired."""
        response = await self._client.get(
            f"{self._url}/auth/v1/user", headers=self._user_headers(access_token)
        )
        if response.status_code == 200:
            return response.json()
        if response.status_code in (401, 403):
            return None
        raise SupabaseError(f"auth check failed with status {response.status_code}")

    async def select_as_user(
        self, access_token: str, table: str, params: dict[str, str]
    ) -> list[dict[str, Any]]:
        response = await self._client.get(
            f"{self._url}/rest/v1/{table}", headers=self._user_headers(access_token), params=params
        )
        return self._check(response, f"read {table}").json()

    async def rpc_as_user(
        self, access_token: str, function: str, params: dict[str, Any]
    ) -> list[dict[str, Any]]:
        """Call a database function as the student (RLS applies inside invoker functions)."""
        response = await self._client.post(
            f"{self._url}/rest/v1/rpc/{function}",
            headers=self._user_headers(access_token),
            json=params,
        )
        return self._check(response, f"rpc {function}").json()

    async def insert_as_user(
        self, access_token: str, table: str, rows: list[dict[str, Any]]
    ) -> list[dict[str, Any]]:
        response = await self._client.post(
            f"{self._url}/rest/v1/{table}",
            headers={**self._user_headers(access_token), "Prefer": "return=representation"},
            json=rows,
        )
        return self._check(response, f"insert {table}").json()

    async def delete_as_user(self, access_token: str, table: str, match: dict[str, str]) -> None:
        response = await self._client.delete(
            f"{self._url}/rest/v1/{table}", headers=self._user_headers(access_token), params=match
        )
        self._check(response, f"delete {table}")

    async def update_as_user(
        self, access_token: str, table: str, match: dict[str, str], values: dict[str, Any]
    ) -> None:
        response = await self._client.patch(
            f"{self._url}/rest/v1/{table}",
            headers={**self._user_headers(access_token), "Prefer": "return=minimal"},
            params=match,
            json=values,
        )
        self._check(response, f"update {table}")

    async def get_profile(self, access_token: str, user_id: str) -> dict[str, Any] | None:
        rows = await self.select_as_user(
            access_token,
            "profiles",
            {
                "id": f"eq.{user_id}",
                "select": "id,name,role,branch,semester,reputation,college:colleges(id,name)",
            },
        )
        return rows[0] if rows else None

    # -- service role ----------------------------------------------------------
    async def select_as_service(self, table: str, params: dict[str, str]) -> list[dict[str, Any]]:
        response = await self._client.get(
            f"{self._url}/rest/v1/{table}", headers=self._service_headers(), params=params
        )
        return self._check(response, f"read {table}").json()

    async def update_as_service(
        self, table: str, match: dict[str, str], values: dict[str, Any]
    ) -> None:
        response = await self._client.patch(
            f"{self._url}/rest/v1/{table}",
            headers={**self._service_headers(), "Prefer": "return=minimal"},
            params=match,
            json=values,
        )
        self._check(response, f"update {table}")

    async def insert_as_service(self, table: str, rows: list[dict[str, Any]]) -> None:
        if not rows:
            return
        response = await self._client.post(
            f"{self._url}/rest/v1/{table}",
            headers={**self._service_headers(), "Prefer": "return=minimal"},
            json=rows,
        )
        self._check(response, f"insert {table}")

    async def upsert_as_service(
        self, table: str, rows: list[dict[str, Any]], on_conflict: str, ignore: bool = False
    ) -> None:
        """Insert rows; on a key clash either update (default) or skip them (ignore=True)."""
        resolution = "ignore-duplicates" if ignore else "merge-duplicates"
        response = await self._client.post(
            f"{self._url}/rest/v1/{table}",
            headers={
                **self._service_headers(),
                "Prefer": f"resolution={resolution},return=minimal",
            },
            params={"on_conflict": on_conflict},
            json=rows,
        )
        self._check(response, f"upsert {table}")

    async def delete_as_service(self, table: str, match: dict[str, str]) -> None:
        response = await self._client.delete(
            f"{self._url}/rest/v1/{table}", headers=self._service_headers(), params=match
        )
        self._check(response, f"delete {table}")

    async def _rpc(self, function: str, params: dict[str, Any]) -> httpx.Response:
        response = await self._client.post(
            f"{self._url}/rest/v1/rpc/{function}", headers=self._service_headers(), json=params
        )
        return self._check(response, f"rpc {function}")

    async def rpc_rows(self, function: str, params: dict[str, Any]) -> list[dict[str, Any]]:
        """Call a function that returns rows (setof / table)."""
        return (await self._rpc(function, params)).json()

    async def rpc_scalar(self, function: str, params: dict[str, Any]) -> str | None:
        """Call a function that returns one value (or void)."""
        response = await self._rpc(function, params)
        return response.json() if response.content else None

    async def download(
        self, path: str, max_bytes: int, bucket: str = PAPERS_BUCKET
    ) -> bytes | None:
        """Download <bucket>/<path>. None if missing. Stops reading after max_bytes + 1."""
        url = f"{self._url}/storage/v1/object/{bucket}/{path}"
        async with self._client.stream("GET", url, headers=self._service_headers()) as response:
            if response.status_code in (400, 404):
                return None
            self._check(response, "download")
            data = bytearray()
            async for chunk in response.aiter_bytes():
                data += chunk
                if len(data) > max_bytes:
                    break
            return bytes(data)

    async def user_email(self, user_id: str) -> str | None:
        response = await self._client.get(
            f"{self._url}/auth/v1/admin/users/{user_id}", headers=self._service_headers()
        )
        return response.json().get("email") if response.status_code == 200 else None

    async def delete_user(self, user_id: str) -> None:
        """Delete a login (Supabase Auth admin API). Profile rows cascade from it."""
        response = await self._client.delete(
            f"{self._url}/auth/v1/admin/users/{user_id}", headers=self._service_headers()
        )
        self._check(response, "delete user")

    async def replace_object(
        self, path: str, data: bytes, content_type: str, bucket: str = PAPERS_BUCKET
    ) -> None:
        """Overwrite <bucket>/<path> (used to store the metadata-free copy)."""
        response = await self._client.put(
            f"{self._url}/storage/v1/object/{bucket}/{path}",
            headers=self._service_headers() | {"content-type": content_type, "x-upsert": "true"},
            content=data,
        )
        self._check(response, "replace object")

    async def delete_object(self, path: str, bucket: str = PAPERS_BUCKET) -> None:
        response = await self._client.delete(
            f"{self._url}/storage/v1/object/{bucket}/{path}", headers=self._service_headers()
        )
        if response.status_code not in (200, 204, 400, 404):
            self._check(response, "delete")
