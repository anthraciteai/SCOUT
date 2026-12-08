"""POST /run — run the full agent council over the selected topics."""
from __future__ import annotations

import json
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlmodel import Session

from ... import agents, collab, dsip
from ...db import get_session
from ...identity import current_identity
from ...models import AnalysisRun
from ...resume_service import get_resume_text
from ...usage_meter import record_event
from ...vault import get_vault
from ._common import _from_cache, _merge_meta, _seed_chats, _serialize
from .policy import _enforce_council_caps, _enforce_council_policy

router = APIRouter(prefix="/api/analysis", tags=["analysis"])


class RunRequest(BaseModel):
    topic_ids: list[str]
    resume_id: Optional[int] = None
    force: bool = False
    # Optional summary metadata keyed by topic_id: {topic_code, title, component,
    # program, topic_status, solicitation_title}. The details endpoint lacks these.
    topics_meta: Optional[dict[str, dict]] = None


@router.post("/run")
async def run_analysis(req: RunRequest, session: Session = Depends(get_session)):
    if not req.topic_ids:
        raise HTTPException(status_code=400, detail="No topic_ids provided")

    resume_id, resume_text = get_resume_text(session, req.resume_id)
    ident = current_identity()
    policy = _enforce_council_policy(session, req, resume_id)
    _enforce_council_caps(ident)
    runs = []

    for topic_id in req.topic_ids:
        try:
            topic = await dsip.get_topic(topic_id)
        except Exception:
            topic = {"topicId": topic_id}

        # DSIP detail sometimes nests the topic
        if isinstance(topic, dict) and "topic" in topic and isinstance(topic["topic"], dict):
            topic = {**topic, **topic["topic"]}

        topic = _merge_meta(topic, (req.topics_meta or {}).get(topic_id))

        ident = current_identity()
        vault = get_vault()
        if ident:
            vault.grant_sbir(
                ident,
                topic_id,
                {
                    "topic_id": topic_id,
                    "title": topic.get("topicTitle") or topic.get("title"),
                    "topic_code": topic.get("topicCode") or topic.get("finalTopicCode"),
                },
            )
            if not req.force:
                cached = vault.cache_get(vault.user_path(topic_id, ident, "council.json"))
                if not cached:
                    cached = vault.cache_get(vault.shared_path(topic_id, ident, "council.json"))
                if cached and cached.get("result"):
                    cached_payload = _from_cache(topic_id, topic, cached)
                    cached_payload["policy"] = policy
                    runs.append(cached_payload)
                    continue

        result = await agents.analyze_topic(topic, resume_text)
        if ident:
            record_event(
                op="council_run",
                company_id=ident.company_id,
                user_id=ident.user_id,
                topic_id=topic_id,
                model=result.get("model", ""),
                meta={"threshold": policy.get("threshold"), "override": policy.get("override", False)},
            )
        score, rec = agents.extract_score_and_rec(result.get("council", {}))
        heavy_lift = agents.extract_heavy_lift(result.get("agents", {}))
        blob_sha = None
        cached_at = None
        if ident:
            _seed_chats(vault, ident, topic_id, result.get("agents") or {})
            body = vault.cache_put(
                vault.user_path(topic_id, ident, "council.json"),
                {"result": result, "fit_score": score, "recommendation": rec, "heavy_lift": heavy_lift},
                result.get("model", ""),
                "council",
            )
            blob_sha = body.get("sha")
            cached_at = body.get("cached_at")
            if not vault.exists(vault.shared_path(topic_id, ident, "council.json")):
                vault.cache_put(
                    vault.shared_path(topic_id, ident, "council.json"),
                    {
                        "result": result,
                        "fit_score": score,
                        "recommendation": rec,
                        "heavy_lift": heavy_lift,
                        "author": ident.user_id,
                    },
                    result.get("model", ""),
                    "council",
                )
            collab.publish_card(vault, topic_id, ident)
        run = AnalysisRun(
            topic_id=topic_id,
            topic_code=topic.get("topicCode") or topic.get("finalTopicCode"),
            title=topic.get("topicTitle") or topic.get("title"),
            model=result.get("model", ""),
            resume_id=resume_id,
            result_json=json.dumps({"sha": blob_sha} if blob_sha else result),
            fit_score=score,
            heavy_lift=heavy_lift,
            recommendation=rec,
        )
        session.add(run)
        session.commit()
        session.refresh(run)
        payload = _serialize(run)
        payload["policy"] = policy
        if ident:
            payload["cached_at"] = cached_at
            payload["cached"] = False
            payload["sha"] = blob_sha
        runs.append(payload)

    return {"runs": runs}
