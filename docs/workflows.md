# Workflows

How the pieces connect, start to finish. Three small diagrams instead of one busy
one — the overview here, then a zoom-in for sources (§3) and the topic workspace (§4).

![SCOUT overview](scout-overview.png)

> The old everything-on-one-page diagram is still around as
> [`scout-workflow.png`](scout-workflow.png) if you want it.

---

## 1. Sign in / register

- **Dev (default):** `AUTH_DISABLED=true`, so the UI auto-enters as **Dev @ anthracite**. Switch
  people at `/login` or **Company → switch**.
- **Register:** `/login` accepts a new company + **CAGE** (exactly 5 alphanumeric). Backend
  writes `companies/{id}/profile.json` with `verification_status=pending_manual_review` and
  notifies for manual review. Stub mode auto-hires so you can keep working; Org shows a
  pending banner until verified.
- **Prod Keycloak:** JWT verified **locally** (RS256 + exp + issuer + audience) against the
  cached realm JWKS. Cloud mode uses Cognito (`AUTH_ISSUER` + `AUTH_JWKS_URL`) the same way.
  See [`../architecture/auth-and-storage.md`](../architecture/auth-and-storage.md).

## 2. Set up your profile

- **Profile** → upload your resume, marked **ME** (tools *you* have hands-on used).
- ME writes go through **`publish_me`**: normalize → checksum → vault version folder → live
  `me.md`. Duplicate content sets current without a new snapshot. Optional **Download PDF**
  builds a printable skills-table resume from ME + tags (no LLM).
- **Update ME** on Profile: paste a project note → fill missing slots if asked → confirm
  polish-only → one draft → Accept publishes a new version and refreshes tags.
- **Company** → mission + products (shared by the whole org; per-product build-prompts tune
  matching).
- Together these form the **capability text** used to score fit and run the Council. If no
  resume is on file, SCOUT seeds an Anthracite capabilities pack so ranking still works.

## 3. Topics ranking (automatic, cheap)

Where topics come from — DSIP is live today; other sources plug into the same
normalizer (dashed = planned):

![SCOUT solicitation sources](scout-sources.png)

1. Backend extracts search terms from your resume/company pack.
2. Queries open + pre-release **DSIP** topics (public API, proxied).
3. Scores every open-window topic (keywords + tags + optional embeddings) — **no hard cutoff**
   (anyone can bid anything).
4. On **Re-rank from resume**, the model writes a short **`llm_reason`** for the topics that
   clear the noise floor (see [`matching.md`](matching.md)).
5. **Topics** (`/`) shows one unified table over the match cache (Best match / Newest /
   Closing soon, score chips Any / 10+ / Strong 20+, DSIP filters). Opening a row shows why it
   matched. Fresh pull is in the AppHeader.

No Council here. Ranking is safe to run often; the reason pass is a few serial LLM calls.
Catalog LLM enrich (`sbirs/{id}/llm/…/tags`) is separate and expensive — mirror the vault
before wiping volumes ([`../scripts/README-vault-mirror.md`](../scripts/README-vault-mirror.md)).

## 4. Dig into one topic (Workspace)

Open a topic's **Workspace** (`/work/:id`). On demand it builds a chain, each step cached:

![SCOUT topic intelligence](scout-topic-intel.png)

- **text + summary are shared** (identical for everyone → computed once, reused org-wide).
- **fit is private** (scored against your profile → stored per-user, you only see your own).
- The **Reader** tab links each requirement back to the exact OCR sentence it came from.

Details: [`topic-intelligence.md`](topic-intelligence.md).

## 5. Council (optional deep pass)

When a topic is worth it, run the **Council** (`/analysis`, or from a Topics row). The agent
roster each weighs in, and a Chair synthesizes a **0–100 fit + GO / NO-GO**. Cached in the
vault, so a re-open is free.

**Gate:** if `COUNCIL_GATE_ENABLED` and the cheap match score is below `COUNCIL_MIN_SCORE`
(default **20**), the run is blocked unless the caller has Master / `user_Master` /
`super_admin` (`GET /api/system/policy` → `can_master_override`). Optional daily caps:
`COUNCIL_DAILY_USER_CAP` / `COUNCIL_DAILY_COMPANY_CAP` (`0` = off).

## 6. Track it (Pipeline)

Add the topic to the **Pipeline** (`/tracker`) and move it through bid stages. This also creates
the per-bid vault space the Team room and proposal writing use.

## 7. Write the proposal

- **Proposals** (`/proposals`) — draft with live LLM feedback; chat with individual personas in
  a recorded working log; run a full review (uses the topic + past debriefs).
- **Team room** (`/desk`) — shared `proposal.md` for the company. Two+ writers get overlap
  detection on their approach cards so you don't duplicate effort. Private drafts stay private;
  teammates only see *that* a draft/Flint run exists.

## 8. Learn from losses (Debriefs)

Lost a bid? Upload the government feedback in **Debriefs** (`/debriefs`). Docling OCRs it and the
LLM distills reusable lessons that future reviews pull in.

## 9. Master curation (admins)

**Master** (`/master`) reviews GLOBAL OCR / tags / summary / solicitation agents. Publish
mirrors a sandbox column onto the live keys TopicDetail and Workspace read. Not part of the
default capture loop.

---

## Where state lives

| State | Where |
|-------|-------|
| DSIP topic data (cached) | SQLite + `sbirs/{id}/…` in the vault |
| Catalog LLM tags / enrich | vault `sbirs/{id}/tags.json`, `sbirs/{id}/llm/{model}/…` |
| OCR text + summary (shared) | vault `sbirs/{id}/intel/` |
| Personal fit (per-user) | vault `sbir/{id}/{company}/users/{you}/fit.json` |
| Council / Flint runs | vault pointers → immutable `blobs/{sha}.json.gz` |
| Shared proposal | vault `sbir/{id}/{company}/shared/proposal.md` |
| Resume / company pack | vault `users/{you}/me.md`, `companies/{id}/mission.txt`, `products.json` |
| CAGE / verification | vault `companies/{id}/profile.json` |

The vault is disk (`/data/vault`) locally, Seaweed when `STORAGE_ENDPOINT` is set, or real S3
in hybrid/cloud. Full layout:
[`../architecture/auth-and-storage.md`](../architecture/auth-and-storage.md).
