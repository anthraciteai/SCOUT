# Topics matching

How SCOUT ranks open SBIR/STTR topics and explains the score. This is the **cheap
ranker** on the Topics home (`/`) — not the Council. (Older docs called this “Inbox”.)

## What it is supposed to do

1. Build a profile from **ME** (and optionally company products).
2. Refresh the open/pre-release DSIP catalog.
   - **Fresh pull** (`POST /api/catalog/refresh?skip_existing=true`) only
     inserts brand-new topic ids — never overwrites tags/raw for topics already
     in the catalog.
3. Score every open topic (keywords + tags + optional embedding).
   - Blend is `0.4*keyword + 0.15*tag + 0.45*stretched-cosine` **only when per-topic
     embeddings exist**. If the embed model (`OLLAMA_EMBED_MODEL`, default
     `nomic-embed-text`) is missing from Ollama, catalog enrich logs `embed_model: ""`,
     topic embeddings are skipped, the 0.45 semantic term drops, and scores fall back to
     `0.6*kw + 0.4*tag` — capping the ceiling (~29) and leaving nothing ≥35 "Strong".
     **To raise overlap, `ollama pull nomic-embed-text`, re-run enrich, then re-rank.**
4. On **Re-rank from resume**, write an LLM **`llm_reason`** for the topics that
   actually look like matches (score ≥ 8, up to 8 topics).
5. Show those reasons when you open a card. Opening a card that has no reason yet
   calls the same endpoint once and stores it.

Keyword tags (`Title mentions "…"`, `Tag "…"`) stay on every card. The sentence is
the human-readable why.

## Endpoints

| Method + path | Client | Notes |
|---------------|--------|-------|
| `GET /api/matches` | `MatchesApi.list` (axios) | Topics payload + `llm_reason` per row when present. |
| `POST /api/matches/scan` | `MatchesApi.scan` | Re-rank. Progress via `GET /api/matches/scan/status`. |
| `POST /api/matches/{id}/reason` | `MatchesApi.reason` | JSON `{ topic_id, llm_reason }`. `?force=true` rewrites. |

There is **no** streaming `/why` path. Do not add a raw `fetch` to invent one —
use `MatchesApi.reason` through `frontend/src/api/client.ts`.

## UI

- Topics page (`/`) is **one unified table**, sorted/paged **cache-first**:
  - `MatchesApi.list` already scores **every** open-window topic globally (embedded `topic`
    objects carry cycle/dates/status). Default view sorts, filters and paginates that cache
    **client-side**, so **Best match / Newest / Closing soon** are correct across all pages
    (`sortMatches` + `applySbirFilter` in `frontend/src/lib/sbirFilter.ts`). Page 1 shows the
    true global top, not the top of a server page.
  - Only `status = closed` falls back to a live `TopicsApi.search` (out-of-cache topics).
- Toolbar: Sort segmented (Best match/Newest/Closing soon) + Score chips (Any/10+/Strong 20+)
  on one row; keyword/status/solicitation/release + **More** (program, open/due dates) below.
- Min score + open/due dates are applied client-side (`clientPostPasses`).
- **Solicitation / Release dropdowns come from DSIP**, not the cache:
  - `GET /api/topics/solicitations` → BAA list (active + upcoming) via `solicitations/baa-search`.
  - `GET /api/topics/releases?cycle=<cycleName>` → distinct release numbers across *all*
    statuses, so pre-release / not-yet-open releases (e.g. release 3) still show.
- **Fresh pull** is in the AppHeader (`POST /api/catalog/refresh?skip_existing=true`).
- Click a ranked card (or **Why this matched**) to open `WhyMatched`.
- Breakdown / scatter / deep-score top 5 run off the cached ranking (collapsible overview).

## Council vs ranker

- Ranker scores are **not** the Council 0–100. Deep-score / council buttons on Topics
  call analysis only when score ≥ `COUNCIL_MIN_SCORE` (default 20) or the user has
  Master override (`GET /api/system/policy`).
- Catalog enrich (LLM tags under `sbirs/{id}/llm/…`) is a separate background spend —
  mirror the vault before wiping volumes.

## LLM notes (local gpt-oss / Bedrock)

- Local reasons use `ollama_client.chat_final` (stream collect). Non-streaming gpt-oss
  replies can return empty `content` even when the model answered.
- Keep `think=False` and a high enough `num_predict` so the answer survives after
  hidden reasoning. Bedrock gpt-oss needs ample `maxTokens` for the same reason.
- Only one GPU generation at a time on a 12 GB card (`LLM_MAX_INFLIGHT=1`).

## Code map

| Piece | Where |
|-------|--------|
| Score + reason pass | `backend/app/matcher.py` |
| Persist `llm_reason` | `opportunity_match.llm_reason` |
| HTTP | `backend/app/routers/matches.py` |
| Axios wrappers | `frontend/src/api/index.ts` → `MatchesApi` |
| Panel | `frontend/src/components/WhyMatched.tsx` |
| Topics UI + filters | `frontend/src/pages/Topics.tsx`, `lib/sbirFilter.ts` |
