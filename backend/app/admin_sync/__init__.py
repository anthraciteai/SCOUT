"""Backup / sync between storage backends for the deployment admin page.

Targets (keys are identical across all three):
  local   - the on-disk vault (settings.vault_dir)
  cloud   - real AWS S3 (settings.storage_bucket in settings.aws_region)
  seaweed - a self-hosted S3 endpoint (SEAWEED_* env) — the on-prem mirror

Split from a single admin_sync.py module; the public API is unchanged.
``targets`` holds the storage adapters; ``sync`` the diff + background jobs.
"""
from __future__ import annotations

from .sync import diff, get_job, recent_jobs, start_sync
from .targets import (
    PREFIXES,
    DiskTarget,
    S3Target,
    build_target,
    describe_targets,
)

__all__ = [
    "PREFIXES",
    "DiskTarget",
    "S3Target",
    "build_target",
    "describe_targets",
    "diff",
    "start_sync",
    "get_job",
    "recent_jobs",
]
