# Backend API

FastAPI app in `backend/app/`. Routers live in `app/routers/` and are registered in
`app/main.py`. Interactive docs when running: **http://localhost:8000/docs**.

All business routes are under `/api`. When `AUTH_DISABLED=false`, requests are Bearer-gated
(see [auth](#auth)).

## Routers

| Router | Prefix | What it does |
|--------|--------|--------------|
| `system` | `/api/system` | Health + status (`auth_disabled`, model info). |
| `auth` | `/api/auth` | `status`, `login`, `me`. Identity + stub/Keycloak tokens. |
| `org` | `/api/org` | Company mission/products (incl. structured per-product build-prompts); per-bid SBIR workspace; shared `proposal.md`; group collab (overlap refresh/promote). |
| `topics` | `/api/topics` | DSIP topics: `search`, `{id}` detail, `{id}/questions`, `{id}/download/{fmt}`, `{id}/reference/{name}`. |
| `topic_intel` | `/api/topics` | OCR → summary → fit for one topic (see below). |
| `matches` | `/api/matches` | Resume → DSIP ranking (the Inbox). Scan, inbox read, per-topic `llm_reason`. |
| `catalog` | `/api/catalog` | Build/search the local topic catalog. `POST /refresh?skip_existing=true` = Fresh pull (insert-only). |
| `topics` | `/api/topics` | DSIP proxy. `GET /search` (now accepts `cycle` + `release`), `GET /solicitations` (live BAA list), `GET /releases?cycle=…` (distinct releases across all statuses). |
| `analysis` | `/api/analysis` | The Council (multi-agent) + per-agent working-log chat. |
| `curation` | `/api/curation` | **MASTER** (admin): review/edit/version/publish the GLOBAL artifacts — OCR, tags, summary, and the solicitation-intrinsic agents (objectives, program office). |
| `team` | `/api/team` | Company roster. |
| `tracker` | `/api/tracker` | Pipeline stages + outcomes (the bid tracker). |
| `proposals` | `/api/proposals` | Proposal drafts + persona reviews. |
| `debriefs` | `/api/debriefs` | Debrief upload → OCR → lessons. |
| `resume` | `/api/resume` | Resume upload/parse; mark **ME**. |

> Note: `topics` and `topic_intel` share the `/api/topics` prefix. Because `topics` defines a
> catch-all `GET /{topic_id}`, any new single-segment route on `topic_intel` must use a
> two-segment path (e.g. `GET /api/topics/mine/fits`) to avoid being swallowed.

## Topic intelligence endpoints (`topic_intel.py`)

| Method + path | Scope | Notes |
|---------------|-------|-------|
| `GET /api/topics/{id}/intel` | shared + you | Cache map: OCR / summary / fit already in the vault? **No model call.** Shows storage backend + model. |
| `GET /api/topics/{id}/text` | shared | OCR text (Docling), with a DSIP-JSON fallback. `?force=` re-OCRs. |
| `POST /api/topics/{id}/summary` | shared | LLM summary (requirements + evidence). `?force=` recomputes. Cached under `sbirs/{id}/intel/summary.json`. |
| `GET /api/topics/{id}/agents` | shared | Published GLOBAL agent outputs — `{objectives, program_office}` (each null until published). **No model call, no re-prompt.** |
| `POST /api/topics/{id}/fit` | per-user | Score vs your profile. `?force=` re-scores (reuses the shared summary). |
| `GET /api/topics/{id}/fit` | per-user | The caller's cached fit, or `null`. **No model call.** |
| `GET /api/topics/mine/fits?ids=a,b,c` | per-user | Which of these topics the caller has already scored. No model call. |

Shared artifacts are computed once and reused across the whole org; fit is private per user.
See [`topic-intelligence.md`](topic-intelligence.md).

## MASTER curation endpoints (`curation.py`, admin-gated)

Master is a **document review desk**: PDF/OCR on the left, a **table of model columns** on the
right. Each model namespace is a sandbox (`published` / `draft` / `reviewed`). **Mark OK**
certifies a column without changing TopicDetail; **Publish** mirrors that column to the live
flat key. `kind` ∈ `ocr | tags | summary | objectives | program_office`. The `manual` model is
always included for human curation. Admin = `SCOUT_ADMINS` (all users when `AUTH_DISABLED`).

| Method + path | Notes |
|---------------|-------|
| `GET /api/curation/topics` | All topics + per-kind status for the **active** runtime model (fast list). |
| `GET /api/curation/topics/{id}` | Examine: `live` + `models[]` (`available`, `ok`, `reviewed_sha`, `is_manual`). |
| `GET /api/curation/topics/{id}/{kind}/versions` | Same examine shape. `?model=`. |
| `GET /api/curation/topics/{id}/{kind}/version/{sha}` | One version payload. `?model=`. |
| `POST /api/curation/topics/{id}/{kind}/generate` | Regen into that namespace only. `?feedback=` `?model=` (not `manual`). |
| `PUT /api/curation/topics/{id}/{kind}` | Save human draft. `?note=` `?model=` (use `manual` for hand edits). |
| `POST /api/curation/topics/{id}/{kind}/ok` | Mark OK: promote draft→published **in-namespace** + set `reviewed`. No live mirror. `?model=` `?sha=`. |
| `POST /api/curation/topics/{id}/{kind}/publish` | Promote draft/`?sha=` → published **and** mirror to live. `?model=`. |
| `POST /api/curation/topics/{id}/{kind}/revert` | `?sha=` `?model=` — make that version live. |
| `POST /api/curation/topics/{id}/{kind}/discard` | Drop the draft. `?model=`. |

## Inbox matches (`matches.py`)

| Method + path | Client | Notes |
|---------------|--------|-------|
| `GET /api/matches` | `MatchesApi.list` | Ranked inbox; each row may include `llm_reason`. |
| `POST /api/matches/scan` | `MatchesApi.scan` | Re-rank. Writes `llm_reason` for top hits. |
| `GET /api/matches/scan/status` | `MatchesApi.scanStatus` | Reconnectable progress. |
| `POST /api/matches/{id}/reason` | `MatchesApi.reason` | JSON reason; `?force=` rewrites. Cached on the row. |
| `GET /api/matches/rerank/options` | `MatchesApi.rerankOptions` | ME / coworker / company pickers. |

Use the axios `api` client from `frontend/src/api/client.ts`. Full behavior:
[`matching.md`](matching.md).

## Per-product build-prompts (`org.py`)

Each company defines its own products with a **build prompt** (what SBIR work fits the product)
plus explicit keywords, so Scout is multi-tenant — a new org tunes matching to its own lineup.

| Method + path | Scope | Notes |
|---------------|-------|-------|
| `GET /api/org/company/product-profiles` | company | Structured products `[{id,name,summary,prompt,keywords[]}]`. Migrates legacy `products.md` on first read. |
| `PUT /api/org/company/product-profiles` | company | Save products. Regenerates `products.md`, re-tags company + people so matching reflects the new prompts/keywords. |

Stored at `companies/{id}/products.json`. The keywords are folded directly into the company tag
pack (`catalog._product_keywords`), so they always count in ranking rather than relying on LLM
phrase extraction.

## Auth

- Dev: `AUTH_DISABLED=true` → every request is `dev @ anthracite`; no token needed.
- Prod: send `Authorization: Bearer <jwt>`. The backend verifies the Keycloak token locally
  against the realm JWKS (RS256 + exp + issuer + audience). Stub tokens (`scout.<body>.<sig>`,
  HMAC) are also accepted for scripted/dev use.
- Identity flows through a request-scoped contextvar (`current_identity()` in
  `app/identity.py`); the vault uses it to scope reads/writes and enforce company membership.

## Storage

Persistence is the **vault** (`app/vault.py`): disk at `/data/vault` in dev, S3/SeaweedFS in
prod, same key layout either way. Existence of a key is often the permission gate (e.g.
`companies/{id}/employees/{you}` = employed). Full layout and ACL rules:
[`../architecture/auth-and-storage.md`](../architecture/auth-and-storage.md).

## Run / test

```bash
# tests (inside the backend container)
docker compose exec backend python -m pytest app/tests -q

# restart after a Python change (no auto-reload by design)
docker compose restart backend
```
