"""Deployment KPIs for the admin page.

Everything here reads the shared SQL tables (pipeline, proposals, reviews,
council runs, cost phases) and the vault usage log. It is deliberately
read-only and resilient: an empty deployment returns zeros, not errors.
"""
from __future__ import annotations

from collections import Counter, defaultdict
from typing import Any

from sqlmodel import Session, select

from .models import (
    PIPELINE_STAGES,
    AnalysisRun,
    Debrief,
    Proposal,
    ProposalCost,
    ProposalReview,
    TrackedTopic,
)
from .vault import get_vault

# Pipeline stages that mean "this bid was actually submitted to the government".
_SUBMITTED_STAGES = {"submitted", "awarded", "not_selected"}


def _classify_recommendation(rec: str | None) -> str:
    r = (rec or "").strip().upper()
    if not r:
        return "unknown"
    if "NO-GO" in r or "NO GO" in r or r == "NO":
        return "nogo"
    if "LEAN" in r:
        return "lean"
    if "GO" in r:
        return "go"
    return "other"


def _pct(n: int, d: int) -> float:
    return round((n / d) * 100.0, 1) if d else 0.0


def compute_metrics(session: Session) -> dict[str, Any]:
    tracked = session.exec(select(TrackedTopic)).all()
    proposals = session.exec(select(Proposal)).all()
    reviews = session.exec(select(ProposalReview)).all()
    runs = session.exec(select(AnalysisRun)).all()
    costs = session.exec(select(ProposalCost)).all()
    debriefs = session.exec(select(Debrief)).all()

    # ---- Pipeline funnel (TrackedTopic.status) ----
    stage_counts = Counter(t.status for t in tracked)
    funnel = [{"stage": s, "count": int(stage_counts.get(s, 0))} for s in PIPELINE_STAGES]
    # include any non-standard stages that showed up
    for s, n in stage_counts.items():
        if s not in PIPELINE_STAGES:
            funnel.append({"stage": s, "count": int(n)})

    # ---- Outcomes / win rate ----
    def _outcome(t: TrackedTopic) -> str:
        o = (t.outcome or "").strip().lower()
        if o in {"awarded", "not_selected", "withdrawn"}:
            return o
        if t.status == "awarded":
            return "awarded"
        if t.status == "not_selected":
            return "not_selected"
        return "pending"

    outcomes = Counter(_outcome(t) for t in tracked)
    awarded = int(outcomes.get("awarded", 0))
    not_selected = int(outcomes.get("not_selected", 0))
    decided = awarded + not_selected

    # ---- Submitted: distinct topics that reached submitted+ OR proposals submitted ----
    submitted_topics = {t.topic_id for t in tracked if t.status in _SUBMITTED_STAGES}
    submitted_proposals = sum(
        1 for p in proposals if (p.status or "").lower() in {"submitted", "awarded", "not_selected"}
    )
    submitted_count = max(len(submitted_topics), submitted_proposals)

    # ---- Reviewed ----
    topics_with_council = {r.topic_id for r in runs if r.topic_id}
    proposals_reviewed = {r.proposal_id for r in reviews}

    # ---- Council verdicts ----
    verdict_counts: Counter[str] = Counter()
    fit_scores: list[float] = []
    # latest verdict per topic for a clean "current stance" number
    latest_by_topic: dict[str, AnalysisRun] = {}
    for r in sorted(runs, key=lambda x: x.created_at, reverse=True):
        if r.topic_id and r.topic_id not in latest_by_topic:
            latest_by_topic[r.topic_id] = r
    for r in latest_by_topic.values():
        verdict_counts[_classify_recommendation(r.recommendation)] += 1
        if r.fit_score is not None:
            fit_scores.append(float(r.fit_score))
    avg_fit = round(sum(fit_scores) / len(fit_scores), 1) if fit_scores else 0.0
    go_n = int(verdict_counts.get("go", 0))
    lean_n = int(verdict_counts.get("lean", 0))

    # ---- Phase mix (direct-to-phase-II lives here) ----
    phase_counts = Counter((c.phase or "phase1").strip().lower() for c in costs)
    direct_to_phase2 = int(phase_counts.get("direct_to_phase2", 0))

    # ---- Activity from the vault usage log ----
    activity = _activity_from_usage()

    return {
        "kpis": {
            "tracked": len(tracked),
            "submitted": submitted_count,
            "reviewed": len(topics_with_council),
            "proposals": len(proposals),
            "proposals_reviewed": len(proposals_reviewed),
            "council_runs": len(runs),
            "awarded": awarded,
            "not_selected": not_selected,
            "win_rate": _pct(awarded, decided),
            "direct_to_phase2": direct_to_phase2,
            "debriefs": len(debriefs),
        },
        "funnel": funnel,
        "outcomes": {
            "awarded": awarded,
            "not_selected": not_selected,
            "withdrawn": int(outcomes.get("withdrawn", 0)),
            "pending": int(outcomes.get("pending", 0)),
            "decided": decided,
            "win_rate": _pct(awarded, decided),
        },
        "council": {
            "runs": len(runs),
            "topics": len(topics_with_council),
            "go": go_n,
            "lean": lean_n,
            "nogo": int(verdict_counts.get("nogo", 0)),
            "unknown": int(verdict_counts.get("unknown", 0)) + int(verdict_counts.get("other", 0)),
            "go_rate": _pct(go_n + lean_n, len(latest_by_topic)),
            "avg_fit": avg_fit,
        },
        "phases": {
            "phase1": int(phase_counts.get("phase1", 0)),
            "phase2": int(phase_counts.get("phase2", 0)),
            "direct_to_phase2": direct_to_phase2,
            "total": len(costs),
        },
        "activity": activity,
    }


def _activity_from_usage(max_files: int = 400) -> dict[str, Any]:
    """Aggregate per-user activity from usage/<day>/<company>.json events.

    Returns per-user totals (event count, last active, op breakdown) plus a
    recent event feed. This is the only per-user attributable signal, since the
    SQL tables are deployment-global.
    """
    v = get_vault()
    per_user: dict[str, dict[str, Any]] = {}
    recent: list[dict[str, Any]] = []
    op_totals: Counter[str] = Counter()
    day_totals: dict[str, int] = defaultdict(int)

    keys = [k for k in v.list_prefix("usage/") if k.endswith(".json")]
    for key in sorted(keys)[-max_files:]:
        # key: usage/<YYYY-MM-DD>/<company>.json
        parts = key.split("/")
        day = parts[1] if len(parts) > 2 else ""
        blob = v.read_json(key) or {}
        for e in blob.get("events") or []:
            uid = str(e.get("user_id") or "").strip().lower()
            op = str(e.get("op") or "").strip()
            at = str(e.get("at") or "")
            if not uid:
                continue
            u = per_user.setdefault(
                uid,
                {"user_id": uid, "events": 0, "last_active": "", "ops": Counter()},
            )
            u["events"] += 1
            u["ops"][op] += 1
            if at > u["last_active"]:
                u["last_active"] = at
            op_totals[op] += 1
            if day:
                day_totals[day] += 1
            recent.append(
                {
                    "at": at,
                    "user_id": uid,
                    "op": op,
                    "model": str(e.get("model") or ""),
                    "topic_id": str(e.get("topic_id") or ""),
                    "company_id": str(e.get("company_id") or ""),
                }
            )

    users = []
    for u in per_user.values():
        users.append(
            {
                "user_id": u["user_id"],
                "events": u["events"],
                "last_active": u["last_active"] or None,
                "top_ops": [{"op": op, "count": n} for op, n in u["ops"].most_common(4)],
            }
        )
    users.sort(key=lambda x: (x["last_active"] or ""), reverse=True)
    recent.sort(key=lambda x: x["at"], reverse=True)

    return {
        "users": users,
        "op_totals": [{"op": op, "count": n} for op, n in op_totals.most_common(12)],
        "by_day": [{"day": d, "count": day_totals[d]} for d in sorted(day_totals)][-30:],
        "recent": recent[:50],
        "total_events": int(sum(op_totals.values())),
    }
