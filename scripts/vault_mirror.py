#!/usr/bin/env python3
"""Mirror SCOUT vault (+ optional SQLite) between disk and S3/SeaweedFS.

Use this so catalog LLM enrichments (sbirs/*/llm/*/tags, tags.json, intel, …)
survive compose resets without re-running 250+ requests.

Examples (from repo root, with backend deps / inside scout-backend):

  # Cold snapshot on the laptop (always do this first)
  python scripts/vault_mirror.py snapshot

  # Start Seaweed (prod overlay), then push disk vault → bucket
  docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d seaweedfs
  python scripts/vault_mirror.py push --endpoint http://127.0.0.1:8333

  # Later: pull Seaweed → empty volume so enrichments come back
  python scripts/vault_mirror.py pull --endpoint http://127.0.0.1:8333

  # Inside the running API container (vault already at /data/vault):
  docker exec scout-backend python -c "..."  # or docker cp + run below
  docker exec -e STORAGE_ENDPOINT=http://host.docker.internal:8333 \\
    scout-backend python /tmp/vault_mirror.py push --vault /data/vault
"""
from __future__ import annotations

import argparse
import os
import sys
import tarfile
import time
from datetime import datetime, timezone
from pathlib import Path


DEFAULT_VAULT = os.environ.get("VAULT_DIR", "/data/vault")
DEFAULT_DB = os.environ.get("SCOUT_DB", "/data/scout.db")
DEFAULT_BUCKET = os.environ.get("STORAGE_BUCKET", "scout")
DEFAULT_ENDPOINT = os.environ.get("STORAGE_ENDPOINT", "http://127.0.0.1:8333")
DEFAULT_REGION = os.environ.get("AWS_REGION", "us-east-1")
DEFAULT_AK = os.environ.get("AWS_ACCESS_KEY_ID", "scout")
DEFAULT_SK = os.environ.get("AWS_SECRET_ACCESS_KEY", "scout-secret-key")


def _repo_backups() -> Path:
    # scripts/ → repo root → backups/
    root = Path(__file__).resolve().parents[1]
    out = root / "backups"
    out.mkdir(parents=True, exist_ok=True)
    return out


def _s3(endpoint: str, bucket: str):
    import boto3
    from botocore.config import Config

    endpoint = (endpoint or "").strip()
    kwargs = {
        "region_name": DEFAULT_REGION,
        "aws_access_key_id": DEFAULT_AK,
        "aws_secret_access_key": DEFAULT_SK,
    }
    if endpoint:
        kwargs["endpoint_url"] = endpoint
        kwargs["config"] = Config(s3={"addressing_style": "path"})
    client = boto3.client("s3", **kwargs)
    try:
        client.head_bucket(Bucket=bucket)
    except Exception:
        try:
            client.create_bucket(Bucket=bucket)
            print(f"created bucket s3://{bucket}")
        except Exception as exc:
            print(f"warn: create_bucket: {exc}", file=sys.stderr)
    return client


def _iter_files(root: Path):
    for path in root.rglob("*"):
        if path.is_file():
            yield path


def snapshot(vault: Path, db: Path | None, out_dir: Path | None) -> Path:
    out_dir = out_dir or _repo_backups()
    out_dir.mkdir(parents=True, exist_ok=True)
    stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    dest = out_dir / f"scout-vault-{stamp}.tar.gz"
    if not vault.is_dir():
        raise SystemExit(f"vault not found: {vault}")
    print(f"packing {vault} → {dest}")
    n = 0
    with tarfile.open(dest, "w:gz") as tar:
        tar.add(str(vault), arcname="vault")
        n += 1
        if db and db.is_file():
            tar.add(str(db), arcname="scout.db")
            print(f"  + {db.name}")
    size_mb = dest.stat().st_size / (1024 * 1024)
    files = sum(1 for _ in _iter_files(vault))
    print(f"ok {dest.name} ({size_mb:.1f} MiB, {files} vault files)")
    # Pointer for “latest”
    latest = out_dir / "scout-vault-latest.tar.gz"
    if latest.exists() or latest.is_symlink():
        latest.unlink()
    try:
        latest.symlink_to(dest.name)
    except OSError:
        # Windows without symlink privilege: copy pointer as tiny text
        latest.write_text(dest.name + "\n", encoding="utf-8")
    return dest


def restore_snapshot(archive: Path, vault: Path, db: Path | None) -> None:
    if not archive.is_file():
        # Allow “latest” pointer file
        if archive.name.endswith("latest.tar.gz") and archive.is_file() is False:
            pass
        raise SystemExit(f"archive not found: {archive}")
    # Resolve pointer file that only stores the real name
    if archive.stat().st_size < 256 and not tarfile.is_tarfile(archive):
        name = archive.read_text(encoding="utf-8").strip()
        archive = archive.parent / name
    print(f"extracting {archive} → {vault.parent}")
    vault.parent.mkdir(parents=True, exist_ok=True)
    with tarfile.open(archive, "r:gz") as tar:
        tar.extractall(path=vault.parent)
        names = tar.getnames()
    # tar has arcname vault/… so extractall into parent of vault
    # If vault parent already was /data, we get /data/vault — good.
    # If user passed --vault C:\...\vault, parent gets vault/ folder.
    print(f"restored {len(names)} members")
    if db and (vault.parent / "scout.db").is_file():
        target = db
        src = vault.parent / "scout.db"
        if src.resolve() != target.resolve():
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(src.read_bytes())
            print(f"restored db → {target}")


def push(vault: Path, endpoint: str, bucket: str, prefix: str = "") -> None:
    if not vault.is_dir():
        raise SystemExit(f"vault not found: {vault}")
    client = _s3(endpoint, bucket)
    prefix = prefix.strip("/")
    uploaded = 0
    skipped = 0
    t0 = time.time()
    for path in _iter_files(vault):
        rel = path.relative_to(vault).as_posix()
        key = f"{prefix}/{rel}" if prefix else rel
        body = path.read_bytes()
        # Skip identical (size + optional etag later)
        try:
            head = client.head_object(Bucket=bucket, Key=key)
            if int(head.get("ContentLength") or -1) == len(body):
                skipped += 1
                continue
        except Exception:
            pass
        client.put_object(Bucket=bucket, Key=key, Body=body)
        uploaded += 1
        if uploaded % 50 == 0:
            print(f"  uploaded {uploaded}…")
    print(
        f"push done: {uploaded} put, {skipped} unchanged "
        f"→ s3://{bucket}/{prefix or ''} ({time.time() - t0:.1f}s)"
    )


def pull(vault: Path, endpoint: str, bucket: str, prefix: str = "") -> None:
    client = _s3(endpoint, bucket)
    prefix = prefix.strip("/")
    token = None
    keys: list[str] = []
    while True:
        kwargs = {"Bucket": bucket, "Prefix": (prefix + "/") if prefix else ""}
        if token:
            kwargs["ContinuationToken"] = token
        resp = client.list_objects_v2(**kwargs)
        for obj in resp.get("Contents") or []:
            key = obj.get("Key")
            if key and not key.endswith("/"):
                keys.append(key)
        if not resp.get("IsTruncated"):
            break
        token = resp.get("NextContinuationToken")
        if not token:
            break
    vault.mkdir(parents=True, exist_ok=True)
    n = 0
    for key in keys:
        rel = key[len(prefix) + 1 :] if prefix and key.startswith(prefix + "/") else key
        dest = vault / rel
        dest.parent.mkdir(parents=True, exist_ok=True)
        obj = client.get_object(Bucket=bucket, Key=key)
        dest.write_bytes(obj["Body"].read())
        n += 1
        if n % 50 == 0:
            print(f"  pulled {n}…")
    print(f"pull done: {n} objects → {vault}")


def _add_path_args(sp: argparse.ArgumentParser) -> None:
    sp.add_argument(
        "--vault",
        default=None,
        help=f"vault root (default: env VAULT_DIR or {DEFAULT_VAULT})",
    )
    sp.add_argument("--db", default=None, help="optional scout.db path for snapshot/restore")


def main() -> None:
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = p.add_subparsers(dest="cmd", required=True)

    s = sub.add_parser("snapshot", help="tar.gz vault (+ db) into backups/")
    _add_path_args(s)
    s.add_argument("--out", default=None, help="backup directory")

    r = sub.add_parser("restore", help="extract snapshot into vault parent")
    _add_path_args(r)
    r.add_argument("archive", help="path to scout-vault-*.tar.gz (or latest pointer)")

    u = sub.add_parser("push", help="upload disk vault → S3/Seaweed")
    _add_path_args(u)
    u.add_argument("--endpoint", default=DEFAULT_ENDPOINT)
    u.add_argument("--bucket", default=DEFAULT_BUCKET)
    u.add_argument("--prefix", default="", help="optional key prefix")

    d = sub.add_parser("pull", help="download S3/Seaweed → disk vault")
    _add_path_args(d)
    d.add_argument("--endpoint", default=DEFAULT_ENDPOINT)
    d.add_argument("--bucket", default=DEFAULT_BUCKET)
    d.add_argument("--prefix", default="")

    args = p.parse_args()
    vault = Path(args.vault or DEFAULT_VAULT)
    db = Path(args.db) if args.db else Path(DEFAULT_DB)

    if args.cmd == "snapshot":
        # Host-friendly defaults when /data is missing
        if not vault.is_dir():
            # try docker-exported path via env
            alt = Path(os.environ.get("SCOUT_HOST_VAULT", ""))
            if alt.is_dir():
                vault = alt
        snapshot(vault, db if db.is_file() else None, Path(args.out) if args.out else None)
    elif args.cmd == "restore":
        restore_snapshot(Path(args.archive), vault, db)
    elif args.cmd == "push":
        push(vault, args.endpoint, args.bucket, args.prefix)
    elif args.cmd == "pull":
        pull(vault, args.endpoint, args.bucket, args.prefix)


if __name__ == "__main__":
    main()
