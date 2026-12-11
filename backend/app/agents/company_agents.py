"""Per-company product voices: one council agent per product in products.json.

Each company defines its own lineup at companies/{cid}/products.json (vault:
local disk mirrored to S3, or SeaweedFS locally), so a company with 4 products
gets 4 possible voices and one with 9 gets 9. A council run only seats the few
products that best match the topic (keywords + cached embeddings, no LLM).
"""
from __future__ import annotations

import hashlib
import json
import math
import re
from typing import Any, Optional

from .. import ollama_client
from ..config import settings
from ..vault import get_vault
from .personas import FIXED_AGENTS
from .prompts import product_agent_system

DEFAULT_TOP_K = 3


class UnknownAgent(KeyError):
    """Neither a fixed voice nor one of the company's products."""


def _products_key(company_id: str) -> str:
    return f"companies/{company_id}/products.json"


def _vectors_key(company_id: str) -> str:
    return f"companies/{company_id}/product_vectors.json"


def _sha(text: str) -> str:
    return hashlib.sha256(text.encode("utf-8")).hexdigest()[:16]


def load_products(company_id: Optional[str], *, include_disabled: bool = False) -> list[dict]:
    """The company's products in the order it listed them (enabled only by default)."""
    company_id = company_id or settings.default_company
    if not company_id:
        return []
    from ..routers.org.products import _coerce_profiles, _parse_products_md

    v = get_vault()
    profiles = _coerce_profiles(v.read_json(_products_key(company_id)))
    if profiles is None:
        profiles = _parse_products_md(v.read_text(f"companies/{company_id}/products.md"))
    fixed = {n.lower() for n in FIXED_AGENTS}
    out: list[dict] = []
    for p in profiles:
        if not include_disabled and p.get("enabled") is False:
            continue
        if p["name"].lower() in fixed:
            p = {**p, "name": f"{p['name']} (product)"}
        out.append(p)
    return out


def find_product(products: list[dict], name_or_id: str) -> Optional[dict]:
    key = (name_or_id or "").strip().lower()
    if key.startswith("product:"):
        key = key[len("product:"):]
    for p in products:
        if p["name"].lower() == key or p["id"].lower() == key:
            return p
    return None


def products_sha(products: list[dict]) -> str:
    """Fingerprint of the prompts a run used; editing a product changes it."""
    body = json.dumps(
        [[p.get("id"), p.get("name"), p.get("summary"), p.get("prompt")] for p in products],
        ensure_ascii=False,
    )
    return _sha(body)


def _embed_source(p: dict) -> str:
    kws = ", ".join(p.get("keywords") or [])
    return f"{p['name']}\n{p.get('summary') or ''}\n{p.get('prompt') or ''}\n{kws}".strip()[:6000]


def _cosine(a: Optional[list[float]], b: Optional[list[float]]) -> Optional[float]:
    if not a or not b or len(a) != len(b):
        return None
    dot = sum(x * y for x, y in zip(a, b))
    na = math.sqrt(sum(x * x for x in a))
    nb = math.sqrt(sum(y * y for y in b))
    if na == 0 or nb == 0:
        return None
    return dot / (na * nb)


def _keyword_signal(p: dict, topic_lower: str) -> float:
    terms = [str(k).lower() for k in (p.get("keywords") or [])] + [p["name"].lower()]
    terms = [t for t in terms if len(t) >= 3]
    if not terms:
        return 0.0
    hits = sum(1 for t in terms if re.search(rf"\b{re.escape(t)}\b", topic_lower))
    return min(1.0, hits / 3)


async def _product_vectors(company_id: str, products: list[dict]) -> dict[str, list[float]]:
    """Embeddings per product, cached by text hash so only edits cost a call."""
    v = get_vault()
    store = v.read_json(_vectors_key(company_id))
    store = store if isinstance(store, dict) else {}
    out: dict[str, list[float]] = {}
    dirty = False
    for p in products:
        src = _embed_source(p)
        h = _sha(src)
        ent = store.get(p["id"])
        if isinstance(ent, dict) and ent.get("sha") == h and ent.get("vec"):
            out[p["id"]] = ent["vec"]
            continue
        vec = await ollama_client.embed(src)
        if vec:
            store[p["id"]] = {"sha": h, "vec": vec}
            out[p["id"]] = vec
            dirty = True
    if dirty:
        v.write_json(_vectors_key(company_id), store, compact=True)
    return out


async def select_products(
    company_id: Optional[str],
    topic_text: str,
    *,
    topic_vec: Optional[list[float]] = None,
    k: int = DEFAULT_TOP_K,
    include: Optional[list[str]] = None,
) -> tuple[list[dict], dict[str, float]]:
    """Pick the products to seat on the council for this topic.

    Returns (picked products, {name: score}). Always picks at least one product
    when the company has any; `include` forces extra products in by name/id."""
    company_id = company_id or settings.default_company
    products = load_products(company_id)
    if not products:
        return [], {}
    k = max(1, int(k or DEFAULT_TOP_K))
    low = (topic_text or "").lower()

    cos: dict[str, float] = {}
    try:
        if topic_vec is None:
            topic_vec = await ollama_client.embed((topic_text or "")[:6000])
        if topic_vec:
            vecs = await _product_vectors(company_id, products)
            for p in products:
                c = _cosine(topic_vec, vecs.get(p["id"]))
                if c is not None:
                    cos[p["id"]] = c
    except Exception:
        cos = {}
    # Embedding bands differ per model; only the ranking between products matters.
    rel: dict[str, float] = {}
    if cos:
        lo, hi = min(cos.values()), max(cos.values())
        for pid, c in cos.items():
            rel[pid] = 1.0 if hi == lo else (c - lo) / (hi - lo)

    scores: dict[str, float] = {}
    for p in products:
        kw = _keyword_signal(p, low)
        r = rel.get(p["id"])
        scores[p["name"]] = round(0.5 * kw + 0.5 * r if r is not None else kw, 3)

    ranked = sorted(products, key=lambda p: scores[p["name"]], reverse=True)
    top = scores[ranked[0]["name"]]
    if top <= 0:
        picked = products[:k]
    else:
        floor = max(0.1, 0.35 * top)
        picked = [p for p in ranked if scores[p["name"]] >= floor][:k] or ranked[:1]

    for want in include or []:
        p = find_product(products, want)
        if p and p not in picked:
            picked.append(p)
    return picked, scores


async def run_product_agent(
    product: dict,
    topic_text: str,
    resume_text: str,
    extra: str = "",
    *,
    model: Optional[str] = None,
) -> dict[str, Any]:
    from ._common import _agent_prompt

    system = product_agent_system(product["name"], product.get("summary") or "", product.get("prompt") or "")
    result = await ollama_client.chat_json(
        system,
        _agent_prompt(topic_text, resume_text, extra),
        temperature=0.3,
        model=model,
    )
    if not isinstance(result, dict):
        result = {"raw": str(result)}
    result["_role"] = product.get("summary") or f"{product['name']} the product"
    result["_kind"] = "product"
    result["_product_id"] = product["id"]
    return result


def product_chat_system(product: dict) -> str:
    return product_agent_system(product["name"], product.get("summary") or "", product.get("prompt") or "")
