# SCOUT

Anthracite AI's capture matcher: **drop your resume, qualified work comes to you.**

SCOUT ranks open **DoD SBIR/STTR** topics against your profile, then lets you optionally run a
**multi-agent LLM council** (Canari, Vein, Anthracite, Collier, Hewer, Flint, Davy) on the ones worth
a closer look.

- **Frontend:** React + TypeScript + Vite + Axios (served by nginx)
- **Backend:** FastAPI + httpx + SQLModel (SQLite locally; RDS in cloud)
- **LLM:** **Ollama** locally (default `qwen3.5:9b`) or **Amazon Bedrock** in hybrid/cloud
- **OCR / doc parsing:** Docling (with python-docx / pypdf fallbacks)
- **Data source:** DSIP public API (`dodsbirsttr.mil`), proxied by the backend
- **Vault:** disk, SeaweedFS, or real S3 (same key layout)

The matcher does **not** run the council. Ranking is keyword/embedding overlap against DSIP.
Deep-score is an explicit button and is gated by match score (default ≥ 20) unless you have a
Master override role.

> **New here (human or AI)? Start with [`docs/`](docs/README.md)** — pages, workflows, API,
> Topics matching ([`docs/matching.md`](docs/matching.md)), topic intelligence — and
> [`AGENTS.md`](AGENTS.md) for coding-agent conventions.

---

## Quick start

Three stacks — pick one env example (see [`deploy/README.md`](deploy/README.md)):

| Mode | Env | Compose |
|------|-----|---------|
| **Local** | `.env.example.local` → `.env` | `docker compose up --build` |
| **Hybrid** | `.env.example.hybrid` → `.env` | `… + docker-compose.hybrid.yml` (Bedrock + S3) |
| **Cloud** | `.env.example.cloud` → `.env.cloud` | `docker-compose.cloud.yml` or `kubectl apply -k deploy/k8s/overlays/cloud` |

```bash
cp .env.example.local .env    # or .hybrid / use .cloud for ECR
docker compose up --build     # minimal local: UI + API + disk vault, host Ollama
```

Then open **http://localhost:8080**. Leave it running — you should not need to
re-run compose to use the app.

Ken, Jake, and Matt are seeded in the **anthracite** org. The UI starts as Dev;
switch people at **Company → switch** or `/login`. Register a new company with a
**5-character CAGE** on `/login` (status starts as `pending_manual_review`).
Council and Flint results are cached under `sbir/{topic}/{company}/users/{you}/`
so a second look does not re-run the LLM.

### Production-shaped local (Keycloak + SeaweedFS)

Not needed to prove the product locally:

```bash
# one file, whole stack (frontend + backend + Keycloak + SeaweedFS)
docker compose -f docker-compose.all.yml up -d --build

# or the same thing as a base + overlay merge
docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d --build
```

Auth is ON here: sign in via Keycloak (ken/jake/matt, password = username), and
**logout returns you to Keycloak** (RP-initiated end-session). The backend verifies
the Keycloak JWT locally against the realm JWKS.

- File ACL: `companies/anthracite/employees/{ken|jake|matt|dev}` (existence = employed)
- Company tags: `companies/anthracite/tags.json` (not under an SBIR)
- Resume tags: `users/{ken|jake|matt}/resume/tags.json` (+ `v/{sha}/` versions)
- Topic tags: `sbirs/{id}/tags.json` (one extract per solicitation id)
- Federated SBIRs: `groups/anthracite/capture/sbir.txt` + each user's `sbir.txt`
- Group writing: `sbir/{id}/anthracite/shared/proposal.md`
- Private work: `sbir/{id}/anthracite/users/{ken|jake|matt}/`
- Keycloak: http://localhost:8081 (admin/admin) · passwords = usernames

**Keep enrichments:** catalog LLM tags live in `vault/sbirs/`. Snapshot or mirror to Seaweed
before wiping volumes — [`scripts/README-vault-mirror.md`](scripts/README-vault-mirror.md).

Details: [`architecture/auth-and-storage.md`](architecture/auth-and-storage.md).
Workflow diagram: [`architecture/scout-data-workflow.png`](architecture/scout-data-workflow.png).
Working-log (chat) diagram: [`architecture/agent-chat-log.png`](architecture/agent-chat-log.png).
Group-desk overlap sequence: [`architecture/collab-overlap.png`](architecture/collab-overlap.png).
Cross-suite architecture for agents lives in
[`anthracite-docs`](https://github.com/anthraciteai/anthracite-docs)
(`overview/scout-overview.md`, `architecture/scout.md`, `AGENTS.md`).

- Frontend: http://localhost:8080
- Backend API + docs: http://localhost:8000/docs
- Ollama: host process on http://127.0.0.1:11434, **or** compose GPU on **:11436**

### Keep it running

Containers use `restart: unless-stopped`. On Linux laptops, Docker starts on boot and a user
systemd unit can run `docker compose up -d` at login (`scripts/scout.service`). On Windows,
start Docker Desktop and re-run compose (or leave containers set to restart).

Do **not** `docker compose down` unless you intend to stop it. `Ctrl+C` in a
foreground `docker compose up` will also stop the stack; use `-d` instead.

### Hunt without looking (Linux helpers)

Optional: SCOUT seeds an **Anthracite capabilities** pack if no resume is on file, then ranks
open DSIP topics on a timer (`scripts/scout-scan.timer`). The council is never auto-run —
only the cheap ranker.

### Pull the model (one time, local mode)

Default local chat model is `OLLAMA_MODEL=qwen3.5:9b`. Pull what you need:

```bash
ollama pull qwen3.5:9b
# optional embed model for stronger ranking:
ollama pull nomic-embed-text
```

Then set `OLLAMA_MODEL=…` in `.env` and recreate `scout-backend`.
Do **not** start a second Ollama on :11434 if the host already owns that port.

> **GPU:** keep `OLLAMA_NUM_CTX=4096` on a 12 GB card. Heavier options (`gpt-oss:20b`) need
> that cap so the 128k window does not blow VRAM. Cloud/hybrid ignore Ollama and use
> `BEDROCK_MODEL_ID`.

---

## How it works

1. **Profile** — upload **ME** (your resume: tools you have used) separately from the
   company / product pack. Flint only sparks from ME.
2. **Topics** (`/`) — SCOUT ranks open/pre-release DSIP topics by overlap and shows them in
   one table (filters + re-rank + optional deep-score). Formerly “Inbox” + “Browse”.
3. **Deep-score (optional)** — run the council on selected topics. Blocked when match score
   &lt; `COUNCIL_MIN_SCORE` unless Master / `user_Master` / `super_admin`.
4. **Pipeline** — move topics through the bid stages and record outcomes.
5. **Proposals** — draft with **live LLM feedback**; talk to **Flint / Hewer / …** in a
   working log. **Full review** also uses the topic + debriefs.
6. **Debriefs** — upload government feedback for lost bids; OCR + LLM turn it into reusable lessons.
7. **Master** (`/master`) — admins curate GLOBAL OCR/tags/summary/agent artifacts.

### The agents (council only)

| Agent | Role | What it does |
|-------|------|--------------|
| **Canari** | Canari the product | Does this SBIR map to Canari’s goals and objectives? |
| **Vein** | Vein as a product | Does Vein map to the topic objectives, with work we can actually show? |
| **Anthracite** | Business Developer | Customer need, competition, transition path, win probability |
| **Collier** | Teaming & Staffing | Roles and partners to cover gaps |
| **Hewer** | Lift & Adaptation | 0–10 effort to adapt what you already have |
| **Flint** | Creative toolwright | Unexpected approaches using only tools on the **ME** resume; then a working log if you push back (license, missing kit) |
| **Davy** | Davy — voice-activated C2 | Do Davy’s own voice-C2 capabilities meet this SBIR’s objectives? |
| **Council** | Chair | Synthesizes a 0–100 fit score + GO / NO-GO recommendation |

---

## Configuration (`.env`)

Prefer copying a mode file (`.env.example.local` / `.hybrid` / `.cloud`). Common vars:

| Var | Default | Notes |
|-----|---------|-------|
| `SCOUT_MODE` | `local` | `local` = Ollama + disk/Seaweed. `cloud` = Bedrock + S3 |
| `LLM_PROVIDER` | (from mode) | `ollama` or `bedrock`. Overrides `SCOUT_MODE` |
| `STORAGE_BACKEND` | (from mode) | `disk` or `s3`. A `STORAGE_ENDPOINT` forces Seaweed-style S3 |
| `AWS_ACCESS_KEY_ID` / `AWS_SECRET_ACCESS_KEY` | empty | Hybrid compose / cloud dry-run. Leave empty on EKS (IRSA) |
| `BEDROCK_MODEL_ID` | `amazon.nova-lite-v1:0` | Used when the provider is Bedrock |
| `BEDROCK_EMBED_MODEL_ID` | `amazon.titan-embed-text-v2:0` | Titan embeddings in Bedrock mode |
| `DATABASE_URL` | sqlite in the container | `postgresql+psycopg://…` for RDS |
| `AUTH_ISSUER` / `AUTH_JWKS_URL` | empty | Set both for Cognito. Empty keeps Keycloak / stub |
| `SCOUT_OWNER_IDS` | `keny,ken` | Bootstrap `super_admin` |
| `SCOUT_ADMINS` | empty | MASTER curation allow-list (everyone when `AUTH_DISABLED`) |
| `COUNCIL_MIN_SCORE` | `20` | Match-score gate before council runs |
| `COUNCIL_GATE_ENABLED` | `true` | Set `false` to disable the gate |
| `COUNCIL_DAILY_USER_CAP` / `_COMPANY_CAP` | `0` | `0` = unlimited; cloud examples set caps |
| `OLLAMA_BASE_URL` | `http://127.0.0.1:11434` | Host snap, or `http://127.0.0.1:11436` with GPU compose |
| `OLLAMA_MODEL` | `qwen3.5:9b` | Local mode only |
| `OLLAMA_NUM_CTX` | `4096` | Context cap for 12 GB cards |
| `LLM_MAX_INFLIGHT` | `0` (auto) | Auto is 1 for Ollama, 8 for Bedrock |
| `LLM_MAX_QUEUE` | `32` | Waiting prompts before HTTP 503 |
| `OLLAMA_FALLBACK_MODEL` | `llama3.1:8b` | Used if the primary model is missing |
| `DSIP_BASE_URL` | `https://www.dodsbirsttr.mil/topics/api/public` | Upstream API |
| `DSIP_USER_AGENT` | (browser UA) | Required — DSIP returns 403 without it |
| `USE_DOCLING` | `true` | Set `false` to skip heavy Docling |
| `BACKEND_PORT` / `FRONTEND_PORT` | `8000` / `8080` | |

Kubernetes and the AWS split are in [`deploy/README.md`](deploy/README.md). The web image is
nginx plus a prebuilt `frontend/dist` — run `npm run build` in `frontend/` before `docker build`.

---

## Local dev (without Docker)

Backend:
```bash
cd backend
python -m venv .venv && . .venv/Scripts/activate   # Windows PowerShell: .venv\Scripts\Activate.ps1
pip install -r requirements.txt
OLLAMA_BASE_URL=http://localhost:11434 uvicorn app.main:app --reload
```

Frontend:
```bash
cd frontend
npm install
npm run dev        # proxies /api -> http://localhost:8000
```

---

## Notes

- **Local mode** keeps LLM + vault on the machine. **Hybrid/cloud** send prompts to Bedrock and
  vault objects to S3 (or Seaweed when `STORAGE_ENDPOINT` is set).
- The DSIP proxy only reads public topic data.
- Data (SQLite + vault) lives in the `scout_app_data` Docker volume; Ollama weights in
  `scout_ollama_models`; Seaweed mirror in `scout_seaweed_data`.
