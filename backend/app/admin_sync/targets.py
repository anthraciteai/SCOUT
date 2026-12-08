"""Storage targets for backup/sync: on-disk vault, real AWS S3, SeaweedFS.

Keys are identical across all three, so a sync is a keyspace reconciliation.
Each target exposes the same tiny contract: ``reachable`` / ``list_meta`` /
``get`` / ``put``.
"""
from __future__ import annotations

import hashlib
import os
from datetime import datetime, timezone
from typing import Any, Optional

from ..config import settings

# Namespaces we ever sync. "admin/" carries the run history + config.
PREFIXES = ["companies/", "users/", "sbir/", "sbirs/", "groups/", "blobs/", "admin/"]


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


def _md5(data: bytes) -> str:
    return hashlib.md5(data).hexdigest()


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
