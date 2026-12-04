"""Ken/Anthracite eval: snapshot Qwen baseline, then gpt-oss-120b challenger.

Phases (run inside scout-backend):

  python -m app._eval_qwen_vs_gptoss snapshot
  python -m app._eval_qwen_vs_gptoss challenger   # after Bedrock gpt-oss-120b is live
  python -m app._eval_qwen_vs_gptoss scoreboard

Eval files:
  users/ken/evals/qwen3.5_9b__vs__openai.gpt-oss-120b-1_0/{topic_id}.json
"""
from __future__ import annotations

import asyncio
import json
import sys
import time
from typing import Any, Optional

from sqlmodel import Session, select

from . import agents, catalog, dsip
from .config import settings
from .db import engine
from .identity import Identity, set_identity
from .models import OpportunityMatch
from .resume_service import get_resume_text
from .vault import get_vault

EVAL_DIR = "users/ken/evals/qwen3.5_9b__vs__openai.gpt-oss-120b-1_0"
BASELINE_MODEL = "qwen3.5:9b"
CHALLENGER_MODEL = "openai.gpt-oss-120b-1:0"
TOP_N = 8
COMPANY = "anthracite"
USER = "ken"

AGENT_NAMES = ("Canari", "Vein", "Davy", "Anthracite", "Collier", "Hewer", "Flint")


def _ident() -> Identity:
    return Identity(
        user_id=USER,
        company_id=COMPANY,
        display_name="Keny Melgar",
        groups=["capture"],
        auth="stub",
    )


def _eval_key(topic_id: str) -> str:
    return f"{EVAL_DIR}/{topic_id}.json"


def _load_eval(topic_id: str) -> dict[str, Any]:
    obj = get_vault().read_json(_eval_key(topic_id))
    return obj if isinstance(obj, dict) else {}


def _save_eval(doc: dict[str, Any]) -> None:
    tid = doc["topic_id"]
    doc["updated_at"] = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
    get_vault().write_json(_eval_key(tid), doc)


def _read_fit(topic_id: str) -> Optional[dict[str, Any]]:
    v = get_vault()
    key = v.intel_fit_key(topic_id, COMPANY, USER)
    obj = v.read_json(key)
    return obj if isinstance(obj, dict) and obj else None


def _read_agent_cache(topic_id: str, name: str) -> Optional[dict[str, Any]]:
    v = get_vault()
    ident = _ident()
    cache_name = "flint.json" if name == "Flint" else f"{name.lower()}.json"
    path = v.user_path(topic_id, ident, cache_name)
    cached = v.cache_get(path) if v.exists(path) else None
    if not cached and name == "Vein":
        cached = v.cache_get(v.user_path(topic_id, ident, "vien.json"))
    if cached and isinstance(cached.get("result"), dict):
        return cached["result"]
    return None


def _read_council(topic_id: str) -> Optional[dict[str, Any]]:
    v = get_vault()
    ident = _ident()
    for path in (
        v.user_path(topic_id, ident, "council.json"),
        v.shared_path(topic_id, ident, "council.json"),
    ):
        if v.exists(path):
            cached = v.cache_get(path)
            if cached:
                return cached.get("council") or cached.get("result") or cached
    return None


def _top_matches(n: int = TOP_N) -> list[OpportunityMatch]:
    with Session(engine) as s:
        return list(
            s.exec(select(OpportunityMatch).order_by(OpportunityMatch.score.desc()).limit(n))
        )


def snapshot_baseline(rows: Optional[list[OpportunityMatch]] = None) -> list[str]:
    """Freeze Qwen-era inbox score + reason + any on-disk fit/agents."""
    rows = rows or _top_matches(15)
    ids: list[str] = []
    for r in rows[:TOP_N]:
        agents_snap: dict[str, Any] = {}
        for name in AGENT_NAMES:
            got = _read_agent_cache(r.topic_id, name)
            if got:
                agents_snap[name] = got
        council = _read_council(r.topic_id)
        if council:
            agents_snap["Council"] = council
        doc = _load_eval(r.topic_id)
        doc.update(
            {
                "topic_id": r.topic_id,
                "topic_code": r.topic_code,
                "title": r.title,
                "baseline": {
                    "model": BASELINE_MODEL,
                    "inbox_score": r.score,
                    "llm_reason": r.llm_reason,
                    "fit": _read_fit(r.topic_id),
                    "agents": agents_snap,
                    "snapshotted_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
                },
            }
        )
        # Preserve challenger if already present
        _save_eval(doc)
        ids.append(r.topic_id)
        print(
            f"snapshot {r.topic_code} score={r.score:.1f} reason={'yes' if r.llm_reason else 'no'} "
            f"agents={list(agents_snap.keys())}",
            flush=True,
        )
    print(f"=== snapshotted {len(ids)} topics under {EVAL_DIR}", flush=True)
    return ids


async def _ensure_globals(topic_id: str, model: str) -> dict[str, Any]:
    """OCR + summary/objectives/program_office under challenger model namespace.

    Stages versions under the gpt-oss slug with publish=False so live Qwen
    Master columns are never overwritten. Summary is generated without
    clobbering the shared intel summary key (restored if temporarily swapped).
    """
    from .routers import topic_intel
    from .routers import curation as cur

    out: dict[str, Any] = {}
    await topic_intel.ensure_topic_pdf(topic_id)
    await topic_intel._ensure_text(topic_id)
    settings.bedrock_model_id = model
    settings.ollama_model = model
    from . import ollama_client

    ollama_client._resolved_model = model  # type: ignore[attr-defined]

    prev_summary = topic_intel._read_shared(topic_id, "summary")
    try:
        for kind in ("summary", "objectives", "program_office"):
            if kind == "summary":
                payload = await topic_intel._ensure_summary(topic_id, force=True)
                used = model
            else:
                payload, _used = await catalog.run_topic_agent(topic_id, kind)
                used = model
            key = cur._manifest_key(kind, topic_id, used)
            man = get_vault().add_version(
                key,
                payload,
                source="scout",
                author="scout",
                note=f"eval {used}",
                model=used,
                publish=False,
            )
            sha = (man.get("draft") or man.get("latest") or "")[:12]
            out[kind] = {"sha": sha, "payload": payload}
            print(f"  global {kind} draft_sha={sha or '—'}", flush=True)
    finally:
        # Restore prior live summary so Qwen Master column stays intact
        if prev_summary is not None:
            topic_intel._write_shared(topic_id, "summary", prev_summary)
        # If there was no prior summary, leave the gpt-oss one (first write)
    return out


async def _run_fit(topic_id: str, summary_payload: Optional[dict[str, Any]] = None) -> dict[str, Any]:
    """Score ken fit under gpt-oss. Temporarily installs challenger summary if given."""
    from .routers import topic_intel

    set_identity(_ident())
    prev = topic_intel._read_shared(topic_id, "summary")
    try:
        if summary_payload:
            topic_intel._write_shared(topic_id, "summary", summary_payload)
        return await topic_intel._fit(topic_id, force=True)
    finally:
        if prev is not None:
            topic_intel._write_shared(topic_id, "summary", prev)
        elif summary_payload is not None and prev is None:
            # leave gpt-oss summary only when nothing was live before
            pass


async def _run_council(topic_id: str) -> dict[str, Any]:
    set_identity(_ident())
    resume_text = get_vault().read_text(f"users/{USER}/me.md").strip()
    with Session(engine) as session:
        try:
            _, rt = get_resume_text(session, None)
            if (rt or "").strip():
                resume_text = rt
        except Exception:
            pass
    try:
        topic = await dsip.get_topic(topic_id)
    except Exception:
        topic = {"topicId": topic_id}
    if isinstance(topic, dict) and "topic" in topic and isinstance(topic["topic"], dict):
        topic = {**topic, **topic["topic"]}
    # Prefer OCR text for agents when available
    from .routers import topic_intel

    try:
        tx = await topic_intel._ensure_text(topic_id)
        if (tx.get("text") or "").strip():
            topic = {**topic, "_ocr_text": (tx.get("text") or "")[:12000]}
    except Exception:
        pass

    # summarize_topic uses DSIP fields; enrich title/code from match if needed
    result = await agents.analyze_topic(topic, resume_text or get_vault().read_text(f"users/{USER}/me.md"))
    return result


async def challenger_pass(topic_ids: Optional[list[str]] = None) -> None:
    """Re-rank reasons already done externally; run globals+fit+council per topic."""
    v = get_vault()
    if topic_ids is None:
        # Prefer ids already snapshotted
        # list via match order
        topic_ids = [r.topic_id for r in _top_matches(TOP_N)]

    settings.bedrock_model_id = CHALLENGER_MODEL
    from . import ollama_client

    ollama_client._resolved_model = CHALLENGER_MODEL  # type: ignore[attr-defined]

    # Pull current match rows for challenger inbox_score + llm_reason
    with Session(engine) as s:
        by_id = {
            r.topic_id: r
            for r in s.exec(select(OpportunityMatch)).all()
        }

    for i, tid in enumerate(topic_ids[:TOP_N], 1):
        doc = _load_eval(tid)
        row = by_id.get(tid)
        code = (doc.get("topic_code") or (row.topic_code if row else "")) or tid[:12]
        print(f"\n=== [{i}/{min(TOP_N, len(topic_ids))}] {code} challenger ===", flush=True)
        t0 = time.time()
        try:
            globals_shas = await _ensure_globals(tid, CHALLENGER_MODEL)
        except Exception as e:
            print(f"  GLOBALS FAIL {e}", flush=True)
            globals_shas = {"error": str(e)}

        fit: dict[str, Any] = {}
        try:
            sum_blob = (globals_shas.get("summary") or {}) if isinstance(globals_shas, dict) else {}
            sum_payload = sum_blob.get("payload") if isinstance(sum_blob, dict) else None
            fit = await _run_fit(tid, summary_payload=sum_payload if isinstance(sum_payload, dict) else None)
            print(
                f"  fit={fit.get('overall_fit')} rec={fit.get('recommendation')}",
                flush=True,
            )
        except Exception as e:
            print(f"  FIT FAIL {e}", flush=True)
            fit = {"error": str(e)}

        council_pack: dict[str, Any] = {}
        try:
            council_pack = await _run_council(tid)
            print(
                f"  council agents={list((council_pack.get('agents') or {}).keys())} "
                f"model={council_pack.get('model')}",
                flush=True,
            )
        except Exception as e:
            print(f"  COUNCIL FAIL {e}", flush=True)
            council_pack = {"error": str(e)}

        agents_out = dict(council_pack.get("agents") or {})
        if council_pack.get("council"):
            agents_out["Council"] = council_pack["council"]

        prev_ch = doc.get("challenger") if isinstance(doc.get("challenger"), dict) else {}
        reason = None
        if row and row.llm_reason:
            reason = row.llm_reason
        elif prev_ch.get("llm_reason"):
            reason = prev_ch.get("llm_reason")
        challenger = {
            "model": CHALLENGER_MODEL,
            "inbox_score": row.score if row else prev_ch.get("inbox_score"),
            "llm_reason": reason,
            "fit": {
                "overall_fit": fit.get("overall_fit"),
                "recommendation": fit.get("recommendation"),
                "rationale": fit.get("rationale") or fit.get("summary"),
                "raw": fit if "error" not in fit else fit,
            },
            "agents": agents_out,
            "globals": globals_shas,
            "runtime_model": council_pack.get("model") or CHALLENGER_MODEL,
            "elapsed_s": round(time.time() - t0, 1),
        }
        if not doc.get("topic_id"):
            doc["topic_id"] = tid
            doc["topic_code"] = code
            doc["title"] = row.title if row else None
        doc["challenger"] = challenger
        _save_eval(doc)
        print(f"  saved {_eval_key(tid)} in {challenger['elapsed_s']}s", flush=True)


def scoreboard() -> None:
    v = get_vault()
    # Discover eval files via list_prefix
    keys = [
        k
        for k in v.list_prefix(EVAL_DIR + "/")
        if k.endswith(".json") and not k.rstrip("/").endswith("_scoreboard.json")
    ]
    print(f"\n=== SCOREBOARD ({len(keys)} evals) ===\n", flush=True)
    rows_out = []
    for key in sorted(keys):
        doc = v.read_json(key) or {}
        b = doc.get("baseline") or {}
        c = doc.get("challenger") or {}
        # Skip re-rank spill that never had a Qwen baseline reason/score
        if b.get("note") and not b.get("llm_reason") and b.get("inbox_score") is None:
            continue
        if not c.get("agents") and not c.get("fit"):
            continue
        bf = b.get("fit") or {}
        cf = (c.get("fit") or {}) if isinstance(c.get("fit"), dict) else {}
        flint_b = ((b.get("agents") or {}).get("Flint") or {})
        flint_c = ((c.get("agents") or {}).get("Flint") or {})

        def _spark(agents_side: dict, flint: Any) -> str:
            if isinstance(flint, dict):
                sparks = flint.get("sparks") or flint.get("ideas") or []
                if sparks and isinstance(sparks, list) and isinstance(sparks[0], dict):
                    s = (
                        sparks[0].get("idea")
                        or sparks[0].get("title")
                        or sparks[0].get("why_only_you")
                        or ""
                    )
                    if s:
                        return str(s)[:120]
            council = (agents_side or {}).get("Council") or {}
            if isinstance(council, dict):
                bit = (
                    f"{council.get('recommendation') or ''} "
                    f"(fit {council.get('fit_score')}) — "
                    f"{(council.get('decision_summary') or council.get('rationale') or '')[:90]}"
                ).strip()
                if council.get("recommendation") or council.get("fit_score") is not None:
                    return bit[:140]
            vein = (agents_side or {}).get("Vein") or {}
            if isinstance(vein, dict) and vein.get("technical_summary"):
                return str(vein.get("technical_summary"))[:120]
            return ""

        spark_b = _spark(b.get("agents") or {}, flint_b)
        spark_c = _spark(c.get("agents") or {}, flint_c)
        def _trim_reason(raw: Any) -> str:
            text = raw if isinstance(raw, str) else ""
            text = text.strip()
            if text.startswith("{"):
                try:
                    j = json.loads(text)
                    text = (
                        j.get("lead")
                        or j.get("lead_capture")
                        or j.get("capture_lead")
                        or j.get("lead_statement")
                        or j.get("reason")
                        or text
                    )
                except Exception:
                    pass
            return str(text)[:200]

        br = _trim_reason(b.get("llm_reason"))
        cr = _trim_reason(c.get("llm_reason"))
        line = {
            "code": doc.get("topic_code"),
            "title": (doc.get("title") or "")[:50],
            "qwen_inbox": b.get("inbox_score"),
            "gptoss_inbox": c.get("inbox_score"),
            "qwen_fit": bf.get("overall_fit") if isinstance(bf, dict) else None,
            "gptoss_fit": cf.get("overall_fit"),
            "gptoss_rec": cf.get("recommendation"),
            "qwen_reason": br,
            "gptoss_reason": cr,
            "flint_qwen": spark_b,
            "flint_gptoss": spark_c,
            "path": key,
        }
        rows_out.append(line)
        print(
            f"{line['code']}\n"
            f"  inbox Qwen={line['qwen_inbox']}  gpt-oss={line['gptoss_inbox']}\n"
            f"  fit   Qwen={line['qwen_fit']}  gpt-oss={line['gptoss_fit']} ({line['gptoss_rec']})\n"
            f"  Qwen reason: {line['qwen_reason']}\n"
            f"  gpt-oss reason: {line['gptoss_reason']}\n"
            f"  Flint Qwen: {line['flint_qwen'] or '—'}\n"
            f"  Flint gpt-oss: {line['flint_gptoss'] or '—'}\n"
            f"  file: {key}\n",
            flush=True,
        )
    v.write_json(f"{EVAL_DIR}/_scoreboard.json", {"rows": rows_out, "model_challenger": CHALLENGER_MODEL})
    print(f"wrote {EVAL_DIR}/_scoreboard.json", flush=True)


async def scan_and_snapshot_challenger_reasons() -> list[str]:
    """After Bedrock switch: re-rank as ken, then refresh eval challenger reason fields."""
    from .matcher import run_scan
    from .models import Resume
    from .resume_service import get_me

    set_identity(_ident())
    print("=== ken re-rank (force_extract) ===", flush=True)
    with Session(engine) as session:
        resume = get_me(session)
        if not resume:
            resume = session.exec(select(Resume)).first()
        if not resume:
            raise RuntimeError("No resume row for scan")
        result = await run_scan(
            session,
            resume,
            force_extract=True,
            mode="me",
            include_company=True,
        )
        print(
            f"scan done matches={len(result.get('matches') or result.get('items') or [])} "
            f"keys={list(result.keys())[:8]}",
            flush=True,
        )

    rows = _top_matches(TOP_N)
    # Baseline already snapshotted before Bedrock switch — do not overwrite baseline.
    for r in rows:
        doc = _load_eval(r.topic_id)
        if not doc.get("baseline"):
            # New topic entered top-8 after re-rank — seed baseline score only
            doc["baseline"] = {
                "model": BASELINE_MODEL,
                "inbox_score": None,
                "llm_reason": None,
                "fit": None,
                "agents": {},
                "note": "entered top-8 after gpt-oss re-rank; no prior Qwen reason",
            }
        ch = doc.get("challenger") or {"model": CHALLENGER_MODEL}
        ch["model"] = CHALLENGER_MODEL
        ch["inbox_score"] = r.score
        ch["llm_reason"] = r.llm_reason
        doc["challenger"] = ch
        doc["topic_id"] = r.topic_id
        doc["topic_code"] = r.topic_code
        doc["title"] = r.title
        _save_eval(doc)
        print(
            f"challenger stamped {r.topic_code} score={r.score:.1f} reason={'yes' if r.llm_reason else 'no'}",
            flush=True,
        )
    return [r.topic_id for r in rows]


def main(argv: list[str]) -> None:
    if not argv:
        print("usage: snapshot|challenger|scoreboard|scan", file=sys.stderr)
        sys.exit(2)
    cmd = argv[0]
    if cmd == "snapshot":
        snapshot_baseline()
    elif cmd == "scoreboard":
        scoreboard()
    elif cmd == "challenger":
        ids = None
        if len(argv) > 1:
            ids = argv[1:]
        asyncio.run(challenger_pass(ids))
        scoreboard()
    elif cmd == "scan":
        asyncio.run(scan_and_snapshot_challenger_reasons())
    else:
        print(f"unknown {cmd}", file=sys.stderr)
        sys.exit(2)


if __name__ == "__main__":
    main(sys.argv[1:])
