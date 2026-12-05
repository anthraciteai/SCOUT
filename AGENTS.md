# SCOUT — agent notes

Read [`docs/README.md`](docs/README.md) first. This file is the short contract for coding
agents working in this repo.

## Product intent

SCOUT ranks open DoD SBIR/STTR topics against a resume/company pack, then helps pursue
the good ones (workspace fit → optional Council → proposals → pipeline → debriefs).

- **Cheap ranker** (`matcher.py` + **Topics** `/`) is automatic / re-rank.
- **Council / bid brief / Flint** are always explicit user actions.
- **Council gate:** score must be ≥ `COUNCIL_MIN_SCORE` (default **20**) unless the user
  has Master / `user_Master` / `super_admin` (`can_master_override` from `GET /api/system/policy`).
- **Match reasons** (`llm_reason`) are written on re-rank for strong hits; opening a card
  fills any missing reason via `POST /api/matches/{id}/reason`.
- **CAGE registration** (`POST /api/auth/register`) creates a company profile in
  `pending_manual_review` until verified.
- **Master** (`/master`, `/api/curation`) curates GLOBAL artifacts (OCR / tags / summary /
  objectives / program_office) — admin / Master roles only.

## Stack facts that bite

| Fact | Consequence |
|------|-------------|
| Frontend image = nginx + `frontend/dist` | After UI edits: `npm run build` in `frontend/`, `docker build -t scout-frontend:latest frontend`, recreate `scout-frontend`. |
| Backend mounts `./backend/app` without reload | `docker restart scout-backend` after Python changes. Recreate if `.env` changed. |
| GPU overlay publishes Ollama on **:11436** | Do not fight host Ollama on :11434. Prefer not recreating `scout-ollama` casually (VRAM unload). |
| `LLM_MAX_INFLIGHT=1` on 12 GB | Queue, don't parallelize generations. Catalog enrich can steal the slot. |
| gpt-oss thinking uses `num_predict` | Short JSON calls can return empty `content`. Prefer `chat_final` / enough `num_predict` for answers. |
| Hybrid/cloud use Bedrock | Do not assume “all LLM is local.” `LLM_PROVIDER=bedrock` or `SCOUT_MODE=cloud` → AWS. |
| Enrichments live in vault | Snapshot / Seaweed mirror before wiping `scout_app_data` — `scripts/vault_mirror.py`. |

## Run modes (compose)

| Mode | Env template | Compose |
|------|--------------|---------|
| Local | `.env.example.local` → `.env` | `docker compose up --build` |
| Hybrid | `.env.example.hybrid` → `.env` | `… + docker-compose.hybrid.yml` (+ optional gpu/edge) |
| Cloud | `.env.example.cloud` → `.env.cloud` | `docker-compose.cloud.yml` or `kubectl apply -k deploy/k8s/overlays/cloud` |

See [`deploy/README.md`](deploy/README.md).

## HTTP clients

- **Frontend:** only `frontend/src/api/client.ts` — axios `api` for JSON, `streamPost` for
  token streams. Pages call `*Api` helpers in `frontend/src/api/index.ts`, never raw `fetch`.
- **Backend:** `httpx` inside `ollama_client` / `dsip`; Bedrock via `bedrock_client`. Do not
  call Ollama/Bedrock from a router with ad-hoc clients.

## Docs to update when behavior changes

| Change | Update |
|--------|--------|
| Topics / re-rank / reasons / filters / council gate | `docs/matching.md`, `docs/pages.md`, `docs/workflows.md` |
| New/changed routes (auth register, policy, curation) | `docs/backend-api.md` |
| Run modes / compose / GPU / vault mirror | `docs/README.md`, `README.md`, `deploy/README.md`, `scripts/README-vault-mirror.md` |
| Agent conventions | this file + `.cursor/rules/` |

## Public URL / edge

- Prod: **https://anthracite.ai/Scout** (ALB + Route 53 + SG: internet→ALB only).
- Local twin: **http://anthracite.local/Scout/** via `docker-compose.edge.yml` (`scout-edge`).
  Frontend/backend publish **no** host ports in edge mode — same idea as private target SGs.
- Runtime prefix: `frontend/src/lib/basePath.ts`. Details: `deploy/alb-anthracite.md`.

## Do not

- Commit unless asked. Do not commit `.env` or `backups/`.
- `docker compose down` unless the user wants the stack stopped.
- Invent a second “why matched” path (no streaming `/why`).
- Force-push or amend shared history.
- Wipe `scout_app_data` / `scout_seaweed_data` without a vault mirror if enrichments matter.
