"""An in-memory stand-in for the bits of Supabase the service uses."""

import json
from dataclasses import dataclass, field
from typing import Any

import httpx

GOOD_TOKEN = "good-token"
SERVICE_KEY = "service-key"
USER_ID = "aaaaaaaa-0000-0000-0000-00000000000a"
SUBJECT_ID = "00000000-0000-0000-0000-000000000004"


@dataclass
class FakeSupabase:
    objects: dict[str, bytes] = field(default_factory=dict)
    papers: dict[str, dict[str, Any]] = field(default_factory=dict)  # id -> row
    jobs: list[dict[str, Any]] = field(default_factory=list)
    visible_papers: set[str] = field(default_factory=set)  # what RLS lets the user see
    deleted: list[str] = field(default_factory=list)
    rpc_calls: list[tuple[str, dict[str, Any]]] = field(default_factory=list)
    patches: list[tuple[str, dict[str, str], dict[str, Any]]] = field(default_factory=list)
    claimable: list[dict[str, Any]] = field(default_factory=list)
    inserted: dict[str, list[dict[str, Any]]] = field(default_factory=dict)
    deletes: list[tuple[str, dict[str, str]]] = field(default_factory=list)
    fail_job_result: str = "queued"
    syllabus: list[dict[str, Any]] = field(default_factory=list)  # syllabus_units rows
    enqueued: list[tuple[str, str]] = field(default_factory=list)
    analyses: dict[str, dict[str, Any]] = field(default_factory=dict)  # subject_id -> result
    deleted_users: list[str] = field(default_factory=list)
    my_private_papers: list[dict[str, Any]] = field(default_factory=list)
    topics: dict[str, str] = field(default_factory=dict)  # topic_id -> subject_id
    units: dict[str, str] = field(default_factory=dict)  # unit_id -> subject_id (user selects)
    notes: dict[str, dict[str, Any]] = field(default_factory=dict)
    replaced: list[str] = field(default_factory=list)
    saved_keys: list[tuple[str, dict[str, Any]]] = field(default_factory=list)
    table_rows: dict[str, list[dict[str, Any]]] = field(default_factory=dict)  # canned selects
    rate_counts: dict[tuple[str, str], int] = field(default_factory=dict)

    def __call__(self, request: httpx.Request) -> httpx.Response:
        path = request.url.path
        token = request.headers.get("authorization", "").removeprefix("Bearer ")
        is_service = token == SERVICE_KEY

        if path.startswith("/auth/v1/admin/users/"):
            if not is_service:
                return httpx.Response(403)
            self.deleted_users.append(path.rsplit("/", 1)[-1])
            return httpx.Response(200)

        if path == "/auth/v1/user":
            if token == GOOD_TOKEN:
                return httpx.Response(200, json={"id": USER_ID, "email": "a@studypilot.test"})
            return httpx.Response(401)

        if path.startswith("/storage/v1/object/"):
            if not is_service:
                return httpx.Response(403)
            key = path.removeprefix("/storage/v1/object/").split("/", 1)[1]
            if request.method == "DELETE":
                self.deleted.append(key)
                self.objects.pop(key, None)
                return httpx.Response(200)
            if request.method == "PUT":
                self.replaced.append(key)
                self.objects[key] = request.content
                return httpx.Response(200)
            if key not in self.objects:
                return httpx.Response(400, json={"error": "not_found"})
            return httpx.Response(200, content=self.objects[key])

        if (
            path
            in (
                "/rest/v1/rpc/search_content",
                "/rest/v1/rpc/kb_search",
                "/rest/v1/rpc/topic_difficulty",
                "/rest/v1/rpc/note_pages_for_questions",
            )
            and token == GOOD_TOKEN
        ):
            name = path.removeprefix("/rest/v1/rpc/")
            return httpx.Response(200, json=self.table_rows.get(name, []))
        if path.startswith("/rest/v1/rpc/"):
            if not is_service:
                return httpx.Response(403)
            name = path.removeprefix("/rest/v1/rpc/")
            params = json.loads(request.content)
            self.rpc_calls.append((name, params))
            return self._rpc(name, params)

        if path.startswith("/rest/v1/"):
            table = path.removeprefix("/rest/v1/")
            if request.method == "PATCH":
                self.patches.append((table, dict(request.url.params), json.loads(request.content)))
                return httpx.Response(204)
            if request.method == "POST":
                rows = json.loads(request.content)
                self.inserted.setdefault(table, []).extend(rows)
                if table == "subject_analysis":
                    for row in rows:
                        self.analyses[row["subject_id"]] = row["result"]
                return httpx.Response(201)
            if request.method == "DELETE":
                self.deletes.append((table, dict(request.url.params)))
                if table == "questions":
                    self.inserted["questions"] = []
                return httpx.Response(204)
            return httpx.Response(200, json=self._select(table, request, is_service))

        return httpx.Response(404)

    def _select(self, table: str, request: httpx.Request, is_service: bool) -> list[dict[str, Any]]:
        if table in self.table_rows:
            return self.table_rows[table]
        wanted = request.url.params.get("id", "").removeprefix("eq.")
        if table == "subjects":
            if wanted != SUBJECT_ID:
                return []
            return [{"id": wanted, "code": "BCS501", "scheme_year": 2022}]
        if table == "subject_analysis":
            subject = request.url.params.get("subject_id", "").removeprefix("eq.")
            return [{"result": self.analyses[subject]}] if subject in self.analyses else []
        if (
            table == "papers"
            and is_service
            and request.url.params.get("visibility") == "eq.private"
        ):
            return self.my_private_papers
        if table == "papers":
            visible = is_service or wanted in self.visible_papers
            row = self.papers.get(wanted)
            return [row] if row and visible else []
        if table == "syllabus_units" and is_service:
            return self.syllabus
        if table == "syllabus_units" and wanted in self.units:
            return [{"id": wanted, "subject_id": self.units[wanted]}]
        if table == "syllabus_topics":
            subject = self.topics.get(wanted)
            return [{"unit_id": "unit-x", "unit": {"subject_id": subject}}] if subject else []
        if table == "notes" and is_service:
            return [self.notes[wanted]] if wanted in self.notes else []
        if table == "jobs" and is_service:
            target = request.url.params.get("target_id", "").removeprefix("eq.")
            return [j for j in self.jobs if j["target_id"] == target][:1]
        return []

    def _rpc(self, name: str, params: dict[str, Any]) -> httpx.Response:
        if name == "register_paper":
            existing = next(
                (p for p in self.papers.values() if p["file_hash"] == params["p_file_hash"]), None
            )
            if existing:
                return httpx.Response(
                    200,
                    json=[
                        {
                            "paper_id": existing["id"],
                            "status": existing["status"],
                            "duplicate": True,
                        }
                    ],
                )
            paper_id = f"00000000-0000-0000-0000-{len(self.papers) + 1:012d}"
            self.papers[paper_id] = {
                "id": paper_id,
                "status": "queued",
                "status_reason": None,
                "file_hash": params["p_file_hash"],
            }
            self.jobs.append(
                {"target_id": paper_id, "status": "queued", "attempts": 0, "error": None}
            )
            return httpx.Response(
                200, json=[{"paper_id": paper_id, "status": "queued", "duplicate": False}]
            )
        if name == "register_note":
            existing = next(
                (n for n in self.notes.values() if n["file_hash"] == params["p_file_hash"]), None
            )
            if existing:
                return httpx.Response(200, json=[{"note_id": existing["id"], "duplicate": True}])
            note_id = f"00000000-0000-0000-0000-{len(self.notes) + 1:012d}"
            self.notes[note_id] = {
                "id": note_id,
                "title": params["p_title"],
                "file_path": params["p_file_path"],
                "file_hash": params["p_file_hash"],
            }
            return httpx.Response(200, json=[{"note_id": note_id, "duplicate": False}])
        if name == "get_llm_key":
            return httpx.Response(200, json=self.table_rows.get("get_llm_key", []))
        if name in ("save_llm_key", "delete_llm_key"):
            self.saved_keys.append((name, params))
            return httpx.Response(204)
        if name == "hit_rate_limit":
            key = (params["p_user"], params["p_action"])
            if self.rate_counts.get(key, 0) >= params["p_limit"]:
                return httpx.Response(200, json=False)
            self.rate_counts[key] = self.rate_counts.get(key, 0) + 1
            return httpx.Response(200, json=True)
        if name == "claim_job":
            return httpx.Response(200, json=[self.claimable.pop(0)] if self.claimable else [])
        if name == "enqueue_job":
            self.enqueued.append((params["p_type"], params["p_target"]))
            return httpx.Response(200, json="job-id")
        if name == "finish_job":
            return httpx.Response(204)
        if name == "fail_job":
            return httpx.Response(200, json=self.fail_job_result)
        return httpx.Response(404)
