# SCOUT docs

Start here. These docs are written to get a new teammate — human or AI — productive fast.

## 30-second mental model

SCOUT ranks open **DoD SBIR/STTR** topics against your resume, then helps you pursue the
good ones.

| Mode | LLM | Vault | Auth | DB |
|------|-----|-------|------|-----|
| **Local** | Ollama | disk (or Seaweed) | stub / Keycloak | SQLite |
| **Hybrid** | **Bedrock** | **S3** | stub | SQLite |
| **Cloud** | **Bedrock** | **S3** | **Cognito** | **RDS** |

DSIP stays a direct public call in every mode. Details: [`../deploy/README.md`](../deploy/README.md).

```
You ─▶ Profile (resume = ME) + Company (mission / products)
        │
        ▼
     Topics (/)  ──ranks──▶ open DSIP topics   (cheap keyword/embedding overlap)
        │
        ▼
   Workspace (one topic)  ──▶ OCR → Summary → Fit vs you → Reader
        │
        ▼
   Council (optional; score gate ≥ COUNCIL_MIN_SCORE unless Master) ──▶ GO / NO-GO
        │
        ▼
   Proposals / Team room ──▶ draft with live LLM feedback
        │
        ▼
   Pipeline + Debriefs ──▶ track outcomes, learn from losses
```

## The docs

| Doc | What's in it |
|-----|--------------|
| [`user-manual.md`](user-manual.md) | **Task-first user manual** — every workflow, with worked examples + screenshots |
| [`pages.md`](pages.md) | Every screen in the UI: route, what it's for, which APIs it calls |
| [`workflows.md`](workflows.md) | End-to-end flows (login/CAGE → profile → Topics → fit → council → proposal → debrief) |
| [`backend-api.md`](backend-api.md) | FastAPI routers and what each group of endpoints does |
| [`matching.md`](matching.md) | Topics ranker, re-rank LLM reasons, filters, axios client rules |
| [`topic-intelligence.md`](topic-intelligence.md) | OCR → summary → fit, Evidence Reader, vault scoping |
| [`../architecture/auth-and-storage.md`](../architecture/auth-and-storage.md) | Org vault layout + auth (ACL gates, Keycloak/SeaweedFS) |
| [`../AGENTS.md`](../AGENTS.md) | Conventions for humans and coding agents |
| [`../deploy/README.md`](../deploy/README.md) | Local / hybrid / cloud compose + K8s + vault mirror |
| [`../deploy/alb-anthracite.md`](../deploy/alb-anthracite.md) | ALB path **anthracite.ai/Scout** |
| [`../scripts/README-vault-mirror.md`](../scripts/README-vault-mirror.md) | Snapshot + Seaweed push/pull for catalog enrichments |
| [`../README.md`](../README.md) | How to run it (Docker, env, agent roster) |

Diagrams (in [`workflows.md`](workflows.md)): [overview](scout-overview.png) ·
[sources](scout-sources.png) · [topic intelligence](scout-topic-intel.png). Each has a
`.dot` source next to it; the old all-in-one is [`scout-workflow.png`](scout-workflow.png).

## Rules of the road (important for agents)

- **Three modes.** Copy `.env.example.local` / `.hybrid` / `.cloud`. `LLM_PROVIDER` and
  `STORAGE_BACKEND` override `SCOUT_MODE` when set. Hybrid = local UI + Bedrock + real S3.
- **GPU compose on this PC:** `docker compose -f docker-compose.yml -f docker-compose.gpu.yml`.
  Ollama is published on **:11436**; do not also bind a second container to host :11434.
- **Frontend image is nginx + prebuilt `dist`.** UI source changes need
  `cd frontend && npm run build`, then `docker build -t scout-frontend:latest frontend`, then
  recreate the frontend container. Vite alone does not update :8080.
- **Backend Python is bind-mounted** but uvicorn has **no reload** — `docker restart scout-backend`
  (or recreate) after code/env changes. Prefer restart over recreating `scout-ollama` (drops the
  loaded weights from VRAM; the volume keeps the files).
- **Don't `docker compose down`** unless you mean to stop the stack.
- **Frontend HTTP goes through `frontend/src/api/client.ts`.** Use axios `api` for JSON;
  `streamPost` only for token streams. Never raw `fetch` / hard-coded backends from pages.
- **Home is Topics (`/`), not Inbox.** `/browse` redirects to `/?view=catalog`. Cheap ranker is
  automatic / re-rank; Council / bid brief / Flint are always explicit. Council is gated by
  `COUNCIL_MIN_SCORE` (default 20) unless the caller has Master / `user_Master` / `super_admin`.
- **Catalog enrichments are expensive.** Mirror `vault/sbirs/` before wiping volumes —
  [`scripts/README-vault-mirror.md`](../scripts/README-vault-mirror.md).
- **`.env` is secret** (gitignored). Tracked templates: `.env.example`,
  `.env.example.local`, `.env.example.hybrid`, `.env.example.cloud`.

## Layout

```
scout/
  frontend/   React + TypeScript + Vite UI        (src/pages, src/components, src/api)
  backend/    FastAPI + SQLModel + the vault       (app/routers, app/vault.py, app/identity.py)
  docs/       ← you are here
  deploy/     compose modes, K8s overlays, ALB notes
  scripts/    vault_mirror + laptop helpers
  architecture/   deeper auth/storage notes + diagrams
```
