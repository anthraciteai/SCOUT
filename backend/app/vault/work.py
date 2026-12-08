"""Per-bid desk state: agent chats, run caches, draft gate, and work meta."""
from __future__ import annotations

from typing import Any, Optional

from ..identity import Identity
from .paths import _now, _ok


class WorkMixin:
    def read_chat(self, topic_id: str, ident: Identity, agent: str) -> dict:
        obj = self.read_json(self.chat_path(topic_id, ident, agent))
        if isinstance(obj, dict) and isinstance(obj.get("messages"), list):
            return obj
        return {"agent": agent, "messages": []}

    def write_chat(self, topic_id: str, ident: Identity, agent: str, log: dict) -> dict:
        body = {
            "agent": agent,
            "updated_at": _now(),
            "messages": log.get("messages") or [],
        }
        if log.get("model"):
            body["model"] = log["model"]
        self.write_json(self.chat_path(topic_id, ident, agent), body)
        self.refresh_work_meta(topic_id, ident.company_id, ident.user_id)
        return body

    def list_chats(self, topic_id: str, ident: Identity) -> dict[str, int]:
        meta = self.read_json(self.work_meta_key(topic_id, ident.company_id, ident.user_id)) or {}
        chats = meta.get("chats")
        if isinstance(chats, dict):
            return {str(k): int(v) for k, v in chats.items()}
        prefix = (
            f"sbir/{_ok(topic_id)}/{_ok(ident.company_id)}/users/{_ok(ident.user_id)}/chat/"
        )
        out: dict[str, int] = {}
        for key in self.list_prefix(prefix):
            name = key.rsplit("/", 1)[-1]
            if name.endswith(".json"):
                out[name[: -len(".json")]] = 1
        return out

    def cache_get(self, key: str, model: Optional[str] = None) -> Optional[Any]:
        """Load a run. Missing slot file = never ran (do not invent a hit)."""
        if not self.exists(key):
            return None
        obj = self.read_json(key)
        if not obj:
            return None
        if obj.get("sha") and "result" not in obj:
            blob = self.get_blob(str(obj["sha"]))
            if not isinstance(blob, dict):
                return None
            obj = {**obj, **blob}
        if model and obj.get("model") and obj.get("model") != model:
            return None
        return obj

    def cache_put(self, key: str, payload: dict, model: str, kind: str) -> dict:
        body = {
            "kind": kind,
            "model": model,
            "cached_at": _now(),
            **payload,
        }
        sha = self.put_blob(body)
        pointer = {
            "sha": sha,
            "model": model,
            "kind": kind,
            "cached_at": body["cached_at"],
        }
        self.write_json(key, pointer, compact=True)
        parts = key.split("/")
        if len(parts) >= 5 and parts[0] == "sbir" and parts[3] == "users":
            self.refresh_work_meta(parts[1], parts[2], parts[4])
        elif len(parts) >= 5 and parts[0] == "sbir" and parts[3] == "shared":
            pass
        return {**pointer, **body}

    def set_draft_gate(self, topic_id: str, ident: Identity, text: str) -> None:
        key = self.draft_gate_key(topic_id, ident.company_id, ident.user_id)
        if (text or "").strip():
            self.write_text(key, "")
        else:
            self.delete(key)
        self.refresh_work_meta(topic_id, ident.company_id, ident.user_id)

    def refresh_work_meta(self, topic_id: str, company_id: str, user_id: str) -> dict[str, Any]:
        tid, cid, uid = _ok(topic_id), _ok(company_id), _ok(user_id)
        prefix = f"sbir/{tid}/{cid}/users/{uid}/"
        flint_key = prefix + "flint.json"
        council_key = prefix + "council.json"
        flint = self.read_json(flint_key) if self.exists(flint_key) else None
        council = self.read_json(council_key) if self.exists(council_key) else None
        chats: dict[str, int] = {}
        for key in self.list_prefix(prefix + "chat/"):
            name = key.rsplit("/", 1)[-1]
            if not name.endswith(".json"):
                continue
            log = self.read_json(key) or {}
            msgs = log.get("messages") if isinstance(log, dict) else None
            chats[name[: -len(".json")]] = len(msgs) if isinstance(msgs, list) else 1
        cached_at = ""
        for slot in (council, flint):
            if isinstance(slot, dict) and slot.get("cached_at"):
                cached_at = str(slot["cached_at"])
                break
        body = {
            "user_id": uid,
            "company_id": cid,
            "cached_at": cached_at,
            "has_draft": self.exists(self.draft_gate_key(tid, cid, uid)),
            "flint": self.exists(flint_key),
            "council": self.exists(council_key),
            "chat_turns": sum(chats.values()),
            "chats": chats,
            "updated_at": _now(),
        }
        self.write_json(self.work_meta_key(tid, cid, uid), body, compact=True)
        return body
