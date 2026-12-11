"""Vault key schema: path-segment validation + every S3/disk key builder.

Pure string construction — no I/O. `VaultKeys` is a mixin folded into `Vault`.
"""
from __future__ import annotations

import re
from datetime import datetime
from typing import Optional

from ..identity import Identity

_SAFE = re.compile(r"^[A-Za-z0-9._:-]+$")


def _ok(part: str) -> str:
    p = (part or "").strip()
    if not p or not _SAFE.match(p) or p in (".", ".."):
        raise ValueError(f"unsafe path segment: {part!r}")
    return p


def agent_slug(agent: str) -> str:
    """Path-safe file stem for a council voice; company product names may hold spaces."""
    return re.sub(r"[^a-z0-9._-]+", "-", (agent or "").strip().lower()).strip("-.") or "agent"


def _now() -> str:
    return datetime.utcnow().isoformat() + "Z"


class VaultKeys:
    """All vault key/path builders. Mixed into `Vault`; defines no state."""

    @staticmethod
    def slug(model: str) -> str:
        s = re.sub(r"[^A-Za-z0-9._-]+", "_", (model or "").strip()).strip("_")
        return s or "default"

    # ---- existence gates -------------------------------------------------

    def employee_key(self, company_id: str, user_id: str) -> str:
        return f"companies/{_ok(company_id)}/employees/{_ok(user_id)}"

    def user_company_key(self, user_id: str, company_id: str) -> str:
        return f"users/{_ok(user_id)}/companies/{_ok(company_id)}"

    def user_meta_key(self, user_id: str) -> str:
        return f"users/{_ok(user_id)}/meta.json"

    def user_grant_key(self, user_id: str, topic_id: str) -> str:
        return f"users/{_ok(user_id)}/sbir/{_ok(topic_id)}"

    def group_grant_key(self, company_id: str, group_id: str, topic_id: str) -> str:
        return f"groups/{_ok(company_id)}/{_ok(group_id)}/sbir/{_ok(topic_id)}"

    def blob_key(self, sha: str) -> str:
        return f"blobs/{_ok(sha)}.json.gz"

    def work_meta_key(self, topic_id: str, company_id: str, user_id: str) -> str:
        return f"sbir/{_ok(topic_id)}/{_ok(company_id)}/users/{_ok(user_id)}/meta.json"

    def draft_gate_key(self, topic_id: str, company_id: str, user_id: str) -> str:
        return f"sbir/{_ok(topic_id)}/{_ok(company_id)}/users/{_ok(user_id)}/draft.exists"

    def user_path(self, topic_id: str, ident: Identity, name: str) -> str:
        return f"sbir/{_ok(topic_id)}/{_ok(ident.company_id)}/users/{_ok(ident.user_id)}/{name}"

    def shared_path(self, topic_id: str, ident: Identity, name: str) -> str:
        return f"sbir/{_ok(topic_id)}/{_ok(ident.company_id)}/shared/{name}"

    def approach_key(self, topic_id: str, company_id: str, user_id: str) -> str:
        return (
            f"sbir/{_ok(topic_id)}/{_ok(company_id)}/shared/approaches/{_ok(user_id)}.json"
        )

    def collab_key(self, topic_id: str, company_id: str) -> str:
        return f"sbir/{_ok(topic_id)}/{_ok(company_id)}/shared/collab.json"

    def company_tags_key(self, company_id: str) -> str:
        return f"companies/{_ok(company_id)}/tags.json"

    def resume_tags_key(self, user_id: str, sha: Optional[str] = None) -> str:
        uid = _ok(user_id)
        if sha:
            return f"users/{uid}/resume/v/{_ok(sha)}/tags.json"
        return f"users/{uid}/resume/tags.json"

    def resume_current_key(self, user_id: str) -> str:
        return f"users/{_ok(user_id)}/resume/current.json"

    def topic_tags_key(self, topic_id: str) -> str:
        """sbirs/{sbir_id}/tags.json — one pack per solicitation id, not under a company bid."""
        return f"sbirs/{_ok(topic_id)}/tags.json"

    # ---- topic intelligence (OCR + summary shared; fit per-user) ---------
    #
    # text + summary are intrinsic to the solicitation (identical for everyone)
    # so they live under the GLOBAL sbirs/{id}/ prefix and are computed once.
    # A fit is scored against one person's resume, so it lives under that
    # user's per-bid desk and is gated by company membership like any other
    # user artifact.

    def intel_text_key(self, topic_id: str) -> str:
        return f"sbirs/{_ok(topic_id)}/intel/text.json"

    def source_pdf_key(self, topic_id: str) -> str:
        """Official solicitation PDF bytes (shared; one per topic)."""
        return f"sbirs/{_ok(topic_id)}/source/topic.pdf"

    def intel_summary_key(self, topic_id: str) -> str:
        return f"sbirs/{_ok(topic_id)}/intel/summary.json"

    def intel_fit_key(self, topic_id: str, company_id: str, user_id: str) -> str:
        return (
            f"sbir/{_ok(topic_id)}/{_ok(company_id)}/users/{_ok(user_id)}/fit.json"
        )

    # ---- versioned-artifact manifests ------------------------------------
    #
    # Tags and summary are namespaced by the generating LLM; OCR is not
    # (model-agnostic). GLOBAL agents (objectives, program office) describe the
    # topic itself and are generated once, shared org-wide.

    def ocr_manifest_key(self, topic_id: str) -> str:
        return f"sbirs/{_ok(topic_id)}/intel/text/manifest.json"

    def tags_manifest_key(self, topic_id: str, model: str) -> str:
        return f"sbirs/{_ok(topic_id)}/llm/{self.slug(model)}/tags/manifest.json"

    def summary_manifest_key(self, topic_id: str, model: str) -> str:
        return f"sbirs/{_ok(topic_id)}/llm/{self.slug(model)}/summary/manifest.json"

    def topic_embed_key(self, topic_id: str, model: str) -> str:
        return f"sbirs/{_ok(topic_id)}/embed/{self.slug(model)}/vec.json"

    def agent_manifest_key(self, topic_id: str, agent: str, model: str) -> str:
        return f"sbirs/{_ok(topic_id)}/agent/{self.slug(agent)}/{self.slug(model)}/manifest.json"

    def agent_response_key(self, topic_id: str, agent: str) -> str:
        return f"sbirs/{_ok(topic_id)}/agent/{self.slug(agent)}/response.json"

    def resume_embed_key(self, user_id: str, model: str) -> str:
        return f"users/{_ok(user_id)}/embed/{self.slug(model)}/vec.json"

    def chat_path(self, topic_id: str, ident: Identity, agent: str) -> str:
        return (
            f"sbir/{_ok(topic_id)}/{_ok(ident.company_id)}/users/{_ok(ident.user_id)}"
            f"/chat/{_ok(agent_slug(agent))}.json"
        )
