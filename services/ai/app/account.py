"""DELETE /me: delete the caller's account (decision 0010).

Personal rows go automatically when the profile is deleted (foreign keys cascade or set
null). This module only handles private uploads, then deletes the login itself.
"""

from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Response
from pydantic import BaseModel

from .auth import CurrentUser, current_user, get_supabase
from .supabase import Supabase

router = APIRouter(tags=["account"])


class DeleteRequest(BaseModel):
    confirm: Literal["DELETE"]  # guards against accidental calls


async def remove_private_uploads(supabase: Supabase, user_id: str) -> dict[str, int]:
    papers = await supabase.select_as_service(
        "papers",
        {
            "uploader_id": f"eq.{user_id}",
            "visibility": "eq.private",
            "select": "id,file_path,paper_uploads(user_id)",
        },
    )
    counts = {"deleted": 0, "handed_over": 0}
    for paper in papers:
        others = [u["user_id"] for u in paper.get("paper_uploads") or [] if u["user_id"] != user_id]
        if others:  # a classmate uploaded the same file: it becomes theirs
            await supabase.update_as_service(
                "papers", {"id": f"eq.{paper['id']}"}, {"uploader_id": others[0]}
            )
            counts["handed_over"] += 1
            continue
        await supabase.delete_object(paper["file_path"])
        await supabase.delete_as_service("papers", {"id": f"eq.{paper['id']}"})
        counts["deleted"] += 1
    return counts


async def delete_account(supabase: Supabase, user_id: str) -> dict[str, int]:
    counts = await remove_private_uploads(supabase, user_id)
    await supabase.delete_user(user_id)
    return counts


@router.delete("/me", status_code=204)
async def delete_me(
    _body: DeleteRequest,
    user: Annotated[CurrentUser, Depends(current_user)],
    supabase: Annotated[Supabase, Depends(get_supabase)],
) -> Response:
    await delete_account(supabase, user.id)
    return Response(status_code=204)
