# SCOUT docs

Start here. These docs are written to get a new teammate — human or AI — productive fast.

## 30-second mental model

SCOUT ranks open **DoD SBIR/STTR** topics against your resume, then helps you pursue the
good ones. **Local mode** uses a React UI, FastAPI, **Ollama** (compose GPU or host), disk
vault, and the public **DSIP** API. **Cloud mode** swaps in Bedrock, S3, Cognito, and RDS —
see [`../deploy/README.md`](../deploy/README.md).

```
You ─▶ Profile (resume = ME)
        │
        ▼
     Inbox  ──ranks──▶ open DSIP topics        (cheap keyword/embedding overlap)
        │
        ▼
   Workspace (one topic)  ──▶ OCR → Summary → Fit vs you → Reader
        │
        ▼
   Council (optional deep multi-agent pass) ──▶ GO / NO-GO + 0–100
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
| [`pages.md`](pages.md) | Every screen in the UI: route, what it's for, which APIs it calls |
| [`workflows.md`](workflows.md) | The end-to-end flows (login → resume → inbox → fit → council → proposal → debrief) + the diagram |
| [`backend-api.md`](backend-api.md) | The FastAPI routers and what each group of endpoints does |
| [`matching.md`](matching.md) | Inbox ranker, re-rank LLM reasons, filters, axios client rules |
| [`topic-intelligence.md`](topic-intelligence.md) | The OCR → summary → fit pipeline, the Evidence Reader, and how results are stored/scoped |
| [`../architecture/auth-and-storage.md`](../architecture/auth-and-storage.md) | The org vault layout + auth (ACL gates, Keycloak/SeaweedFS) |
| [`../AGENTS.md`](../AGENTS.md) | Conventions for humans and coding agents working in this repo |
| [`../deploy/alb-anthracite.md`](../deploy/alb-anthracite.md) | ALB path **anthracite.ai/Scout** (shared load balancer) |
| [`../README.md`](../README.md) | How to run it (Docker, dev, config, the agent roster) |

Diagrams (in [`workflows.md`](workflows.md)): [overview](scout-overview.png) ·
[sources](scout-sources.png) · [topic intelligence](scout-topic-intel.png). Each has a
`.dot` source next to it; the old all-in-one is [`scout-workflow.png`](scout-workflow.png).

## Rules of the road (important for agents)

- **Local vs cloud.** `SCOUT_MODE=local` → Ollama + disk (or Seaweed). `SCOUT_MODE=cloud` →
  Bedrock + S3 + Cognito JWKS. DSIP stays a direct public call either way.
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
- **The cheap ranker is automatic; the Council is not.** Re-rank may spend a few LLM calls on
  match reasons; deep Council / bid brief are always explicit buttons.
- **`.env` is secret** (gitignored). Tracked templates: `.env.example`,
  `.env.example.local`, `.env.example.hybrid`, `.env.example.cloud`.

## Layout

```
scout/
  frontend/   React + TypeScript + Vite UI        (src/pages, src/components, src/api)
  backend/    FastAPI + SQLModel + the vault       (app/routers, app/vault.py, app/identity.py)
  docs/       ← you are here
  architecture/   deeper auth/storage notes + diagrams
```
