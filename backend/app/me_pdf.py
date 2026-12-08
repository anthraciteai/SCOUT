"""Deterministic ME → PDF export with a relevant-skills table (no LLM)."""
from __future__ import annotations

import io
import re
from datetime import datetime, timezone
from typing import Any, Optional

from .me_versions import content_sha, current_meta, read_version_text
from .vault import get_vault


def _skills_rows(user_id: str, me_text: str) -> list[dict[str, str]]:
    v = get_vault()
    pack = v.read_json(f"users/{user_id}/resume/tags.json") or {}
    # pointer {sha} → versioned pack
    if isinstance(pack, dict) and pack.get("sha") and "phrases" not in pack:
        sha = str(pack["sha"])
        pack = v.read_json(f"users/{user_id}/resume/v/{sha}/tags.json") or pack
    phrases = list(pack.get("phrases") or []) if isinstance(pack, dict) else []
    kinds = pack.get("kinds") if isinstance(pack, dict) else {}
    if not isinstance(kinds, dict):
        kinds = {}

    # scrape skills-ish lines from ME
    for ln in (me_text or "").splitlines():
        s = ln.strip(" -*\t")
        if not s or len(s) > 80:
            continue
        if re.search(r"skills|proficient|technologies|stack", s, re.I) and ":" in s:
            right = s.split(":", 1)[1]
            for part in re.split(r"[,;/|]", right):
                p = part.strip()
                if 2 <= len(p) <= 48:
                    phrases.append(p)

    me_l = (me_text or "").lower()
    rows: list[dict[str, str]] = []
    seen: set[str] = set()
    for p in phrases:
        phrase = str(p).strip()
        if not phrase or len(phrase) < 2:
            continue
        key = phrase.lower()
        if key in seen:
            continue
        # must appear in ME text to avoid tag drift
        if key not in me_l:
            continue
        seen.add(key)
        evid_line = ""
        for ln in (me_text or "").splitlines():
            if key in ln.lower():
                evid_line = ln.strip()[:120]
                break
        kind = ""
        if isinstance(kinds, dict):
            for k, vals in kinds.items():
                if isinstance(vals, list) and any(str(x).lower() == key for x in vals):
                    kind = str(k)
                    break
        strength = kind or ("core" if len(phrase.split()) <= 3 else "mentioned")
        rows.append(
            {
                "skill": phrase[:60],
                "evidence": evid_line or "Mentioned in ME",
                "strength": strength[:24],
            }
        )
        if len(rows) >= 35:
            break
    return rows


def _header_lines(me_text: str, display_name: str) -> list[str]:
    lines = [ln.strip() for ln in (me_text or "").splitlines() if ln.strip()]
    out: list[str] = []
    if display_name:
        out.append(display_name)
    for ln in lines[:6]:
        if ln.lower().startswith("#"):
            continue
        if ln not in out:
            out.append(ln[:120])
        if len(out) >= 4:
            break
    return out or [display_name or "ME"]


def build_me_pdf(
    user_id: str,
    *,
    sha: Optional[str] = None,
    display_name: str = "",
) -> tuple[bytes, str]:
    """Return (pdf_bytes, sha)."""
    from reportlab.lib import colors
    from reportlab.lib.pagesizes import letter
    from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
    from reportlab.lib.units import inch
    from reportlab.platypus import (
        Paragraph,
        SimpleDocTemplate,
        Spacer,
        Table,
        TableStyle,
    )

    v = get_vault()
    cur = current_meta(user_id)
    use_sha = (sha or cur.get("sha") or "").strip()

    # Prefer a stored export for that version (true preview of an old artifact).
    if use_sha and v.exists(f"users/{user_id}/resume/v/{use_sha}/export.pdf"):
        cached = v.read_bytes(f"users/{user_id}/resume/v/{use_sha}/export.pdf")
        if cached and cached[:4] == b"%PDF":
            return cached, use_sha

    me = ""
    if use_sha:
        me = read_version_text(user_id, use_sha) or ""
    if not me.strip():
        # Live ME always wins if a version snapshot is missing (e.g. tags-only sha).
        me = v.read_text(f"users/{user_id}/me.md") or ""
        if me.strip():
            use_sha = content_sha(me)
    if not me.strip():
        raise ValueError("No ME text to export")

    if not display_name:
        display_name = v.read_text(f"users/{user_id}/display_name.txt").strip() or "ME"

    buf = io.BytesIO()
    doc = SimpleDocTemplate(
        buf,
        pagesize=letter,
        leftMargin=0.7 * inch,
        rightMargin=0.7 * inch,
        topMargin=0.6 * inch,
        bottomMargin=0.6 * inch,
    )
    styles = getSampleStyleSheet()
    title = ParagraphStyle("MeTitle", parent=styles["Heading1"], fontSize=16, spaceAfter=6)
    h2 = ParagraphStyle("MeH2", parent=styles["Heading2"], fontSize=12, spaceBefore=10, spaceAfter=6)
    body = ParagraphStyle("MeBody", parent=styles["Normal"], fontSize=9, leading=12)
    small = ParagraphStyle("MeSmall", parent=styles["Normal"], fontSize=8, textColor=colors.grey)

    story: list[Any] = []
    for i, line in enumerate(_header_lines(me, display_name)):
        story.append(Paragraph(_esc(line), title if i == 0 else body))
    story.append(Spacer(1, 8))

    story.append(Paragraph("Relevant skills", h2))
    rows = _skills_rows(user_id, me)
    if rows:
        data = [["Skill / phrase", "Evidence", "Strength"]]
        for r in rows:
            data.append(
                [
                    Paragraph(_esc(r["skill"]), body),
                    Paragraph(_esc(r["evidence"]), body),
                    Paragraph(_esc(r["strength"]), body),
                ]
            )
        table = Table(data, colWidths=[1.8 * inch, 4.0 * inch, 1.0 * inch])
        table.setStyle(
            TableStyle(
                [
                    ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#1a2332")),
                    ("TEXTCOLOR", (0, 0), (-1, 0), colors.whitesmoke),
                    ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                    ("FONTSIZE", (0, 0), (-1, 0), 9),
                    ("GRID", (0, 0), (-1, -1), 0.25, colors.HexColor("#445566")),
                    ("VALIGN", (0, 0), (-1, -1), "TOP"),
                    ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#f4f6f8")]),
                    ("LEFTPADDING", (0, 0), (-1, -1), 4),
                    ("RIGHTPADDING", (0, 0), (-1, -1), 4),
                    ("TOPPADDING", (0, 0), (-1, -1), 3),
                    ("BOTTOMPADDING", (0, 0), (-1, -1), 3),
                ]
            )
        )
        story.append(table)
    else:
        story.append(Paragraph("No tagged skills yet — re-tag ME on Profile.", body))

    story.append(Paragraph("Experience / projects", h2))
    for block in _me_paragraphs(me):
        story.append(Paragraph(block, body))
        story.append(Spacer(1, 4))

    stamp = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC")
    story.append(Spacer(1, 12))
    story.append(Paragraph(f"SCOUT export · sha {use_sha} · {stamp}", small))

    doc.build(story)
    pdf = buf.getvalue()
    # cache on version if we have a sha folder
    if use_sha and use_sha != "none":
        try:
            v.write_bytes(f"users/{user_id}/resume/v/{use_sha}/export.pdf", pdf)
        except Exception:
            pass
    return pdf, use_sha


def _esc(s: str) -> str:
    return (
        (s or "")
        .replace("&", "&amp;")
        .replace("<", "&lt;")
        .replace(">", "&gt;")
    )


def _me_paragraphs(me: str) -> list[str]:
    blocks: list[str] = []
    buf: list[str] = []
    for ln in (me or "").splitlines():
        if not ln.strip():
            if buf:
                blocks.append(" ".join(buf))
                buf = []
            continue
        if ln.lstrip().startswith(("-", "*", "•")):
            if buf:
                blocks.append(_esc(" ".join(buf)))
                buf = []
            blocks.append(_esc("• " + ln.lstrip("-*• ").strip()))
        elif re.match(r"^#{1,3}\s+", ln) or re.match(r"^[A-Z][A-Za-z /&-]{2,40}$", ln.strip()):
            if buf:
                blocks.append(_esc(" ".join(buf)))
                buf = []
            blocks.append(f"<b>{_esc(ln.lstrip('#').strip())}</b>")
        else:
            buf.append(ln.strip())
    if buf:
        blocks.append(_esc(" ".join(buf)))
    # skip header-ish first lines already shown
    return blocks[3:] if len(blocks) > 8 else blocks
