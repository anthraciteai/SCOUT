# Deploy SCOUT

Three run modes. Same app images; env + compose/k8s overlay choose the stack.

| Mode | Compose | Env example | LLM | Vault | Auth | DB |
|------|---------|-------------|-----|-------|------|-----|
| **Local** | `docker-compose.yml` (+ optional `gpu` / `prod` / `edge`) | `.env.example.local` | Ollama | disk (or Seaweed via `prod`) | stub / Keycloak | SQLite |
| **Hybrid** | `… + docker-compose.hybrid.yml` | `.env.example.hybrid` | **Bedrock** | **S3** | stub | SQLite |
| **Cloud** | `docker-compose.cloud.yml` **or** `deploy/k8s/overlays/cloud` | `.env.example.cloud` | **Bedrock** | **S3** | **Cognito** | **RDS** |

```bash
# Local
cp .env.example.local .env
docker compose up --build

# Hybrid (Bedrock + S3; UI still on the laptop)
cp .env.example.hybrid .env   # fill AWS_ACCESS_KEY_ID / SECRET
docker compose -f docker-compose.yml -f docker-compose.hybrid.yml up -d

# Cloud via Compose (ECR images + real AWS deps)
cp .env.example.cloud .env.cloud   # fill ECR tags, RDS, Cognito, keys or IRSA
aws ecr get-login-password --region us-east-1 \
  | docker login --username AWS --password-stdin "$ECR_REGISTRY"
docker compose --env-file .env.cloud -f docker-compose.cloud.yml up -d

# Cloud via Kubernetes (preferred for prod)
cd frontend && npm ci && npm run build && cd ..
docker build -t scout-frontend:latest frontend
docker build -t scout-backend:latest backend
# tag + push to ECR, then:
kubectl apply -k deploy/k8s/overlays/cloud
```

Replace `ACCOUNT` and the Cognito pool id in the cloud overlay before applying.
`secret.example.yaml` is a placeholder for the RDS URL — do not commit a real password.

Public hostname is **anthracite.ai** with path prefix **`/Scout`**. Set the ACM
certificate ARN on the Ingress. Local twin uses the same path on
**anthracite.local** behind `docker-compose.edge.yml` (only the edge listener is
public). See [`alb-anthracite.md`](alb-anthracite.md).

## AWS access (keys vs IRSA)

| Where | How |
|-------|-----|
| Hybrid compose on a laptop | Set `AWS_ACCESS_KEY_ID` + `AWS_SECRET_ACCESS_KEY` in `.env` (IAM user with Bedrock + S3). Optional `AWS_SESSION_TOKEN` for STS. |
| Host-run backend + SSO | `aws sso login --profile scout` and `AWS_PROFILE=scout` (mount `~/.aws` if Docker). |
| EKS / cloud prod | **Leave keys empty.** Annotate the service account with IRSA; project `DATABASE_URL` / `AUTH_SECRET` from Secrets Manager. |

IAM sketch (Bedrock invoke + vault bucket) lives in `.env.example.cloud`.

## Env cheat sheet

| Variable | Local | Hybrid | Cloud |
|---|---|---|---|
| `SCOUT_MODE` | `local` | `local` | `cloud` |
| `LLM_PROVIDER` | `ollama` | `bedrock` | `bedrock` |
| `STORAGE_BACKEND` | `disk` | `s3` | `s3` |
| `STORAGE_ENDPOINT` | empty or Seaweed | **empty** (real S3) | **empty** |
| `STORAGE_BUCKET` | unused / `scout` | your vault bucket | prod vault bucket |
| `AWS_ACCESS_KEY_ID` | empty | required for Docker | empty if IRSA |
| `DATABASE_URL` | SQLite | SQLite | RDS Postgres |
| `AUTH_DISABLED` | `true` | `true` | `false` |
| `AUTH_ISSUER` / `AUTH_JWKS_URL` | empty | empty | Cognito |
| `BEDROCK_MODEL_ID` | unused | Nova / gpt-oss | Nova / gpt-oss |

`LLM_PROVIDER` and `STORAGE_BACKEND` override the mode when set. An empty provider follows the mode: local is Ollama, cloud is Bedrock. An empty storage backend is disk locally, S3 in the cloud, and S3 whenever `STORAGE_ENDPOINT` is set (Seaweed).

Cloud pods need an IRSA role that can `s3:GetObject/PutObject/ListBucket` on the vault bucket and `bedrock:InvokeModel` plus `bedrock:InvokeModelWithResponseStream` on the chat and embed model ids. Do not put AWS keys in the image.

## What AWS should run, and what stays ours

| SCOUT piece | Laptop / local cluster | AWS | Why |
|---|---|---|---|
| Web pages | nginx container serving `dist/` | Same nginx container behind an ALB. S3 + CloudFront can host the files, but the container already proxies `/api` and is what we ship. | Static files, no managed app runtime required |
| API | FastAPI container | Same container on EKS (or ECS). Not Lambda: scans and council streams run for minutes. | Long-lived process |
| Chat + embeddings | Ollama, GPU when you have one | **Amazon Bedrock** (Nova for chat, Titan for embeddings) | This is the cloud LLM. Do not run a GPU node pool for Ollama in prod. |
| Vault files | Disk, or **SeaweedFS** when `STORAGE_ENDPOINT` is set | **Amazon S3**. Same boto3 client; empty endpoint means real S3. | Seaweed is the local S3. It is not a prod datastore. |
| SQL | SQLite on a volume, one replica | **RDS Postgres** (or Aurora). `DATABASE_URL` is already the switch. | SQLite cannot back two API replicas. |
| Login | Stub identity, or Keycloak | **Amazon Cognito**. Set `AUTH_ISSUER` and `AUTH_JWKS_URL`. The API still checks the JWT locally. | Do not run Keycloak next to Cognito. |
| Secrets | `.env` | Secrets Manager or SSM, projected into the `scout-cloud` Secret. The example Secret is only a stand-in. | |
| Ingress | Compose ports | **ALB** via the AWS Load Balancer Controller, certificate from **ACM**. Public path **https://anthracite.ai/Scout** (shared ALB group `anthracite-ai`). | See [`alb-anthracite.md`](alb-anthracite.md). |
| OCR | Docling inside the API image, off by default so the image stays small | Keep the python-docx / pypdf fallback, or turn Docling on in the image. **Textract** could replace OCR later; it is a different parser and is not wired up. | Not worth a second service for resume text. |
| Topic catalog | Live calls to the public DSIP API | Same egress from the cluster. Nothing on AWS replaces DSIP. | |

Seaweed, Keycloak, and Ollama are in the local overlay only. The cloud overlay does not schedule them.

## Vault / enrichment backup

Catalog LLM tags (`vault/sbirs/…`, often 250+ LLM requests) live in `scout_app_data`.
Snapshot them before wiping volumes:

- Tarball: `scripts/vault_mirror.py snapshot` → `backups/scout-vault-*.tar.gz` (gitignored)
- Seaweed mirror: start `seaweedfs`, then `push` / `pull` — see [`scripts/README-vault-mirror.md`](../scripts/README-vault-mirror.md)

Seaweed volume `scout_seaweed_data` is the durable local S3 copy of that vault. On Docker
Desktop, push/pull via a helper on `scout_default` (backend host-net cannot always reach
`localhost:8333`) — the README above has the exact `docker run` command.
