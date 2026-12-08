"""Topic intelligence: OCR the official SBIR PDF, summarize it, and score the
raw requirements against the caller's resume + company/products pack.

This is deliberately separate from the cheap inbox ranker (matcher). The ranker
is keyword/embedding overlap over DSIP *summary* JSON; here we pull the full
solicitation PDF, run Docling OCR to get the real raw text, and then use the LLM
to summarize and do a requirement-by-requirement fit.

Split from a single topic_intel.py module; endpoints and behavior unchanged.
``_ident_key`` and ``_safe_ident`` live here (the package namespace) so tests can
monkeypatch ``topic_intel.current_identity`` / ``topic_intel.settings``.

Vault layout (disk today, S3/SeaweedFS in prod):
  sbirs/{id}/source/topic.pdf       SHARED  — official PDF bytes (one per topic)
  sbirs/{id}/intel/text.json        SHARED  — OCR, identical for everyone
  sbirs/{id}/intel/summary.json     SHARED  — LLM summary, computed once
  sbir/{id}/{company}/users/{uid}/fit.json  PER-USER — scored vs your resume
"""
from __future__ import annotations

import re

from ...config import settings
from ...identity import current_identity


def _safe_ident(value: str) -> str:
    return re.sub(r"[^A-Za-z0-9_.:-]", "_", value or "")[:80] or "shared"


def _ident_key() -> tuple[str, str]:
    """(company_id, user_id) for the current caller, with dev fallbacks."""
    ident = current_identity()
    cid = (ident.company_id if ident else None) or settings.default_company
    uid = (ident.user_id if ident else None) or "shared"
    return _safe_ident(cid), _safe_ident(uid)


# Submodules below may import ``_ident_key`` from this package; it is defined
# above so those imports resolve during package initialization.
from .source import (  # noqa: E402
    _details_text,
    _ensure_text,
    _harvest_strings,
    _strip_html,
    ensure_topic_pdf,
)
from .storage import (  # noqa: E402
    _legacy_dir,
    _legacy_read,
    _read_fit,
    _read_shared,
    _require_fit_access,
    _write_fit,
    _write_shared,
)
from .summary import _ensure_summary  # noqa: E402
from .fit import _capability_text, _fit, _fit_owner  # noqa: E402
from .routes import router  # noqa: E402

__all__ = [
    "router",
    "settings",
    "current_identity",
    "_safe_ident",
    "_ident_key",
    "_strip_html",
    "_harvest_strings",
    "_details_text",
    "ensure_topic_pdf",
    "_ensure_text",
    "_ensure_summary",
    "_read_shared",
    "_write_shared",
    "_read_fit",
    "_write_fit",
    "_require_fit_access",
    "_capability_text",
    "_fit",
    "_fit_owner",
]
