"""Employment gates, rosters, and the bundled-resume assembly.

Membership is gated by the existence of ``companies/{cid}/employees/{uid}``;
everything else (reverse index, employees.txt, user meta) is derived from it.
"""
from __future__ import annotations

from typing import Any, Optional

from ..identity import Identity
from .paths import _now, _ok


class OrgMixin:
    def hire(self, company_id: str, user_id: str, display_name: str = "") -> None:
        """Create the employment gate. Login never does this."""
        cid, uid = _ok(company_id), _ok(user_id)
        self.write_text(self.employee_key(cid, uid), (display_name or uid) + "\n")
        self.write_text(self.user_company_key(uid, cid), cid + "\n")
        self._rewrite_employees_txt(cid)
        self.refresh_user_meta(uid)

    def unhire(self, company_id: str, user_id: str) -> None:
        """Delete the employment gate. Reverse index and roster follow."""
        cid, uid = _ok(company_id), _ok(user_id)
        self.delete(self.employee_key(cid, uid))
        self.delete(self.user_company_key(uid, cid))
        self._rewrite_employees_txt(cid)
        self.refresh_user_meta(uid)

    def _rewrite_employees_txt(self, company_id: str) -> None:
        people = self.company_employees(company_id)
        self.write_text(
            f"companies/{_ok(company_id)}/employees.txt",
            ("\n".join(people) + "\n") if people else "",
        )

    def refresh_user_meta(self, user_id: str) -> dict[str, Any]:
        uid = _ok(user_id)
        companies = self.user_companies(uid)
        body = {
            "user_id": uid,
            "companies": companies,
            "company_id": companies[0] if companies else "",
            "updated_at": _now(),
        }
        self.write_json(self.user_meta_key(uid), body, compact=True)
        return body

    def company_employees(self, company_id: str) -> list[str]:
        """Roster from employees/{uid} files. employees.txt is not consulted."""
        prefix = f"companies/{_ok(company_id)}/employees/"
        found: list[str] = []
        for key in self.list_prefix(prefix):
            name = key[len(prefix) :].lstrip("/")
            if name and "/" not in name:
                found.append(name)
        return sorted(found)

    def user_companies(self, user_id: str) -> list[str]:
        """Orgs this person claims, intersected with the employment gate."""
        uid = _ok(user_id)
        prefix = f"users/{uid}/companies/"
        out: list[str] = []
        for key in self.list_prefix(prefix):
            cid = key[len(prefix) :].lstrip("/")
            if cid and "/" not in cid and self.exists(self.employee_key(cid, uid)):
                out.append(cid)
        return out

    def in_company(self, ident: Identity, company_id: Optional[str] = None) -> bool:
        cid = _ok(company_id or ident.company_id)
        return self.exists(self.employee_key(cid, ident.user_id))

    def bundle_resume(self, ident: Identity) -> str:
        uid = _ok(ident.user_id)
        cid = _ok(ident.company_id)
        parts: list[str] = []
        me = self.read_text(f"users/{uid}/me.md").strip()
        if me:
            parts.append(f"=== ME (this person — tools, jobs, stack) ===\n{me}")
        mission = self.read_text(f"companies/{cid}/mission.txt").strip()
        products = self.read_text(f"companies/{cid}/products.md").strip()
        company = "\n\n".join(p for p in (mission, products) if p)
        if company:
            parts.append(f"=== COMPANY / PRODUCTS ===\n{company}")
        mates: list[str] = []
        for other in self.company_employees(cid):
            if other == uid:
                continue
            skills = self.read_text(f"users/{_ok(other)}/skills.txt").strip()
            name = self.read_text(f"users/{_ok(other)}/display_name.txt").strip() or other
            if skills:
                mates.append(f"{name} ({other}): {skills}")
        if mates:
            parts.append(
                "=== TEAMMATES (same org — complementary skills for the proposal; "
                "do not pretend these are YOUR hands-on tools) ===\n" + "\n".join(mates)
            )
        return "\n\n".join(parts)

    def roster(self, company_id: str) -> list[dict]:
        cid = _ok(company_id)
        out = []
        for uid in self.company_employees(cid):
            out.append(
                {
                    "user_id": uid,
                    "display_name": self.read_text(f"users/{_ok(uid)}/display_name.txt").strip() or uid,
                    "skills": self.lines(f"users/{_ok(uid)}/skills.txt"),
                    "sbirs": self.user_sbirs(uid),
                }
            )
        return out
