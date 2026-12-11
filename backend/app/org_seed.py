"""Seed Anthracite + Ken / Jake / Matt so an org can collaborate on day one."""
from __future__ import annotations

import hashlib
from pathlib import Path

from .config import settings
from .vault import Vault

COMPANY = "anthracite"

MISSION = """Anthracite AI builds on-prem / air-gapped software for DoD unmanned aviation.
We do not send raw telemetry or ULogs to the cloud. Local LLM (Ollama) on the edge.
Mission: drop a resume, surface qualified SBIR/STTR work, then write the bid as a team.
"""

PRODUCTS = """# Products

**VEIN** — fleet C2 / COP. TAK / ATAK / WinTAK plugin, live vehicle telemetry and video,
mission planning, grouping and assignment, signed commands with audit and replay,
DDIL store-and-forward.

**CANARI** — pre-flight and post-flight health for PX4 drones. ULog parse, phase
segmentation, robust z-score / Mahalanobis vs flock and vs self. GREEN / AMBER / RED
with no LLM in the safety path. Jetson on-device history.

**DAVY** — voice-enabled C2. On-device speech-to-intent, spoken confirmations, local
inference. Emits authorized intent into VEIN; never bypasses command leases.

**SCOUT** — this tool. Rank open DSIP topics, optional council, group writing.
"""

# Anthracite's council voices. Each becomes a product agent (company_agents);
# other companies define their own in the Company page.
PRODUCT_PROFILES = [
    {
        "id": "canari",
        "name": "Canari",
        "summary": "Aircraft-health product: PX4 ULog pre/post-flight scoring, GREEN / AMBER / RED.",
        "prompt": (
            "CANARI parses PX4 ULogs, scores pre-flight and post-flight health GREEN / AMBER / RED "
            "with robust z / Mahalanobis vs flock and vs self, and keeps Jetson on-device history. "
            "There is no LLM in the safety path. Judge whether the topic maps to Canari's goals and "
            "objectives. Do NOT ask whether the topic belongs to the Army/Navy/USAF/USMC mission."
        ),
        "keywords": ["PX4", "ULog", "flight log", "vehicle health", "prognostics", "anomaly detection", "Jetson"],
        "enabled": True,
    },
    {
        "id": "vein",
        "name": "Vein",
        "summary": "Fleet C2 / COP: TAK / ATAK / WinTAK, live telemetry and video, signed commands.",
        "prompt": (
            "VEIN is the product, not a generic technical analyst: fleet C2 / common operating "
            "picture, TAK / ATAK / WinTAK, live telemetry and video, mission planning, grouping and "
            "assignment, signed commands with audit, DDIL store-and-forward. Map the required "
            "technical work to capabilities VEIN actually ships and skills we can actually show."
        ),
        "keywords": ["TAK", "ATAK", "common operating picture", "C2", "mission planning", "DDIL", "telemetry"],
        "enabled": True,
    },
    {
        "id": "davy",
        "name": "Davy",
        "summary": "Voice-activated C2: wake word, on-device speech-to-intent, spoken confirmations.",
        "prompt": (
            "DAVY is a voice-activated C2 system: wake word, on-device speech-to-text, "
            "speech-to-intent, spoken confirmations, local inference. It emits authorized intent "
            "into VEIN and never bypasses command leases. Davy is NOT a capture strategist or a "
            "proposal writer. If the topic is not about voice C2, spoken command, hands-busy "
            "control, or that class of operator interface, say so."
        ),
        "keywords": ["voice", "speech", "speech-to-intent", "hands-free", "natural language command", "wake word"],
        "enabled": True,
    },
    {
        "id": "scout",
        "name": "SCOUT",
        "summary": "This tool: rank open DSIP topics, optional council, group writing.",
        "prompt": "",
        "keywords": [],
        "enabled": False,
    },
]

PEOPLE = [
    {
        "user_id": "ken",
        "display_name": "Ken",
        "skills": [
            "PX4",
            "ULog",
            "Jetson",
            "Python",
            "CANARI scoring",
            "companion-computer health",
            "Mahalanobis / robust-z",
        ],
        "me": """Ken — GNC / vehicle health.

Hands-on: PX4, ArduPilot, ULog flight logs, autopilot parameters, motor/vibration/IMU
health, NVIDIA Jetson companion computers, Python, CANARI cohort scoring (median/MAD,
Mahalanobis, IsolationForest). Comfortable wiring on-device history so a bird is judged
against its flock and against itself — not a cloud model.
""",
    },
    {
        "user_id": "jake",
        "display_name": "Jake",
        "skills": [
            "TAK",
            "ATAK",
            "VEIN C2",
            "React",
            "Docker",
            "mission planning",
            "signed commands",
        ],
        "me": """Jake — C2 / TAK / frontend.

Hands-on: TAK / ATAK / WinTAK plugins, VEIN leases and signed commands, React, Docker,
nginx, mission planning UI, grouping/assignment, DDIL store-and-forward. Builds the COP
the operator actually looks at. Does not pretend to tune PX4 PIDs.
""",
    },
    {
        "user_id": "matt",
        "display_name": "Matt",
        "skills": [
            "DAVY voice",
            "Ollama",
            "capture writing",
            "SBIR/STTR",
            "on-device STT",
            "proposal narrative",
        ],
        "me": """Matt — capture + edge voice.

Hands-on: DAVY speech-to-intent, Ollama local inference, on-device STT, SBIR/STTR
proposal narrative, win themes, TPOC questions, debrief mining. Turns Ken's health
math and Jake's C2 into a story a TPOC will fund. Does not invent flight-stack skills.
""",
    },
    {
        "user_id": "dev",
        "display_name": "Dev",
        "skills": ["SCOUT", "local-first"],
        "me": "",
    },
]


def _passwd(user_id: str, password: str) -> str:
    return hashlib.sha256(f"{user_id}:{password}".encode()).hexdigest()


def verify_password(vault: Vault, user_id: str, password: str) -> bool:
    stored = vault.read_text(f"users/{user_id}/passwd").strip()
    if not stored:
        return False
    return stored == _passwd(user_id, password)


def _seed_tags(vault: Vault) -> None:
    """Prefix-local packs: companies/{id}/tags.json and users/{id}/resume/…"""
    from . import catalog

    catalog.refresh_company_tags_from_vault(COMPANY)
    for p in PEOPLE:
        uid = p["user_id"]
        me = vault.read_text(f"users/{uid}/me.md")
        skills = "\n".join(vault.lines(f"users/{uid}/skills.txt"))
        blob = f"{me}\n{skills}".strip()
        if blob:
            catalog.refresh_resume_tags_from_text(uid, blob, kind="me")


def seed_org(vault: Vault) -> None:
    emp_txt = f"companies/{COMPANY}/employees.txt"
    already = bool(vault.company_employees(COMPANY) or vault.lines(emp_txt))
    if already:
        _ensure_company_profile(vault, COMPANY, "verified")
        _maybe_fill_products(vault)
        if not vault.company_employees(COMPANY):
            names = vault.lines(emp_txt) or [p["user_id"] for p in PEOPLE]
            for uid in names:
                label = vault.read_text(f"users/{uid}/display_name.txt").strip() or uid
                vault.hire(COMPANY, uid, label)
        for p in PEOPLE:
            vault.refresh_user_meta(p["user_id"])
        _seed_tags(vault)
        return

    vault.write_text(f"companies/{COMPANY}/mission.txt", MISSION)
    vault.write_text(f"companies/{COMPANY}/products.md", _products_text())
    _ensure_product_profiles(vault)
    _ensure_company_profile(vault, COMPANY, "verified")
    vault.write_text(f"groups/{COMPANY}/capture/members.txt", "ken\njake\nmatt\ndev\n")
    vault.write_text(f"groups/{COMPANY}/capture/sbir.txt", "")

    for p in PEOPLE:
        uid = p["user_id"]
        vault.write_text(f"users/{uid}/display_name.txt", p["display_name"] + "\n")
        vault.write_text(f"users/{uid}/passwd", _passwd(uid, uid) + "\n")
        vault.write_text(f"users/{uid}/skills.txt", "\n".join(p["skills"]) + "\n")
        if p["me"]:
            vault.write_text(f"users/{uid}/me.md", p["me"])
        vault.hire(COMPANY, uid, p["display_name"])
    _seed_tags(vault)


def _products_text() -> str:
    host = Path(__file__).resolve().parents[2] / "data" / "anthracite-capabilities.md"
    if host.is_file():
        return host.read_text(encoding="utf-8")
    vol = Path(settings.data_dir) / "anthracite-capabilities.md"
    if vol.is_file():
        return vol.read_text(encoding="utf-8")
    return PRODUCTS


def _maybe_fill_products(vault: Vault) -> None:
    if not vault.read_text(f"companies/{COMPANY}/products.md").strip():
        vault.write_text(f"companies/{COMPANY}/products.md", _products_text())
    if not vault.read_text(f"companies/{COMPANY}/mission.txt").strip():
        vault.write_text(f"companies/{COMPANY}/mission.txt", MISSION)
    _ensure_product_profiles(vault)


def _ensure_product_profiles(vault: Vault) -> None:
    """Seed products.json once; on later boots only fill blank prompts/keywords
    on products whose names match, so edits made in the UI are never overwritten."""
    key = f"companies/{COMPANY}/products.json"
    stored = vault.read_json(key)
    current = stored.get("products") if isinstance(stored, dict) else None
    if not isinstance(current, list) or not current:
        vault.write_json(key, {"products": PRODUCT_PROFILES})
        return
    seeds = {p["name"].lower(): p for p in PRODUCT_PROFILES}
    changed = False
    for p in current:
        if not isinstance(p, dict):
            continue
        seed = seeds.get(str(p.get("name") or "").strip().lower())
        if not seed:
            continue
        for field in ("prompt", "keywords", "summary"):
            if not p.get(field) and seed.get(field):
                p[field] = seed[field]
                changed = True
    if changed:
        vault.write_json(key, {"products": current})


def _ensure_company_profile(vault: Vault, company_id: str, status: str) -> None:
    key = f"companies/{company_id}/profile.json"
    cur = vault.read_json(key)
    prof = cur if isinstance(cur, dict) else {}
    prof.setdefault("company_id", company_id)
    prof.setdefault("company_name", company_id)
    prof.setdefault("verification_status", status)
    prof.setdefault("plan", "enterprise")
    if not prof.get("cage_code"):
        prof["cage_code"] = "TBD00"
    vault.write_json(key, prof)
