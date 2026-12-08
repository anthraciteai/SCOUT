"""Deployment admin: storage targets + backup/sync. Super-admin only.

Products and people management already live on the Org router (/api/org/*);
this router owns the new backup/sync surface for local deployments.
"""
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlmodel import Session

from .. import admin_sync, admin_metrics, keycloak_admin
from ..db import get_session
from ..identity import Identity, require_admin
from ..vault import get_vault

router = APIRouter(prefix="/api/admin", tags=["admin"])


# ---------------- Metrics / KPIs ----------------


@router.get("/metrics")
def metrics(
    ident: Identity = Depends(require_admin),
    session: Session = Depends(get_session),
):
    return admin_metrics.compute_metrics(session)


# ---------------- Users (Keycloak realm + vault roster) ----------------


@router.get("/keycloak/groups")
async def keycloak_groups(ident: Identity = Depends(require_admin)):
    if not keycloak_admin.configured():
        return {"configured": False, "groups": []}
    try:
        return {"configured": True, "groups": await keycloak_admin.list_groups()}
    except keycloak_admin.KeycloakAdminError as e:
        raise HTTPException(status_code=e.status, detail=str(e))


@router.get("/users")
async def list_users(ident: Identity = Depends(require_admin)):
    """Deployment users: Keycloak sign-in accounts merged with the company
    vault roster, so you can see who can log in and who is actually employed."""
    v = get_vault()
    cid = ident.company_id
    roster = {r["user_id"].lower(): r for r in v.roster(cid)}

    kc_configured = keycloak_admin.configured()
    kc_error: Optional[str] = None
    kc_users: list[dict] = []
    if kc_configured:
        try:
            kc_users = await keycloak_admin.list_users()
        except keycloak_admin.KeycloakAdminError as e:
            kc_error = str(e)

    merged: dict[str, dict] = {}
    for u in kc_users:
        uname = (u.get("username") or "").lower()
        if not uname:
            continue
        merged[uname] = {
            "user_id": uname,
            "display_name": u.get("display_name") or uname,
            "email": u.get("email"),
            "enabled": u.get("enabled", True),
            "groups": u.get("groups") or [],
            "in_keycloak": True,
            "employed": uname in roster,
            "skills": (roster.get(uname) or {}).get("skills", []),
            "sbirs": len((roster.get(uname) or {}).get("sbirs", [])),
        }
    # Employees that have no Keycloak account yet (e.g. seeded in the vault).
    for uname, r in roster.items():
        if uname not in merged:
            merged[uname] = {
                "user_id": uname,
                "display_name": r.get("display_name") or uname,
                "email": None,
                "enabled": True,
                "groups": [],
                "in_keycloak": False,
                "employed": True,
                "skills": r.get("skills", []),
                "sbirs": len(r.get("sbirs", [])),
            }

    return {
        "company_id": cid,
        "keycloak_configured": kc_configured,
        "keycloak_error": kc_error,
        "users": sorted(merged.values(), key=lambda x: x["user_id"]),
    }


class CreateUserBody(BaseModel):
    username: str
    password: str
    email: Optional[str] = None
    first_name: Optional[str] = None
    last_name: Optional[str] = None
    group: Optional[str] = None
    temporary_password: bool = True
    hire: bool = True  # also add the employment gate in the company vault


@router.post("/users")
async def create_user(body: CreateUserBody, ident: Identity = Depends(require_admin)):
    """Provision a sign-in account in Keycloak (with a temp password + group)
    and, by default, hire them into this company's vault in one shot."""
    try:
        result = await keycloak_admin.create_user(
            username=body.username,
            password=body.password,
            email=body.email,
            first_name=body.first_name,
            last_name=body.last_name,
            group=body.group,
            temporary_password=body.temporary_password,
        )
    except keycloak_admin.KeycloakAdminError as e:
        raise HTTPException(status_code=e.status, detail=str(e))

    uid = result["username"]
    if body.hire:
        v = get_vault()
        display = " ".join(x for x in [body.first_name, body.last_name] if x).strip() or uid
        v.hire(ident.company_id, uid, display)
        result["hired_into"] = ident.company_id

    return result


@router.get("/storage/targets")
def storage_targets(ident: Identity = Depends(require_admin)):
    return {"targets": admin_sync.describe_targets(), "prefixes": admin_sync.PREFIXES}


@router.get("/sync/diff")
def sync_diff(
    source: str,
    dest: str,
    prefix: str = "",
    ident: Identity = Depends(require_admin),
):
    if source == dest:
        raise HTTPException(status_code=400, detail="source and dest must differ")
    prefixes = [prefix] if prefix else admin_sync.PREFIXES
    try:
        return admin_sync.diff(source, dest, prefixes)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))


class SyncBody(BaseModel):
    source: str
    dest: str
    prefixes: list[str] = Field(default_factory=lambda: list(admin_sync.PREFIXES))
    dry_run: bool = True


@router.post("/sync/run")
def sync_run(body: SyncBody, ident: Identity = Depends(require_admin)):
    if body.source == body.dest:
        raise HTTPException(status_code=400, detail="source and dest must differ")
    prefixes = [p for p in body.prefixes if p in admin_sync.PREFIXES] or list(admin_sync.PREFIXES)
    try:
        return admin_sync.start_sync(body.source, body.dest, prefixes, body.dry_run, ident.user_id)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.get("/sync/jobs")
def sync_jobs(ident: Identity = Depends(require_admin)):
    return {"jobs": admin_sync.recent_jobs()}


@router.get("/sync/jobs/{job_id}")
def sync_job(job_id: str, ident: Identity = Depends(require_admin)):
    job = admin_sync.get_job(job_id)
    if not job:
        raise HTTPException(status_code=404, detail="no such job (may have expired)")
    return job
