# Vault mirror (keep the 250+ enrichments)

Catalog LLM tags live under `vault/sbirs/{id}/` (`tags.json`, `llm/*/tags/manifest.json`, intel, …).
A compose wipe of `scout_app_data` forces a full re-enrich. Mirror them first.

## Cold tarball (always)

```bash
docker cp scripts/vault_mirror.py scout-backend:/tmp/vault_mirror.py
docker exec scout-backend python /tmp/vault_mirror.py snapshot \
  --vault /data/vault --db /data/scout.db --out /tmp/backups
docker cp scout-backend:/tmp/backups/. backups/
```

Restore into an empty volume:

```bash
docker cp backups/scout-vault-YYYYMMDD….tar.gz scout-backend:/tmp/restore.tgz
docker exec scout-backend python /tmp/vault_mirror.py restore \
  --vault /data/vault --db /data/scout.db /tmp/restore.tgz
docker restart scout-backend
```

`backups/` is gitignored.

## SeaweedFS copy (local S3 twin)

On Docker Desktop (Windows/Mac), `scout-backend` uses host networking for Ollama and
**cannot** reliably reach published `localhost:8333`. Push/pull via a helper on the
compose network instead:

```bash
# Seaweed only (does not recreate backend)
docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d seaweedfs

# Push disk vault → s3://scout (2585+ enrichments, etc.)
docker run --rm --network scout_default \
  -v scout_app_data:/data \
  -v "${PWD}/scripts:/scripts:ro" \
  -e AWS_ACCESS_KEY_ID=scout \
  -e AWS_SECRET_ACCESS_KEY=scout-secret-key \
  python:3.12-slim \
  bash -c "pip install -q boto3 && python /scripts/vault_mirror.py push \
    --vault /data/vault --endpoint http://seaweedfs:8333 --bucket scout"
```

Credentials match `seaweedfs/s3config.json` + `docker-compose.prod.yml`: `scout` / `scout-secret-key`.

Pull Seaweed → disk (e.g. after a wiped `scout_app_data` volume):

```bash
docker run --rm --network scout_default \
  -v scout_app_data:/data \
  -v "${PWD}/scripts:/scripts:ro" \
  -e AWS_ACCESS_KEY_ID=scout \
  -e AWS_SECRET_ACCESS_KEY=scout-secret-key \
  python:3.12-slim \
  bash -c "pip install -q boto3 && python /scripts/vault_mirror.py pull \
    --vault /data/vault --endpoint http://seaweedfs:8333 --bucket scout"
docker restart scout-backend
```

Seaweed data itself lives in volume `scout_seaweed_data` — keep that volume and you
keep the enrichments even if `scout_app_data` is deleted (then `pull` to reload disk).

To **run** the API against Seaweed instead of disk, apply the prod overlay
(`STORAGE_ENDPOINT=http://127.0.0.1:8333` on Linux host-net; on Desktop prefer a
bridge backend or `http://seaweedfs:8333` on the compose network).
