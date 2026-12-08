"""SBIR topic grants: per-user and per-group gates + federated read access."""
from __future__ import annotations

from typing import Optional

from ..identity import Identity
from .paths import _now, _ok


class SbirMixin:
    def user_sbirs(self, user_id: str) -> list[str]:
        uid = _ok(user_id)
        prefix = f"users/{uid}/sbir/"
        found: list[str] = []
        for key in self.list_prefix(prefix):
            name = key[len(prefix) :].lstrip("/")
            if name and "/" not in name:
                found.append(name)
        if found:
            return found
        return self.lines(f"users/{uid}/sbir.txt")

    def group_sbirs(self, company_id: str, group_id: str) -> list[str]:
        cid, gid = _ok(company_id), _ok(group_id)
        prefix = f"groups/{cid}/{gid}/sbir/"
        found: list[str] = []
        for key in self.list_prefix(prefix):
            name = key[len(prefix) :].lstrip("/")
            if name and "/" not in name:
                found.append(name)
        if found:
            return found
        return self.lines(f"groups/{cid}/{gid}/sbir.txt")

    def federated_sbirs(self, ident: Identity) -> list[str]:
        if not self.in_company(ident, ident.company_id):
            return []
        seen: list[str] = []
        for tid in self.user_sbirs(ident.user_id):
            if tid not in seen:
                seen.append(tid)
        cid = ident.company_id
        for g in ident.groups or ["capture"]:
            for tid in self.group_sbirs(cid, g):
                if tid not in seen:
                    seen.append(tid)
        return seen

    def can_read_sbir(self, ident: Identity, topic_id: str, company_id: Optional[str] = None) -> bool:
        cid = company_id or ident.company_id
        return self.in_company(ident, cid)

    def grant_sbir(self, ident: Identity, topic_id: str, meta: Optional[dict] = None) -> None:
        if not self.in_company(ident, ident.company_id):
            return
        tid = _ok(topic_id)
        cid = _ok(ident.company_id)
        uid = _ok(ident.user_id)
        self.write_text(self.user_grant_key(uid, tid), tid + "\n")
        self.append_unique(f"users/{uid}/sbir.txt", tid)
        for g in ident.groups or ["capture"]:
            gid = _ok(g)
            self.append_unique(f"groups/{cid}/{gid}/members.txt", uid)
            self.write_text(self.group_grant_key(cid, gid, tid), tid + "\n")
            self.append_unique(f"groups/{cid}/{gid}/sbir.txt", tid)
        if meta:
            existing = self.read_json(f"sbir/{tid}/{cid}/shared/topic.json") or {}
            existing.update(meta)
            existing.setdefault("granted_by", uid)
            existing["updated_at"] = _now()
            self.write_json(f"sbir/{tid}/{cid}/shared/topic.json", existing)
        self.refresh_work_meta(tid, cid, uid)
