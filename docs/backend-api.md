# Backend API

FastAPI app in `backend/app/`. Routers live in `app/routers/` and are registered in
`app/main.py`. Interactive docs when running: **http://localhost:8000/docs**.

All business routes are under `/api`. When `AUTH_DISABLED=false`, requests are Bearer-gated
(see [auth](#auth)).

## Routers

| Router | Prefix | What it does |
|--------|--------|--------------|
| `system` | `/api/system` | Health, Ollama status/pull, agent roster, **`GET /policy`** (council gate + roles). |
| `auth` | `/api/auth` | `status`, `login`, **`register`** (CAGE), `refresh`, `me`. Stub / Keycloak / Cognito JWTs. |
| `org` | `/api/org` | Company mission/products (incl. structured per-product build-prompts); CAGE profile fields; per-bid SBIR workspace; shared `proposal.md`; group collab. |
| `topics` | `/api/topics` | DSIP proxy: `search` (`cycle`/`release`), `solicitations`, `releases`, `{id}` detail, questions, downloads, references. |
| `topic_intel` | `/api/topics` | OCR → summary → fit for one topic (see below). Shares `/api/topics` prefix. |
| `matches` | `/api/matches` | Resume → DSIP ranking (**Topics** home). Scan, list, per-topic `llm_reason`, rerank options. |
| `catalog` | `/api/catalog` | Local topic catalog. `POST /refresh?skip_existing=true` = Fresh pull (insert-only). Enrich/signal helpers. |
| `analysis` | `/api/analysis` | The Council (multi-agent) + bid brief + per-agent working-log chat. Enforces council score gate + optional daily caps. |
| `curation` | `/api/curation` | **MASTER** (admin): review/edit/version/publish GLOBAL artifacts — OCR, tags, summary, objectives, program office. |
| `team` | `/api/team` | Company roster. |
| `tracker` | `/api/tracker` | Pipeline stages + outcomes (the bid tracker). |
| `proposals` | `/api/proposals` | Proposal drafts + persona reviews. |
| `debriefs` | `/api/debriefs` | Debrief upload → OCR → lessons. |
| `resume` | `/api/resume` | Resume upload/parse; mark **ME**; content-addressed versions; Update-ME chat; PDF export. |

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

## Topics matches (`matches.py`)

| Method + path | Client | Notes |
|---------------|--------|-------|
| `GET /api/matches` | `MatchesApi.list` | Ranked Topics payload; each row may include `llm_reason`. |
| `POST /api/matches/scan` | `MatchesApi.scan` | Re-rank. Writes `llm_reason` for top hits. |
| `GET /api/matches/scan/status` | `MatchesApi.scanStatus` | Reconnectable progress. |
| `POST /api/matches/{id}/reason` | `MatchesApi.reason` | JSON reason; `?force=` rewrites. Cached on the row. |
| `GET /api/matches/rerank/options` | `MatchesApi.rerankOptions` | ME / coworker / company pickers. |

Use the axios `api` client from `frontend/src/api/client.ts`. Full behavior:
[`matching.md`](matching.md).

## ME resume versions + update (`resume.py`)

Markdown `users/{uid}/me.md` remains source of truth. Writes go through `publish_me`
(normalize → SHA-16 → `resume/v/{sha}/` + `current.json`). Matcher/Flint still read live `me.md`.

| Method + path | Client | Notes |
|---------------|--------|-------|
| `GET /api/resume/me` | `ResumeApi.me` | Live ME + `content_sha` + recent versions. |
| `GET /api/resume/me/versions` | `ResumeApi.versions` | Version list + current pointer. |
| `POST /api/resume/me/versions/{sha}/restore` | `ResumeApi.restoreVersion` | Republish snapshot as current. |
| `GET /api/resume/me/pdf?sha=` | `ResumeApi.downloadPdf` | Deterministic reportlab PDF (skills table). No LLM. |
| `POST /api/resume/me/update/start` | `ResumeApi.updateStart` | `{note}` → `need_info` or `confirm`. No LLM. |
| `POST /api/resume/me/update/answer` | `ResumeApi.updateAnswer` | Always → `confirm` (never more questions). |
| `POST /api/resume/me/update/confirm` | `ResumeApi.updateConfirm` | Requires `affirmation: true`; **one** draft LLM call. |
| `POST /api/resume/me/update/accept` | `ResumeApi.updateAccept` | `publish_me` + retag. |
| `POST /api/resume/me/update/reject` | `ResumeApi.updateReject` | Discard draft. |
| `POST /api/resume/text` / `upload` (kind=me) | `fromText` / `upload` | Via `publish_me`; response may include `deduped`. |

## System policy (`system.py`)

| Method + path | Notes |
|---------------|-------|
| `GET /api/system/health` | `mode`, `llm`, `storage`, LLM queue stats. |
| `GET /api/system/policy` | `council_min_score`, `council_gate_enabled`, daily caps, `can_master_override`, `roles`. |
| `GET /api/system/ollama` / `POST /api/system/ollama/pull` | Local provider only (400 on Bedrock). |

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
- **Register:** `POST /api/auth/register` with username, password, company, **CAGE** (5
  alphanumeric). Writes `companies/{id}/profile.json` as `pending_manual_review`. Stub mode
  auto-hires; Keycloak mode returns “await manual review”.
- Prod / cloud: send `Authorization: Bearer <jwt>`. Backend verifies Keycloak or Cognito JWKS
  locally (RS256 + exp + issuer + audience). Stub tokens (`scout.<body>.<sig>`, HMAC) remain
  for scripted/dev use.
- Roles: `capture`, Master/`user_Master`, `super_admin` (owners from `SCOUT_OWNER_IDS`).
  `can_master_override` unlocks council below the score gate.
- Identity flows through a request-scoped contextvar (`current_identity()` in
  `app/identity.py`); the vault uses it to scope reads/writes and enforce company membership.

## Storage

Persistence is the **vault** (`app/vault.py`): disk at `/data/vault` locally, Seaweed when
`STORAGE_ENDPOINT` is set, real S3 in hybrid/cloud — same key layout. Existence of a key is
often the permission gate (e.g. `companies/{id}/employees/{you}` = employed). Snapshot /
Seaweed mirror: [`../scripts/README-vault-mirror.md`](../scripts/README-vault-mirror.md).
Full layout: [`../architecture/auth-and-storage.md`](../architecture/auth-and-storage.md).

## Run / test

```bash
# tests (inside the backend container)
docker compose exec backend python -m pytest app/tests -q

# restart after a Python change (no auto-reload by design)
docker compose restart backend
```
