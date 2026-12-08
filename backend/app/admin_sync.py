"""Backup / sync between storage backends for the deployment admin page.

Targets (keys are identical across all three, so a sync is a keyspace
reconciliation — copy keys that are missing or that differ):

  local   - the on-disk vault (settings.vault_dir)
  cloud   - real AWS S3 (settings.storage_bucket in settings.aws_region)
  seaweed - a self-hosted S3 endpoint (SEAWEED_* env) — the on-prem mirror

Diff policy:
  * blobs/  are immutable + content-addressed  -> present on dest = identical, skip
  * everything else                            -> copy when missing or size differs

Phase 1 runs each job in a background thread with a live progress counter and
writes a summary under admin/sync-runs/ in the primary vault.
"""
from __future__ import annotations

import hashlib
import os
import threading
import uuid
from datetime import datetime, timezone
from typing import Any, Optional

from .config import settings
from .vault import get_vault

# Namespaces we ever sync. "admin/" carries the run history + config.
PREFIXES = ["companies/", "users/", "sbir/", "sbirs/", "groups/", "blobs/", "admin/"]


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


def _md5(data: bytes) -> str:
    return hashlib.md5(data).hexdigest()


# --------------------------------------------------------------------------- #
# Targets
# --------------------------------------------------------------------------- #
class DiskTarget:
    kind = "disk"

    def __init__(self, name: str, root: str):
        self.name = name
        self.root = root

    def _path(self, key: str) -> str:
        return os.path.join(self.root, key.replace("/", os.sep))

    def reachable(self) -> bool:
        return os.path.isdir(self.root)

    def list_meta(self, prefix: str) -> dict[str, dict]:
        out: dict[str, dict] = {}
        base = self._path(prefix.rstrip("/"))
        if not os.path.isdir(base):
            return out
        for dp, _dirs, files in os.walk(base):
            for n in files:
                if n.endswith(".tmp"):
                    continue
                full = os.path.join(dp, n)
                rel = os.path.relpath(full, self.root).replace(os.sep, "/")
                try:
                    out[rel] = {"size": os.path.getsize(full)}
                except OSError:
                    pass
        return out

    def get(self, key: str) -> Optional[bytes]:
        p = self._path(key)
        if os.path.isfile(p):
            with open(p, "rb") as f:
                return f.read()
        return None

    def put(self, key: str, data: bytes) -> None:
        p = self._path(key)
        os.makedirs(os.path.dirname(p), exist_ok=True)
        tmp = p + ".tmp"
        with open(tmp, "wb") as f:
            f.write(data)
        os.replace(tmp, p)


class S3Target:
    kind = "s3"

    def __init__(
        self,
        name: str,
        bucket: str,
        region: str,
        endpoint: str = "",
        access_key: Optional[str] = None,
        secret_key: Optional[str] = None,
    ):
        import boto3
        from botocore.config import Config

        self.name = name
        self.bucket = bucket
        self.endpoint = (endpoint or "").strip()
        kwargs: dict[str, Any] = {"region_name": region or "us-east-1"}
        if self.endpoint:
            kwargs["endpoint_url"] = self.endpoint
            kwargs["aws_access_key_id"] = access_key or os.environ.get("AWS_ACCESS_KEY_ID", "scout")
            kwargs["aws_secret_access_key"] = secret_key or os.environ.get(
                "AWS_SECRET_ACCESS_KEY", "scout-secret-key"
            )
            kwargs["config"] = Config(s3={"addressing_style": "path"})
        else:
            key = access_key or os.environ.get("AWS_ACCESS_KEY_ID")
            secret = secret_key or os.environ.get("AWS_SECRET_ACCESS_KEY")
            if key and secret:
                kwargs["aws_access_key_id"] = key
                kwargs["aws_secret_access_key"] = secret
        self.client = boto3.client("s3", **kwargs)

    def reachable(self) -> bool:
        try:
            self.client.head_bucket(Bucket=self.bucket)
            return True
        except Exception:
            if self.endpoint:  # SeaweedFS: create the bucket on first use
                try:
                    self.client.create_bucket(Bucket=self.bucket)
                    return True
                except Exception:
                    return False
            return False

    def list_meta(self, prefix: str) -> dict[str, dict]:
        out: dict[str, dict] = {}
        token: Optional[str] = None
        while True:
            kw: dict[str, Any] = {"Bucket": self.bucket, "Prefix": prefix}
            if token:
                kw["ContinuationToken"] = token
            try:
                r = self.client.list_objects_v2(**kw)
            except Exception:
                break
            for o in r.get("Contents") or []:
                out[o["Key"]] = {"size": o.get("Size", 0), "etag": (o.get("ETag") or "").strip('"')}
            if not r.get("IsTruncated"):
                break
            token = r.get("NextContinuationToken")
            if not token:
                break
        return out

    def get(self, key: str) -> Optional[bytes]:
        try:
            return self.client.get_object(Bucket=self.bucket, Key=key)["Body"].read()
        except Exception:
            return None

    def put(self, key: str, data: bytes) -> None:
        self.client.put_object(Bucket=self.bucket, Key=key, Body=data)


def _seaweed_cfg() -> dict[str, str]:
    return {
        "endpoint": os.environ.get("SEAWEED_ENDPOINT", "http://seaweedfs:8333"),
        "bucket": os.environ.get("SEAWEED_BUCKET", "scout"),
        "access_key": os.environ.get("SEAWEED_ACCESS_KEY", "scout"),
        "secret_key": os.environ.get("SEAWEED_SECRET_KEY", "scout-secret-key"),
    }


def _cloud_available() -> bool:
    return settings.storage_backend_name == "s3" and not (settings.storage_endpoint or "").strip()


def build_target(name: str):
    n = (name or "").lower()
    if n == "local":
        return DiskTarget("local", settings.vault_dir)
    if n == "cloud":
        # bucket lives in settings.aws_region (us-east-2); resolved_aws_region
        # follows BEDROCK_REGION, so pin the real bucket region explicitly.
        return S3Target("cloud", settings.storage_bucket, settings.aws_region, endpoint="")
    if n == "seaweed":
        c = _seaweed_cfg()
        return S3Target(
            "seaweed", c["bucket"], "us-east-1",
            endpoint=c["endpoint"], access_key=c["access_key"], secret_key=c["secret_key"],
        )
    raise ValueError(f"unknown target: {name!r}")


def describe_targets() -> list[dict]:
    out: list[dict] = []
    out.append({
        "name": "local", "kind": "disk", "location": settings.vault_dir,
        "reachable": DiskTarget("local", settings.vault_dir).reachable(),
        "primary": settings.storage_backend_name == "disk",
    })
    if _cloud_available():
        t = build_target("cloud")
        out.append({
            "name": "cloud", "kind": "s3", "location": f"s3://{settings.storage_bucket}",
            "region": settings.aws_region, "reachable": t.reachable(), "primary": True,
        })
    c = _seaweed_cfg()
    sw = build_target("seaweed")
    out.append({
        "name": "seaweed", "kind": "s3", "location": f"{c['endpoint']}/{c['bucket']}",
        "reachable": sw.reachable(), "primary": False,
    })
    return out


# --------------------------------------------------------------------------- #
# Diff + sync jobs
# --------------------------------------------------------------------------- #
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
