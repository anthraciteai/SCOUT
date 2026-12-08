"""File-backed org vault. Existence of a named key is the gate; payloads live at sha.

Layout (S3 keys and disk paths are the same):

  companies/{company_id}/mission.txt
  companies/{company_id}/products.md
  companies/{company_id}/employees.txt          # derived roster (not the gate)
  companies/{company_id}/employees/{user_id}    # GATE: employed. delete = quit
  companies/{company_id}/tags.json

  users/{user_id}/display_name.txt
  users/{user_id}/passwd
  users/{user_id}/me.md                         # LLM resume blob
  users/{user_id}/skills.txt                    # roster excerpt (org desk)
  users/{user_id}/meta.json                     # {companies} — listing only
  users/{user_id}/companies/{company_id}        # reverse index; auth still needs employees/{you}
  users/{user_id}/sbir.txt                      # derived grant list
  users/{user_id}/sbir/{topic_id}               # GATE: this person was granted the topic
  users/{user_id}/resume/tags.json              # pointer {sha}
  users/{user_id}/resume/current.json           # pointer {sha}
  users/{user_id}/resume/v/{sha}/tags.json      # frozen matcher pack

  sbirs/{topic_id}/tags.json                    # GATE: this solicitation was tagged
  blobs/{sha}.json.gz                           # immutable council / agent runs

  groups/{company_id}/{group_id}/members.txt
  groups/{company_id}/{group_id}/sbir.txt
  groups/{company_id}/{group_id}/sbir/{topic_id}

  sbir/{topic_id}/{company_id}/shared/topic.json
  sbir/{topic_id}/{company_id}/shared/council.json          # pointer {sha}
  sbir/{topic_id}/{company_id}/shared/proposal.md
  sbir/{topic_id}/{company_id}/shared/notes.md
  sbir/{topic_id}/{company_id}/shared/approaches/{user_id}.json
  sbir/{topic_id}/{company_id}/shared/collab.json
  sbir/{topic_id}/{company_id}/users/{user_id}/meta.json    # desk flags + company_id
  sbir/{topic_id}/{company_id}/users/{user_id}/flint.json   # GATE: Flint ran (pointer)
  sbir/{topic_id}/{company_id}/users/{user_id}/council.json # GATE: council ran (pointer)
  sbir/{topic_id}/{company_id}/users/{user_id}/draft.md
  sbir/{topic_id}/{company_id}/users/{user_id}/draft.exists # GATE: non-empty private draft
  sbir/{topic_id}/{company_id}/users/{user_id}/notes.md
  sbir/{topic_id}/{company_id}/users/{user_id}/chat/{agent}.json

The 837-line Vault was split into single-concern mixins composed here; the
public API (``Vault`` + ``get_vault``) is unchanged. ``_ok`` / ``_now`` are
re-exported for callers (e.g. collab).
"""
from __future__ import annotations

from typing import Optional

from ..config import settings  # re-exported: tests monkeypatch app.vault.settings
from .org import OrgMixin
from .paths import _now, _ok, VaultKeys
from .sbir import SbirMixin
from .store import StorageMixin
from .versions import VersionMixin
from .work import WorkMixin


class Vault(StorageMixin, VaultKeys, VersionMixin, OrgMixin, SbirMixin, WorkMixin):
    """Composed facade. StorageMixin provides __init__ (root + S3)."""


_vault: Optional[Vault] = None


def get_vault() -> Vault:
    global _vault
    if _vault is None:
        _vault = Vault()
    return _vault


__all__ = ["Vault", "get_vault", "settings", "_ok", "_now"]
