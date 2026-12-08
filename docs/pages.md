# Pages

Every screen in the UI. Routes are defined in `frontend/src/App.tsx`; each page is a file in
`frontend/src/pages/`. Profile and Settings are reached from the AppHeader (also still
routed); Company stays under Setup in the sidebar.

The shell is a **collapsible sidebar** (Find / Pursue / Setup; one toggle in the AppHeader)
plus a top **AppHeader** (Fresh pull, Profile, Settings, user menu). `/browse` redirects to `/`.

---

## Find

### Topics — `/` · `pages/Topics.tsx`
Merged home screen (formerly Inbox + Browse). **One unified table**, no tabs. The list is a
**live DSIP query** driven by the filters; cached ranking scores (badge, `score`, phrases,
`llm_reason`) overlay by `topic_id`. Rows are a table (Score / Topic / Program / Status / Due /
actions) with pagination underneath; a row's `▼` expands to phrases, `WhyMatched`, and
Flint / Council / workspace actions. A collapsible **Your ranking overview** holds the match
breakdown + Opportunity map.

- **Quick bar**: Sort = Best match (floats ranked topics up) | Newest (`topicStartDate,desc`) |
  Closing soon (`topicEndDate,asc`); Score = Any | 10+ | Strong 20+ (sets `minScore`).
- **Council gate:** deep-score / council actions require match score ≥ `COUNCIL_MIN_SCORE`
  (default 20) unless `can_master_override` (`Master` / `user_Master` / `super_admin` from
  `GET /api/system/policy`).
- **Filters** (`SbirFilterBar` + `lib/sbirFilter.ts`): minimal row = keyword, release status,
  solicitation, release; **More filters** = program, min match score, opens after/before, due
  after/before. On the default cache-first Topics view, sort / score / dates are client-side
  over the full match cache (not just one DSIP page).
- **Solicitation / Release options are live from DSIP** (`TopicsApi.solicitations` /
  `TopicsApi.releases`) so every real release shows — including pre-release / not-yet-open ones
  (e.g. release 3) that no cached match covers.
- Re-rank + Deep-score sit in the page header; **Fresh pull** is in the AppHeader.
- Calls: `TopicsApi` (search / solicitations / releases), `MatchesApi`, `ResumeApi`,
  `AnalysisApi`, `TrackerApi`, `TopicIntelApi.fitStatus`. Details: [`matching.md`](matching.md).
- `/browse` redirects here.

### Topic detail — `/topic/:id` · `pages/TopicDetail.tsx`
Single-topic page, top to bottom: **identity header** (code · status · component/program + key
dates, PDF/DOCX downloads) → slim **bid status bar** (track / stage / outcome / notes) → the
**decision workspace** (`AgentStepper`, which leads with the `BidBrief` hero then the
voice-by-voice drill-down) → optional **Full council** block → **Source material** card with
tabs (Topic text / PDF / Q&A) so the heavy PDF iframe only mounts when selected.
- Header is hydrated from `CatalogApi.topic(id)` when there's no nav-state summary (precedence:
  nav state > DSIP `/details` body > catalog row), so direct links render a real title/dates
  instead of "(untitled)".
- Calls: `TopicsApi.detail` / `questions` / `downloadUrl`, `CatalogApi.topic`, `AnalysisApi.*`,
  `TrackerApi.*`, `ProposalsApi.create`.

---

## Pursue

### Workspace — `/work/:id` · `pages/Workspace.tsx`
The single-topic command center. Tabs (opens on **PDF**):
- **PDF** — official solicitation embedded inline (same iframe as Classic view), plus PDF/DOCX downloads.
- **Summary** — LLM summary of the solicitation (problem, objective, phases, requirements).
- **Reader** — the raw OCR text with requirements color-linked to the sentences they came from
  (hover either side to highlight; see [`topic-intelligence.md`](topic-intelligence.md)).
- **Fit** — requirement-by-requirement scoring against *your* profile (meets/partial/gap +
  GO/NO-GO). Private to you; cached so re-opening costs no tokens.
- **Write** — save a draft into the group's shared `proposal.md`.
- **Source** — OCR text dump.
- Vanity URL `/work/:id/ME/:userId` renders the same page (fit identity still comes from the
  server-side token, never the URL).
- Calls: `TopicIntelApi` (text/summary/fit), `OrgApi` (shared proposal), `AnalysisApi`.

### Pipeline — `/tracker` · `pages/Tracker.tsx`
Your bid pipeline. Move tracked topics through stages and record win/loss outcomes. Lost bids
feed the Debriefs loop.
- Calls: `TrackerApi`, `GanttApi`.

### Council — `/analysis` · `pages/Analysis.tsx`
The **optional** deep multi-agent pass. Runs the roster (Canari, Vein, Anthracite, Collier,
Hewer, Flint, Davy) and a Chair that synthesizes a **0–100 fit + GO/NO-GO**. Never automatic —
you pick the topics. Same score gate as Topics (default ≥ 20 unless Master override). Results
are cached in the vault so a second look doesn't re-run the LLM.
- Calls: `AnalysisApi`, `SystemApi.policy`.

### Proposals — `/proposals` · `pages/Proposals.tsx`
Draft proposals with **live LLM feedback** as you write, and talk to individual personas
(Flint / Hewer / …) in a recorded working log. "Full review" also pulls in the topic + debriefs.
- Calls: `ProposalsApi`, `AnalysisApi` (chat).

### Team room — `/desk` · `/desk/:topicId` · `pages/GroupDesk.tsx`
Shared per-bid workspace for topics the company is actually bidding (must be tracked). Two+
writers get **overlap detection** on their approach cards (set-diff, 0 tokens; Collier only
runs if cards changed). Teammates see *that* you have a draft/Flint run, not the private text.
- Calls: `OrgApi` (sbir workspace, collab refresh/promote).

### Debriefs — `/debriefs` · `pages/Debriefs.tsx`
Upload government feedback for proposals that weren't selected. Docling OCR + the LLM turn it
into reusable lessons that later reviews can draw on.
- Calls: `DebriefsApi`.

---

## Setup

### Company — `/org` · `pages/Org.tsx`
The org pack: company **mission** and **products**. Shared by everyone in the company and used
as capability context in fit/council. Each product has a **build prompt** (what SBIR/STTR work
fits it) plus keywords; Scout folds these into matching so it finds topics per product — this is
how a new org tunes Scout to its own product lineup. Also where you manage people and switch
which seeded person you are. Shows a **CAGE verification** banner when
`verification_status` is `pending_manual_review`.
- Calls: `OrgApi` (company mission; per-product build-prompts via `product-profiles`; roster).

### Profile — `/profile` · `pages/Profile.tsx`
Upload your resume and mark it **ME** (the tools *you* personally have used). Kept separate from
the company pack — Flint only sparks ideas from ME.

- **Checksum versions:** ME markdown is content-addressed (`sha` = first 16 hex of SHA-256 over
  normalized UTF-8). Same text reuses a version (`deduped`); vault keeps
  `users/{uid}/me.md` (live) plus `users/{uid}/resume/v/{sha}/`. Restore republishes a snapshot.
- **Update ME:** hard-capped chat — note → optional slot fields (tools / outcome / why) →
  confirm “polish only these facts” → **one** draft LLM call → Accept/Reject. Never fabricates
  tools, metrics, or employers. Works offline (Ollama) or online (Bedrock) via `ollama_client`.
- **PDF export:** deterministic reportlab resume (skills table from tags + ME). No LLM/network
  required. `GET /api/resume/me/pdf?sha=`.
- Calls: `ResumeApi` (incl. `me/update/*`, `me/versions`, `me/pdf`), `CatalogApi`, `MatchesApi`.

### Settings — `/settings` · `pages/Settings.tsx`
Local model choice and the Council roster toggles.
- Calls: `SystemApi`.

---

## Admin

### Master — `/master` · `pages/Master.tsx`
GLOBAL artifact review desk (OCR / tags / summary / objectives / program_office). Sandbox per
model namespace; **Mark OK** certifies in-namespace; **Publish** mirrors to the live flat keys
TopicDetail / Workspace read. Gated to admins / Master roles (`SCOUT_ADMINS`, Keycloak Master
roles, or everyone when `AUTH_DISABLED`).
- Calls: `MasterApi` / `CurationApi` (`/api/curation`), plus topic PDF/OCR helpers.

---

## Auth gate

### Login — `/login` · `pages/Login.tsx`
Sign-in **and** new-company registration. Access is gated by
`companies/<id>/employees/<you>` existing in the vault. In dev (`AUTH_DISABLED=true`) the UI
auto-enters as **Dev** and this page is for switching people or registering.

**Register:** username, password, company id/name, and a **5-character alphanumeric CAGE**.
Creates `companies/{id}/profile.json` with `verification_status=pending_manual_review` and a
loud TODO notify hook for manual review. Stub mode auto-hires the registrant so you can keep
testing while the banner shows pending.
- Calls: `AuthApi` (`status` / `login` / `register` / `me`).
