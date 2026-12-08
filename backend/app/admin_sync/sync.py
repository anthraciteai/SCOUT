"""Diff + background sync jobs.

Diff policy:
  * blobs/  are immutable + content-addressed  -> present on dest = identical, skip
  * everything else                            -> copy when missing or size differs

Each job runs in a daemon thread with a live progress counter and writes a
summary under admin/sync-runs/ in the primary vault.
"""
from __future__ import annotations

import threading
import uuid
from typing import Optional

from ..vault import get_vault
from .targets import _now, build_target


def _plan(src, dst, prefixes: list[str]):
    """Keys that must be copied src -> dst, plus coarse totals."""
    src_meta: dict[str, dict] = {}
    dst_meta: dict[str, dict] = {}
    for p in prefixes:
        src_meta.update(src.list_meta(p))
        dst_meta.update(dst.list_meta(p))
    to_copy: list[str] = []
    same = 0
    bytes_to_copy = 0
    for key, sm in src_meta.items():
        dm = dst_meta.get(key)
        if dm is None:
            to_copy.append(key)
            bytes_to_copy += int(sm.get("size") or 0)
        elif key.startswith("blobs/"):
            same += 1  # immutable, already present
        elif sm.get("size") != dm.get("size"):
            to_copy.append(key)
            bytes_to_copy += int(sm.get("size") or 0)
        else:
            same += 1
    return {
        "to_copy": to_copy,
        "in_sync": same,
        "src_total": len(src_meta),
        "dst_total": len(dst_meta),
        "bytes_to_copy": bytes_to_copy,
        "only_on_dest": len([k for k in dst_meta if k not in src_meta]),
    }


def diff(source: str, dest: str, prefixes: list[str]) -> dict:
    src, dst = build_target(source), build_target(dest)
    plan = _plan(src, dst, prefixes)
    return {
        "source": source,
        "dest": dest,
        "src_total": plan["src_total"],
        "dst_total": plan["dst_total"],
        "to_copy": len(plan["to_copy"]),
        "in_sync": plan["in_sync"],
        "only_on_dest": plan["only_on_dest"],
        "bytes_to_copy": plan["bytes_to_copy"],
        "sample": plan["to_copy"][:50],
    }


_JOBS: dict[str, dict] = {}
_LOCK = threading.Lock()


def _persist(job: dict) -> None:
    try:
        v = get_vault()
        stamp = job["started_at"].replace(":", "-")
        v.write_json(f"admin/sync-runs/{stamp}_{job['id']}.json", job)
    except Exception:
        pass


def _run_job(job: dict, src, dst) -> None:
    try:
        plan = _plan(src, dst, job["prefixes"])
        job["planned"] = len(plan["to_copy"])
        job["in_sync"] = plan["in_sync"]
        job["src_total"] = plan["src_total"]
        job["dst_total"] = plan["dst_total"]
        job["bytes_to_copy"] = plan["bytes_to_copy"]
        if job["dry_run"]:
            job["sample"] = plan["to_copy"][:50]
            job["status"] = "dry-run complete"
            job["finished_at"] = _now()
            _persist(job)
            return
        for key in plan["to_copy"]:
            try:
                data = src.get(key)
                if data is None:
                    job["failed"] += 1
                    if len(job["errors"]) < 50:
                        job["errors"].append(f"src missing: {key}")
                    continue
                dst.put(key, data)
                job["copied"] += 1
            except Exception as e:  # noqa: BLE001
                job["failed"] += 1
                if len(job["errors"]) < 50:
                    job["errors"].append(f"{key}: {e}")
        job["status"] = "complete"
        job["finished_at"] = _now()
        _persist(job)
    except Exception as e:  # noqa: BLE001
        job["status"] = "error"
        job["error"] = str(e)
        job["finished_at"] = _now()
        _persist(job)


def start_sync(source: str, dest: str, prefixes: list[str], dry_run: bool, actor: str) -> dict:
    src, dst = build_target(source), build_target(dest)
    job_id = uuid.uuid4().hex[:12]
    job = {
        "id": job_id, "source": source, "dest": dest, "prefixes": prefixes,
        "dry_run": dry_run, "actor": actor, "status": "running",
        "started_at": _now(), "finished_at": None,
        "planned": 0, "copied": 0, "failed": 0, "in_sync": 0,
        "src_total": 0, "dst_total": 0, "bytes_to_copy": 0, "errors": [],
    }
    with _LOCK:
        _JOBS[job_id] = job
    threading.Thread(target=_run_job, args=(job, src, dst), daemon=True).start()
    return job


def get_job(job_id: str) -> Optional[dict]:
    with _LOCK:
        return _JOBS.get(job_id)


def recent_jobs(limit: int = 25) -> list[dict]:
    with _LOCK:
        live = sorted(_JOBS.values(), key=lambda j: j["started_at"], reverse=True)
    live_ids = {j["id"] for j in live}
    out = list(live)
    try:
        v = get_vault()
        keys = sorted(v.list_prefix("admin/sync-runs/"), reverse=True)
        for key in keys:
            if len(out) >= limit:
                break
            rec = v.read_json(key)
            if isinstance(rec, dict) and rec.get("id") not in live_ids:
                out.append(rec)
    except Exception:
        pass
    return out[:limit]
