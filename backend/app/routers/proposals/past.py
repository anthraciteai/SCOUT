"""Reference past proposals — token-cheap "Addressed before?" retrieval.

The whole point of this module is to answer "have we already addressed this
gap / red flag / requirement in a prior proposal?" WITHOUT ever feeding the
proposal text into a chat prompt. Proposals are chunked once, each chunk is
embedded once, and lookups are an in-process cosine scan returning the
matching passages verbatim. Zero chat tokens per lookup.
"""
from __future__ import annotations

import json
import re
from typing import Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from pydantic import BaseModel
from sqlmodel import Session, select

from ... import docling_service, ollama_client
from ...catalog.text import cosine, jaccard
from ...config import settings
from ...db import get_session
from ...identity import Identity, get_identity
from ...models import PastProposal, Proposal
from ...ollama_client._base import _use_bedrock

router = APIRouter(prefix="/api/proposals", tags=["proposals"])


# --------------------------------------------------------------------------- #
# chunking + embedding helpers (all local, 0 chat tokens)                     #
# --------------------------------------------------------------------------- #
_PAGE_MARKER = re.compile(r"^-{2,}\s*\d+\s+of\s+\d+\s*-{2,}$", re.I)
_MD_HEAD = re.compile(r"^#{1,6}\s+")
_NUM_HEAD = re.compile(r"^\d+(\.\d+)*\.?\s+[A-Za-z]")


def _looks_heading(s: str) -> bool:
    if not s or len(s) > 90:
        return False
    if _MD_HEAD.match(s):
        return True
    if _NUM_HEAD.match(s) and len(s.split()) <= 12:
        return True
    return False


def _tokens(text: str) -> set[str]:
    return {w for w in re.findall(r"[a-z0-9]{3,}", (text or "").lower())}


def chunk_text(text: str, target_words: int = 250) -> list[dict]:
    """Split a proposal into ~target_words chunks on heading/paragraph bounds."""
    chunks: list[dict] = []
    cur_heading = ""
    buf: list[str] = []
    buf_words = 0

    def flush() -> None:
        nonlocal buf, buf_words
        body = "\n".join(buf).strip()
        if body:
            chunks.append({"heading": cur_heading, "text": body})
        buf = []
        buf_words = 0

    for raw in (text or "").splitlines():
        line = raw.rstrip()
        s = line.strip()
        if _PAGE_MARKER.match(s):
            continue
        if _looks_heading(s):
            flush()
            cur_heading = _MD_HEAD.sub("", s).strip()
            continue
        if not s:
            if buf_words >= target_words:
                flush()
            else:
                buf.append("")
            continue
        buf.append(line)
        buf_words += len(s.split())
        if buf_words >= target_words:
            flush()
    flush()

    # merge away tiny fragments into the previous chunk
    merged: list[dict] = []
    for c in chunks:
        if merged and len(c["text"].split()) < 12:
            merged[-1]["text"] = (merged[-1]["text"] + "\n" + c["text"]).strip()
        else:
            merged.append(c)
    return merged


def embed_model_name() -> str:
    try:
        if _use_bedrock():
            return getattr(settings, "bedrock_embed_model_id", "") or "bedrock-embed"
    except Exception:
        pass
    return getattr(settings, "ollama_embed_model", "") or "ollama-embed"


async def embed_chunks(raw_chunks: list[dict]) -> tuple[list[dict], str]:
    """Embed each chunk. Returns (chunks_with_embeddings, embed_model_label)."""
    out: list[dict] = []
    for c in raw_chunks:
        vec = await ollama_client.embed((c["text"] or "")[:6000])
        entry = {"heading": c.get("heading", ""), "text": c["text"]}
        if vec:
            entry["embedding"] = vec
        out.append(entry)
    return out, embed_model_name()


def _excerpt(text: str, max_words: int = 90, max_chars: int = 650) -> str:
    words = (text or "").split()
    out = " ".join(words[:max_words])
    if len(out) > max_chars:
        out = out[:max_chars].rsplit(" ", 1)[0] + "…"
    elif len(words) > max_words:
        out = out + "…"
    return out.strip()


# --------------------------------------------------------------------------- #
# serialization                                                               #
# --------------------------------------------------------------------------- #
def _serialize(p: PastProposal) -> dict:
    try:
        chunks = json.loads(p.chunks_json or "[]")
    except Exception:
        chunks = []
    embedded = any(isinstance(c, dict) and c.get("embedding") for c in chunks)
    return {
        "id": p.id,
        "title": p.title,
        "filename": p.filename,
        "topic_code": p.topic_code,
        "source": p.source,
        "chars": len(p.extracted_text or ""),
        "chunk_count": len(chunks),
        "embedded": embedded,
        "embed_model": p.embed_model,
        "created_at": p.created_at.isoformat(),
    }


# --------------------------------------------------------------------------- #
# routes                                                                      #
# --------------------------------------------------------------------------- #
@router.get("/past")
def list_past(
    ident: Identity = Depends(get_identity),
    session: Session = Depends(get_session),
):
    rows = session.exec(
        select(PastProposal)
        .where(PastProposal.company_id == ident.company_id)
        .order_by(PastProposal.created_at.desc())
    ).all()
    return [_serialize(p) for p in rows]


@router.post("/past")
async def upload_past(
    file: UploadFile = File(...),
    title: Optional[str] = Form(None),
    topic_code: Optional[str] = Form(None),
    ident: Identity = Depends(get_identity),
    session: Session = Depends(get_session),
):
    data = await file.read()
    text = docling_service.extract_text(file.filename or "upload", data)
    if not (text or "").strip():
        raise HTTPException(status_code=400, detail="Could not extract any text from that file")
    chunks, model = await embed_chunks(chunk_text(text))
    p = PastProposal(
        company_id=ident.company_id,
        user_id=ident.user_id,
        title=(title or file.filename or "Proposal").strip(),
        filename=file.filename,
        topic_code=topic_code,
        source="upload",
        extracted_text=text,
        chunks_json=json.dumps(chunks),
        embed_model=model,
    )
    session.add(p)
    session.commit()
    session.refresh(p)
    return _serialize(p)


@router.delete("/past/{pid}")
def delete_past(
    pid: int,
    ident: Identity = Depends(get_identity),
    session: Session = Depends(get_session),
):
    p = session.get(PastProposal, pid)
    if not p or p.company_id != ident.company_id:
        raise HTTPException(status_code=404, detail="Not found")
    session.delete(p)
    session.commit()
    return {"ok": True}


@router.post("/past/index-existing")
async def index_existing(
    ident: Identity = Depends(get_identity),
    session: Session = Depends(get_session),
):
    """Chunk + embed already-saved Scout proposal drafts into the reference
    library so they're searchable without re-uploading anything."""
    existing = session.exec(
        select(PastProposal).where(
            PastProposal.company_id == ident.company_id,
            PastProposal.source == "scout",
        )
    ).all()
    have = {(p.title, p.topic_code) for p in existing}

    rows = session.exec(select(Proposal)).all()
    imported = 0
    skipped = 0
    for pr in rows:
        content = (pr.content or "").strip()
        if len(content) < 400:  # skip empty/stub drafts
            skipped += 1
            continue
        key = (pr.title or "Untitled Proposal", pr.topic_code)
        if key in have:
            skipped += 1
            continue
        chunks, model = await embed_chunks(chunk_text(content))
        session.add(
            PastProposal(
                company_id=ident.company_id,
                user_id=ident.user_id,
                title=pr.title or "Untitled Proposal",
                filename=None,
                topic_code=pr.topic_code,
                source="scout",
                extracted_text=content,
                chunks_json=json.dumps(chunks),
                embed_model=model,
            )
        )
        have.add(key)
        imported += 1
    session.commit()
    return {"imported": imported, "skipped": skipped}


class MatchBody(BaseModel):
    query: str
    topic_id: Optional[str] = None
    k: int = 3


@router.post("/past/match")
async def match_past(
    body: MatchBody,
    ident: Identity = Depends(get_identity),
    session: Session = Depends(get_session),
):
    """Embed the query and cosine-scan the company's indexed chunks. Returns
    the top matching passages verbatim. No chat call — pure retrieval."""
    rows = session.exec(
        select(PastProposal).where(PastProposal.company_id == ident.company_id)
    ).all()
    if not rows:
        return {"query": body.query, "results": [], "indexed": 0}

    model = embed_model_name()
    qvec = await ollama_client.embed((body.query or "")[:2000])
    qtokens = _tokens(body.query)

    scored: list[tuple[float, PastProposal, dict]] = []
    for r in rows:
        try:
            chunks = json.loads(r.chunks_json or "[]")
        except Exception:
            continue
        same_model = r.embed_model == model
        for ch in chunks:
            if not isinstance(ch, dict):
                continue
            emb = ch.get("embedding")
            score: Optional[float] = None
            if qvec and emb and same_model:
                score = cosine(qvec, emb)
            if score is None:  # fall back to lexical overlap
                score = jaccard(qtokens, _tokens(ch.get("text", "")))
            scored.append((float(score or 0.0), r, ch))

    scored.sort(key=lambda x: x[0], reverse=True)

    k = max(1, min(body.k or 3, 8))
    floor = 0.15
    results = []
    for score, r, ch in scored[:k]:
        if score < floor:
            continue
        results.append(
            {
                "proposal_id": r.id,
                "title": r.title,
                "topic_code": r.topic_code,
                "source": r.source,
                "heading": ch.get("heading", "") or "",
                "excerpt": _excerpt(ch.get("text", "")),
                "score": round(float(score), 3),
            }
        )
    return {"query": body.query, "results": results, "indexed": len(rows)}
