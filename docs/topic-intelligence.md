# Topic intelligence

How SCOUT turns a raw solicitation into a readable summary and a personal fit, how the Evidence
Reader works, and how all of it is stored and scoped.

Code: `backend/app/routers/topic_intel.py`, `frontend/src/pages/Workspace.tsx`,
`frontend/src/components/EvidenceReader.tsx`, `frontend/src/lib/evidence.ts`.

This is separate from the cheap Inbox ranker (`matcher.py`). The ranker is keyword/embedding
overlap over DSIP *summary* JSON. Topic intelligence pulls the **full solicitation PDF** and
runs OCR + the LLM.

---

## The pipeline

```
DSIP PDF ──Docling OCR──▶ raw text ──LLM──▶ summary ──┐
                           (fallback:        {tldr,     │   + capability text
                            DSIP details     problem,   │   (your resume ME +
                            JSON)            objective,  │    company mission/products)
                                            phases,      │
                                            requirements │
                                            [{need,      ▼
                                             evidence}], LLM ──▶ fit
                                            keywords}        {overall_fit 0–100,
                                                              recommendation GO/NO-GO,
                                                              requirements[{need, status:
                                                               meets|partial|gap, evidence,
                                                               matched_capability}],
                                                              strengths[], gaps[]}
```

Every step is cached, so re-opening a topic is cheap:

- `_ensure_text(topic_id)` — downloads the PDF, OCRs with Docling (off-thread). Falls back to
  harvesting readable strings from the DSIP `/details` JSON if there's no usable PDF.
- `_ensure_summary(topic_id)` — one LLM call that returns structured JSON.
- `_fit(topic_id)` — compares the shared summary's requirements to *your* capability text and
  returns a per-requirement verdict. Forcing a re-score reuses the shared summary (it does
  **not** re-OCR or re-summarize — that work is identity-independent).

## Shared vs private (and why)

| Artifact | Depends on | Scope | Vault key |
|----------|-----------|-------|-----------|
| OCR text | the topic only | **shared, global** | `sbirs/{id}/intel/text.json` |
| Summary | the topic only | **shared, global** | `sbirs/{id}/intel/summary.json` |
| Objectives agent | the topic only | **shared, global** | `sbirs/{id}/agent/objectives/response.json` |
| Program office agent | the topic only | **shared, global** | `sbirs/{id}/agent/program_office/response.json` |
| Fit | the topic **and you** | **per-user** | `sbir/{id}/{company}/users/{you}/fit.json` |

The OCR and summary are identical for everyone who looks at the same solicitation, so they're
computed **once and reused across every group and org** — a big token saving. A fit is scored
against one person's resume, so it's private: keyed by the caller's verified identity and read
back only for that same person. A legacy flat disk cache (`{data_dir}/topic_intel/{id}/`) is
migrated into the vault on first read, so nothing is re-OCR'd during the transition.

## Saving tokens

- The summary is shared, so the expensive OCR + summarize happens once per topic, ever.
- `GET /api/topics/{id}/intel` is the **cache map** (OCR / summary / your fit / storage backend /
  model). Workspace shows this strip so you can see “shared · reuse” vs “needs LLM” before you
  click. No model call.
- `GET /api/topics/{id}/fit` returns your cached fit with **no model call**, so the Workspace
  can show an existing fit instantly on open.
- `GET /api/topics/mine/fits?ids=…` tells the Inbox which topics you've already scored (gold
  ring on the Opportunity map) — also no model call.
- A forced re-score only re-runs the fit, never the OCR/summary.
- Vault keys are the same on **disk**, **SeaweedFS**, or **S3** — only `STORAGE_*` changes.
- Official PDFs are cached once at `sbirs/{id}/source/topic.pdf` (shared by download,
  OCR, and Master). Responses send `Cache-Control: public, max-age=86400` + `ETag` so
  the browser can reuse the iframe across topic flips. This is one object per topic
  (disk/S3), not a RAM cache — fine at hundreds of topics.

## Global agents (objectives + program office)

Two agents describe the **solicitation itself**, not any bidder, so — like OCR and summary —
they're generated **once per topic** and read from cache by everyone (no re-prompt, big token
saving). Code: `agents.GLOBAL_AGENTS` + `agents.run_global_agent`, driven by
`catalog.run_topic_agent(topic_id, kind)` over the full OCR text.

- **`objectives`** (technical analyst) — the authoritative list of what the government asks
  offerors to build/prove: `{summary, objectives[{title, detail, evidence}], deliverables[],
  phase_tasks[{phase, tasks[]}], constraints[], keywords[]}`. Each objective's `evidence` quotes
  the solicitation. This is distinct from, and richer than, the shared summary.
- **`program_office`** (military SME / program officer) — sponsor intent + how a Phase I is
  scored using the standard DoD factors (technical merit & innovation; PI/team/facilities;
  commercialization / Phase III): `{sponsor_intent, mission_context,
  evaluation_criteria[{criterion, weight, what_they_look_for}], winning_bid[], red_flags[],
  questions_to_answer[]}`.

Both are **versioned** and flow through the **MASTER review desk** (`routers/curation.py`,
`frontend/src/pages/Master.tsx`):

- **Left:** source document (PDF / OCR / Q&A).
- **Right:** tabular columns — one per **available** LLM namespace, plus always-on **Manual**,
  plus a read-only **Live** column (what TopicDetail reads).
- Per column (isolated): Edit → Save draft → **Mark OK** (namespace only) → **Publish → live**.
- **Regenerate + feedback** is pinned to that column’s model; it never writes other namespaces.
- Migrate-only / empty LLM folders are **not** editable columns (`available: false`).

The published-to-live payload is mirrored to flat `sbirs/{id}/agent/{name}/response.json` that
`GET /api/topics/{id}/agents` reads. Generation is **never** triggered by a normal topic view —
only from MASTER — so viewers never pay the token cost.

## The Evidence Reader

`Workspace → Reader`. Goal: make the raw OCR trustworthy by linking each **requirement** back
to the **sentence(s)** it was derived from.

- `frontend/src/lib/evidence.ts`
  - `splitSegments(text)` — splits the raw text into segments such that joining them back
    exactly reproduces the original (no characters lost).
  - `buildEvidenceModel(text, requirements, {minShared, minFrac})` — matches each requirement's
    evidence quote to text segments using **significant-token overlap** (robust to OCR noise
    and paraphrase — the LLM's quote rarely matches the OCR verbatim). Returns which segments
    belong to which requirements, plus how many requirements were grounded.
  - Color helpers (`EVIDENCE_PALETTE`, `colorForReq`, `rgba`).
- `frontend/src/components/EvidenceReader.tsx` — two panes: the requirements list (color
  swatches) and the raw text with each matched segment tinted. Hovering either side highlights
  the other (bidirectional). A badge shows "N of M grounded"; requirements with no match are
  flagged.

## Auth

Identity is the thing that makes per-user fit meaningful. `backend/app/identity.py`:

- **Dev:** `AUTH_DISABLED=true` → a fixed `dev @ anthracite` identity.
- **Stub tokens:** `scout.<body>.<sig>`, HMAC-signed with `auth_secret` (scripts/dev).
- **Keycloak:** the access token is verified **locally** against the realm JWKS
  (`.../protocol/openid-connect/certs`) via `PyJWKClient`:
  - RS256 signature, `exp`, issuer, and audience (accepts the client id in `aud` **or** `azp`).
  - JWKS is fetched once and cached by `kid`, so steady state is zero network — no per-request
    `/userinfo` round-trip.
  - `user_id` / `company_id` / `groups` come from the verified claims (company = first non-
    `capture` group, else the default).

Fit reads/writes are additionally gated by **company membership** (`vault.can_read_sbir`) in
prod, and keyed by the authenticated `user_id`, so a user can only ever see their own fit.

## Tests

- Backend: `app/tests/test_topic_intel.py` (shared vs per-user storage, legacy migration, fit
  isolation) and `app/tests/test_identity.py` (JWK signature / exp / issuer / audience).
- Frontend: `src/lib/evidence.test.ts`, `src/components/EvidenceReader.test.tsx`,
  `src/components/TopicScatter.test.tsx`, `src/lib/opportunity.test.ts`.
