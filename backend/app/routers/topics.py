"""DSIP browse/search/detail endpoints (proxied)."""
import hashlib
from typing import Optional

import httpx
from fastapi import APIRouter, HTTPException, Query, Request
from fastapi.responses import Response, StreamingResponse

from .. import dsip

router = APIRouter(prefix="/api/topics", tags=["topics"])


# scope -> (solicitationCycleNames, topicReleaseStatus)
# 591 = Pre-Release, 592 = Open. Empty lists = all statuses (incl. closed).
SCOPE_MAP: dict[str, tuple[list[str], list[int]]] = {
    "open": (["openTopics"], [591, 592]),   # open + pre-release (default)
    "openonly": (["openTopics"], [592]),
    "prerelease": (["openTopics"], [591]),
    "all": ([], []),                         # everything, including closed
}


@router.get("/search")
async def search(
    searchText: Optional[str] = None,
    scope: str = Query("open", description="open | openonly | prerelease | all"),
    component: Optional[str] = None,
    program: Optional[str] = None,
    cycle: Optional[str] = Query(None, description="solicitation cycleName to scope to"),
    release: Optional[str] = Query(None, description="release number within the cycle"),
    technologyAreaIds: Optional[str] = Query(None, description="comma separated ids"),
    sortBy: str = "finalTopicCode,asc",
    size: int = 10,
    page: int = 0,
):
    def _ids(s: Optional[str]) -> Optional[list[int]]:
        if not s:
            return None
        out = [int(x.strip()) for x in s.split(",") if x.strip().isdigit()]
        return out or None

    cycles, statuses = SCOPE_MAP.get(scope, SCOPE_MAP["open"])
    # A specific solicitation cycle overrides the scope's pseudo-cycle
    # ("openTopics") so we can reach pre-release / not-yet-open releases too.
    if cycle:
        cycles = [cycle]

    search_param = dsip.build_search_param(
        search_text=searchText,
        solicitation_cycle_names=cycles,
        release_numbers=[release] if release else None,
        topic_release_status=statuses,
        component=component,
        program=program,
        technology_area_ids=_ids(technologyAreaIds),
        sort_by=sortBy,
    )
    try:
        return await dsip.search_topics(search_param, size=size, page=page)
    except httpx.HTTPStatusError as e:
        raise HTTPException(status_code=e.response.status_code, detail=e.response.text[:500])
    except httpx.HTTPError as e:
        raise HTTPException(status_code=502, detail=f"DSIP upstream error: {e}")


@router.get("/solicitations")
async def solicitations(include_archived: bool = False):
    """Normalized solicitation catalog for the Topics filter.

    Pulls the live BAA list (active + upcoming, and archived when asked) so the
    Solicitation / Release dropdowns reflect *all* real releases — including ones
    that have no ranked topic yet (e.g. a pre-release "release 3")."""
    try:
        active = await dsip.search_solicitations(is_active=True, size=200)
        buckets = [("active", active.get("active") or []), ("upcoming", active.get("upcoming") or [])]
        if include_archived:
            archived = await dsip.search_solicitations(is_active=None, size=200)
            buckets.append(("archived", archived.get("archived") or []))
    except httpx.HTTPStatusError as e:
        raise HTTPException(status_code=e.response.status_code, detail=e.response.text[:500])
    except httpx.HTTPError as e:
        raise HTTPException(status_code=502, detail=f"DSIP upstream error: {e}")

    out: list[dict] = []
    seen: set[str] = set()
    for status, rows in buckets:
        for r in rows:
            cycle = r.get("cycleName")
            if not cycle or cycle in seen:
                continue
            seen.add(cycle)
            out.append(
                {
                    "cycleName": cycle,
                    "title": r.get("title"),
                    "number": r.get("number"),
                    "program": r.get("program"),
                    "programYear": r.get("programYear"),
                    "status": r.get("baaStatus") or status,
                    "startDate": r.get("startDate"),
                    "endDate": r.get("endDate"),
                    "prereleaseStartDate": r.get("prereleaseStartDate"),
                    "prereleaseEndDate": r.get("prereleaseEndDate"),
                }
            )
    return {"solicitations": out}


@router.get("/releases")
async def releases(cycle: str = Query(..., description="solicitation cycleName")):
    """Distinct release numbers for a solicitation cycle, across *all* statuses.

    Walks the topic search for the cycle with no status filter so releases that
    are only pre-release (not yet open) still surface."""
    search_param = dsip.build_search_param(
        solicitation_cycle_names=[cycle],
        topic_release_status=[],  # all statuses
        sort_by="finalTopicCode,asc",
    )
    agg: dict[str, dict] = {}
    try:
        page = 0
        total = None
        seen = 0
        while page < 20:  # hard cap: 20 * 50 = 1000 topics
            res = await dsip.search_topics(search_param, size=50, page=page)
            rows = res.get("data") if isinstance(res, dict) else res
            if total is None and isinstance(res, dict):
                total = res.get("total")
            if not rows:
                break
            for t in rows:
                rel = t.get("releaseNumber")
                if rel is None:
                    continue
                key = str(rel)
                slot = agg.setdefault(key, {"release": rel, "count": 0, "statuses": set()})
                slot["count"] += 1
                if t.get("topicStatus"):
                    slot["statuses"].add(t["topicStatus"])
            seen += len(rows)
            page += 1
            if total is not None and seen >= total:
                break
    except httpx.HTTPStatusError as e:
        raise HTTPException(status_code=e.response.status_code, detail=e.response.text[:500])
    except httpx.HTTPError as e:
        raise HTTPException(status_code=502, detail=f"DSIP upstream error: {e}")

    releases_out = [
        {"release": v["release"], "count": v["count"], "statuses": sorted(v["statuses"])}
        for v in agg.values()
    ]
    releases_out.sort(key=lambda r: (isinstance(r["release"], str), r["release"]))
    return {"cycle": cycle, "releases": releases_out}


@router.get("/reference/{name}")
async def reference(name: str, request: Request):
    """Proxy reference data: technologyAreas, focusAreas, components, solicitations."""
    allowed = {"technologyAreas", "focusAreas", "components", "solicitations"}
    if name not in allowed:
        raise HTTPException(status_code=404, detail=f"Unknown reference '{name}'")
    params = dict(request.query_params)
    try:
        return await dsip.get_reference(name, params=params or None)
    except httpx.HTTPStatusError as e:
        raise HTTPException(status_code=e.response.status_code, detail=e.response.text[:500])


@router.get("/{topic_id}/questions")
async def questions(topic_id: str):
    try:
        return await dsip.get_topic_questions(topic_id)
    except httpx.HTTPStatusError as e:
        raise HTTPException(status_code=e.response.status_code, detail="Could not load questions")


@router.get("/{topic_id}/download/{fmt}")
async def download(
    topic_id: str,
    fmt: str,
    request: Request,
    inline: bool = False,
    force: bool = Query(False, description="Bypass vault PDF cache (PDF only)"),
):
    fmt = fmt.upper()
    if fmt not in ("PDF", "DOCX"):
        raise HTTPException(status_code=400, detail="fmt must be PDF or DOCX")
    try:
        if fmt == "PDF":
            # Shared vault cache — Master / TopicDetail / OCR all reuse one object.
            from . import topic_intel

            data = await topic_intel.ensure_topic_pdf(topic_id, force=force)
        else:
            resp = await dsip.get_bytes(f"/topics/{topic_id}/download/{fmt}")
            data = resp.content if resp else b""
    except httpx.HTTPStatusError as e:
        raise HTTPException(status_code=e.response.status_code, detail="Download failed")
    if not data:
        raise HTTPException(status_code=404, detail="Empty download")
    media = "application/pdf" if fmt == "PDF" else (
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    )
    ext = "pdf" if fmt == "PDF" else "docx"
    # inline lets the browser render the PDF in an <iframe> instead of downloading.
    disp = "inline" if (inline and fmt == "PDF") else "attachment"
    etag = '"' + hashlib.sha256(data).hexdigest()[:32] + '"'
    if request.headers.get("if-none-match") == etag:
        return Response(status_code=304, headers={"ETag": etag, "Cache-Control": "public, max-age=86400"})
    return Response(
        content=data,
        media_type=media,
        headers={
            "Content-Disposition": f'{disp}; filename="topic_{topic_id}.{ext}"',
            # Solicitation PDFs rarely change; browser may reuse across Master flips.
            "Cache-Control": "public, max-age=86400",
            "ETag": etag,
        },
    )


@router.get("/{topic_id}")
async def topic_detail(topic_id: str):
    try:
        return await dsip.get_topic(topic_id)
    except httpx.HTTPStatusError as e:
        raise HTTPException(status_code=e.response.status_code, detail="Topic not found")
