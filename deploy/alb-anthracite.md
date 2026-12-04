# anthracite.ai/Scout — ALB shape (AWS + local twin)

Public URL (AWS): **https://anthracite.ai/Scout**  
Local twin: **http://anthracite.local/Scout/**

```
                    Route 53 / hosts
                           │
                           ▼
              ┌─────────────────────────┐
              │  ALB  (AWS)             │
              │  edge (local compose)   │  ← only public listener
              │  :443 / :80             │
              └───────────┬─────────────┘
                          │  rule: host + path /Scout*
                          ▼
              ┌─────────────────────────┐
              │  frontend (nginx SPA)   │  ← no public SG / no host ports
              └───────────┬─────────────┘
                          │  /Scout/api → /api
                          ▼
              ┌─────────────────────────┐
              │  backend (FastAPI)      │  ← private only
              └─────────────────────────┘
```

## AWS (what you will open inbound to)

| Piece | Role |
|-------|------|
| **Route 53** | `anthracite.ai` Alias → ALB. Path `/Scout` needs no separate record. |
| **ACM** | Cert on the ALB HTTPS listener for `anthracite.ai`. |
| **ALB** | Shared group `anthracite-ai`. Listener rule: host `anthracite.ai` + path `/Scout*` → Scout frontend target group. |
| **Security groups** | Internet → ALB `:443` (and `:80` redirect) only. ALB SG → frontend pods `:80`. Frontend → backend `:8000`. **Do not** put `0.0.0.0/0` on the backend or frontend node ports. |
| **EKS Ingress** | `deploy/k8s/overlays/cloud` — host `anthracite.ai`, path `/Scout`, group `anthracite-ai`. |

```bash
kubectl apply -k deploy/k8s/overlays/cloud
```

Set `alb.ingress.kubernetes.io/certificate-arn` to your ACM ARN before or after apply.

## Local twin (compose edge)

Same topology without AWS:

| AWS | Local |
|-----|--------|
| Route 53 Alias | `127.0.0.1 anthracite.local` in the OS hosts file (`deploy/edge/hosts.example`) |
| ALB listener | `scout-edge` nginx on host port `${EDGE_PORT:-80}` |
| Listener rule `/Scout*` | `deploy/edge/nginx.conf` |
| Target group | compose service `frontend` (no published ports) |
| Private API | compose service `backend` (no published ports) |
| Inbound “only the LB” | only `edge` has `ports:` |

```bash
# GPU laptop stack + edge (recommended on this PC)
docker compose -f docker-compose.yml -f docker-compose.gpu.yml -f docker-compose.edge.yml up -d

# hosts (once, admin)
#   127.0.0.1  anthracite.local

# open
#   http://anthracite.local/Scout/
# if port 80 is blocked: EDGE_PORT=8080 … → http://anthracite.local:8080/Scout/
```

Direct `localhost:8080` / `localhost:8000` are **off** in edge mode on purpose — that is the local version of locking target security groups.

## Checklist

### Local
- [ ] hosts line for `anthracite.local`
- [ ] edge compose overlay up; frontend/backend have no host ports
- [ ] `http://anthracite.local/Scout/` loads
- [ ] `http://anthracite.local/Scout/api/system/health` returns JSON

### AWS
- [ ] ACM cert ARN on the Ingress / ALB listener
- [ ] `group.name: anthracite-ai` matches the main site Ingress
- [ ] SG: internet → ALB only; ALB → frontend; frontend → backend
- [ ] Route 53 Alias for `anthracite.ai` → that ALB
- [ ] `https://anthracite.ai/Scout/` and `/Scout/api/system/health`
