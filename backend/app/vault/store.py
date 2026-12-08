"""Raw object storage: local disk cache with optional S3 mirror.

`StorageMixin` owns the `Vault.__init__` and every byte/text/json read-write.
Keys are opaque strings here — schema/validation lives in paths.py.
"""
from __future__ import annotations

import json
import os
from typing import Any, Optional

from ..config import settings


class StorageMixin:
    def __init__(self, root: Optional[str] = None):
        self.root = root or settings.vault_dir
        os.makedirs(self.root, exist_ok=True)
        self._s3 = None
        if settings.storage_backend_name == "s3":
            self._s3 = _S3()

    def _disk(self, key: str) -> str:
        return os.path.join(self.root, key.replace("/", os.sep))

    def exists(self, key: str) -> bool:
        if os.path.isfile(self._disk(key)):
            return True
        if self._s3:
            return self._s3.exists(key)
        return False

    def read_bytes(self, key: str) -> Optional[bytes]:
        path = self._disk(key)
        if os.path.isfile(path):
            with open(path, "rb") as f:
                return f.read()
        if self._s3:
            data = self._s3.get(key)
            if data is not None:
                os.makedirs(os.path.dirname(path), exist_ok=True)
                with open(path, "wb") as f:
                    f.write(data)
                return data
        return None

    def read_text(self, key: str) -> str:
        data = self.read_bytes(key)
        return data.decode("utf-8") if data else ""

    def write_bytes(self, key: str, data: bytes) -> None:
        path = self._disk(key)
        os.makedirs(os.path.dirname(path), exist_ok=True)
        tmp = path + ".tmp"
        with open(tmp, "wb") as f:
            f.write(data)
        os.replace(tmp, path)
        if self._s3:
            try:
                self._s3.put(key, data)
            except Exception:
                pass

    def write_text(self, key: str, text: str) -> None:
        self.write_bytes(key, (text or "").encode("utf-8"))

    def write_json(self, key: str, obj: Any, *, compact: bool = False) -> None:
        if compact:
            text = json.dumps(obj, separators=(",", ":"), ensure_ascii=False, default=str)
        else:
            text = json.dumps(obj, indent=2, default=str)
        self.write_text(key, text)

    def delete(self, key: str) -> None:
        path = self._disk(key)
        if os.path.isfile(path):
            os.remove(path)
        if self._s3:
            try:
                self._s3.delete(key)
            except Exception:
                pass

    def read_json(self, key: str) -> Optional[Any]:
        raw = self.read_text(key)
        if not raw.strip():
            return None
        try:
            return json.loads(raw)
        except json.JSONDecodeError:
            return None

    def lines(self, key: str) -> list[str]:
        return [
            ln.strip()
            for ln in self.read_text(key).splitlines()
            if ln.strip() and not ln.strip().startswith("#")
        ]

    def append_unique(self, key: str, item: str) -> None:
        rows = self.lines(key)
        if item not in rows:
            rows.append(item)
            self.write_text(key, "\n".join(rows) + "\n")

    def list_prefix(self, prefix: str) -> list[str]:
        """List object keys under prefix (disk cache ∪ S3 when configured)."""
        pref = prefix.rstrip("/")
        out: set[str] = set()
        base = self._disk(pref)
        if os.path.isdir(base):
            for dirpath, _, files in os.walk(base):
                for name in files:
                    full = os.path.join(dirpath, name)
                    rel = os.path.relpath(full, self.root).replace(os.sep, "/")
                    out.add(rel)
        if self._s3:
            for key in self._s3.list_prefix(pref + "/"):
                out.add(key)
        return sorted(out)


class _S3:
    def __init__(self):
        import boto3
        from botocore.config import Config
        from botocore.exceptions import ClientError

        self._ClientError = ClientError
        self.bucket = settings.storage_bucket
        endpoint = (settings.storage_endpoint or "").strip()
        kwargs: dict = {"region_name": settings.resolved_aws_region}
        if endpoint:
            # SeaweedFS (or any S3 stand-in). Path-style + explicit keys.
            kwargs["endpoint_url"] = endpoint
            kwargs["aws_access_key_id"] = os.environ.get("AWS_ACCESS_KEY_ID", "scout")
            kwargs["aws_secret_access_key"] = os.environ.get("AWS_SECRET_ACCESS_KEY", "scout-secret-key")
            kwargs["config"] = Config(s3={"addressing_style": "path"})
        else:
            # Real AWS S3. Leave keys unset so IRSA / the instance role is used.
            key = os.environ.get("AWS_ACCESS_KEY_ID")
            secret = os.environ.get("AWS_SECRET_ACCESS_KEY")
            if key and secret:
                kwargs["aws_access_key_id"] = key
                kwargs["aws_secret_access_key"] = secret
        self.client = boto3.client("s3", **kwargs)
        try:
            self.client.head_bucket(Bucket=self.bucket)
        except Exception:
            if not endpoint:
                return
            try:
                self.client.create_bucket(Bucket=self.bucket)
            except Exception:
                pass

    def exists(self, key: str) -> bool:
        try:
            self.client.head_object(Bucket=self.bucket, Key=key)
            return True
        except Exception:
            return False

    def delete(self, key: str) -> None:
        try:
            self.client.delete_object(Bucket=self.bucket, Key=key)
        except Exception:
            pass

    def get(self, key: str) -> Optional[bytes]:
        try:
            obj = self.client.get_object(Bucket=self.bucket, Key=key)
            return obj["Body"].read()
        except Exception:
            return None

    def put(self, key: str, data: bytes) -> None:
        self.client.put_object(Bucket=self.bucket, Key=key, Body=data)

    def list_prefix(self, prefix: str) -> list[str]:
        """Keys under prefix (no leading-bucket; Exact S3 key strings)."""
        out: list[str] = []
        token: Optional[str] = None
        while True:
            kwargs: dict[str, Any] = {"Bucket": self.bucket, "Prefix": prefix}
            if token:
                kwargs["ContinuationToken"] = token
            try:
                resp = self.client.list_objects_v2(**kwargs)
            except Exception:
                break
            for obj in resp.get("Contents") or []:
                key = obj.get("Key")
                if key:
                    out.append(key)
            if not resp.get("IsTruncated"):
                break
            token = resp.get("NextContinuationToken")
            if not token:
                break
        return out
