# SCOUT — User Manual

**SCOUT is Anthracite AI's capture matcher: drop your resume, and qualified DoD
SBIR/STTR work comes to you.** It ranks open topics against *your* profile, lets
you dig into any one of them, optionally run a multi-agent **Council** for a
GO / NO-GO, track the bid, and write the proposal as a team.

This manual is **task-first**: each section is a workflow you'd actually do, with
a worked example and a screenshot. If you want the design/API internals instead,
see [`workflows.md`](workflows.md), [`pages.md`](pages.md),
[`matching.md`](matching.md), and [`topic-intelligence.md`](topic-intelligence.md).

> Screenshots were captured from a live local stack signed in as a seeded
> Anthracite user. Your data will differ. To refresh them, see
> [§13](#13-regenerating-the-screenshots).

---

## Contents

1. [The 5-minute version](#1-the-5-minute-version)
2. [The screen map (sidebar)](#2-the-screen-map-sidebar)
3. [Sign in / register](#3-sign-in--register)
4. [Set up your profile (ME)](#4-set-up-your-profile-me)
5. [Set up your company + products](#5-set-up-your-company--products)
6. [Find qualified topics (Topics)](#6-find-qualified-topics-topics)
7. [Dig into one topic (Workspace)](#7-dig-into-one-topic-workspace)
8. [Run the Council (optional deep pass)](#8-run-the-council-optional-deep-pass)
9. [Track the bid (Pipeline)](#9-track-the-bid-pipeline)
10. [Write the proposal (Proposals + Team room)](#10-write-the-proposal-proposals--team-room)
11. [Learn from losses (Debriefs)](#11-learn-from-losses-debriefs)
12. [Settings & admin](#12-settings--admin)
13. [Regenerating the screenshots](#13-regenerating-the-screenshots)
14. [FAQ & tips](#14-faq--tips)

---

## 1. The 5-minute version

The whole loop, start to finish:

![SCOUT overview](scout-overview.png)

1. **Profile** → upload your résumé (your **ME**: the tools *you* have actually used).
2. **Company** → write your mission + products (shared by the whole org).
3. **Topics** → SCOUT ranks open DSIP topics against that capability text. Open a
   row to see *why* it matched.
4. **Workspace** → read the solicitation, get an LLM summary, and see a private,
   requirement-by-requirement **Fit** score.
5. **Council** *(optional)* → run the agent roster for a 0–100 fit + GO/NO-GO.
6. **Pipeline** → track the bids you're pursuing.
7. **Proposals / Team room** → draft with live LLM feedback, as a team.
8. **Debriefs** → upload loss feedback; future reviews learn from it.

Ranking is cheap and safe to run often. The **Council is never automatic** — it's
an explicit button, gated by match score (default ≥ 20).

---

## 2. The screen map (sidebar)

The shell is a collapsible left sidebar grouped into **Find / Pursue / Setup**
(plus **Admin** if you have the role), and a top header with **Fresh pull**,
**Profile**, **Settings**, and your user menu.

| Group | Page | Route | What it's for |
|-------|------|-------|---------------|
| Find | **Topics** | `/` | Ranked + searchable list of open topics |
| Pursue | **Pipeline** | `/tracker` | Bids you're tracking, by stage |
| Pursue | **Council** | `/analysis` | Optional multi-agent deep pass |
| Pursue | **Proposals** | `/proposals` | Draft with live LLM feedback |
| Pursue | **Team room** | `/desk` | Shared per-bid workspace |
| Pursue | **Debriefs** | `/debriefs` | Upload loss feedback → lessons |
| Setup | **Company** | `/org` | Mission + products (org-wide) |
| Setup | **Profile** | `/profile` | Your résumé (ME) |
| Setup | **Settings** | `/settings` | Model + Council roster |
| Admin | **Master** | `/master` | Curate global OCR/tags/summaries |
| Admin | **Deployment** | — | Deployment metrics, users, backup/sync |

---

## 3. Sign in / register

![Sign in to SCOUT](img/login.png)

- **Seeded people:** click **Ken / Jake / Matt** to enter as a seeded Anthracite
  user (dev/stub mode auto-hires you so you can start immediately).
- **Sign in:** enter a username + password (in the production-shaped stack,
  password = username for the seeded users).
- **Register a new company:** fill company id/name, a **display name**, and a
  valid **5-character alphanumeric CAGE**. New companies start as
  `pending_manual_review` — a banner shows on **Company** until verified, but
  stub mode lets you keep working in the meantime.

Access is gated by `companies/<id>/employees/<you>` existing in the vault. Each
person keeps a private folder under `sbir/{topic}/<company>/users/<you>/`.

---

## 4. Set up your profile (ME)

> **Goal:** give SCOUT the tools *you* personally have hands-on experience with.
> This is kept separate from the company pack — the creative agent (**Flint**)
> only invents approaches from tools that appear in *your* ME.

![Profile — ME résumé OCR](img/profile.png)

**Steps**

1. **Upload & OCR** — drop a PDF/DOCX résumé. Docling OCRs it into editable
   markdown; the char count shows top-right.
2. **Fix the extracted text** (step 2) if OCR missed anything — it should read
   like your real résumé (jobs, clearances, languages, platforms).
3. **Save ME text**, then **Re-generate tags**, then **Re-rank open topics** to
   score every open topic against this pack.
4. Optional **Download PDF** builds a deterministic skills-table résumé from your
   ME + tags (no LLM, works offline).

**Worked example — Update ME from a project note.** Instead of re-uploading,
scroll to **Update ME** and paste a short note:

> *"Shipped a PX4 → GCS bridge on Android NDK; cut ATAK edge latency ~30%."*

SCOUT may ask for missing slots (tools / outcome / why), then makes **one**
polish-only draft — it never fabricates tools, metrics, or employers. **Accept**
publishes a new checksum version and refreshes your tags. Identical text reuses
the same version (deduped), so re-saving costs nothing.

---

## 5. Set up your company + products

> **Goal:** describe what the company does and, per product, *what kind of SBIR
> work fits it*. These **build prompts** + keywords are how a new org tunes SCOUT
> to its own product lineup.

![Company — mission + products](img/company.png)

**Steps**

1. Write the **Mission** (shared by everyone in the org) and **Save mission**.
2. For each **Product**, fill:
   - a one-line **capability description**,
   - a **build prompt** — what topics fit this product and how to judge fit,
   - **keywords** (comma-separated) that *directly steer matching*.

**Worked example — a product entry for VEIN:**

- **Capability:** *"fleet C2 / COP, TAK / ATAK / WinTAK plugin, live vehicle
  telemetry and video, mission planning, grouping and assignment, signed commands
  with audit and replay, DDIL store-and-forward."*
- **Build prompt:** *"Fits fleet C2 / COP / TAK-plugin / signed-command / DDIL
  topics. Strong when the topic needs an operator-facing common operating
  picture."*
- **Keywords:** `TAK, ATAK, common operating picture, mission planning, signed commands`

SCOUT folds every product's build prompt + keywords into matching, so topics are
found **per product** — not just against one blob. This is also where you manage
people and (in dev) switch which seeded person you are.

---

## 6. Find qualified topics (Topics)

> **Goal:** see the open DoD SBIR/STTR topics that fit you, best first, and
> understand *why* each one matched.

![Topics — ranked + catalog](img/topics.png)

The **Topics** page is one unified, live table over the DSIP catalog with your
cached ranking scores overlaid.

**How topics get here** (ranking is automatic and cheap):

![SCOUT solicitation sources](scout-sources.png)

1. SCOUT extracts search terms from your résumé/company pack.
2. Queries open + pre-release **DSIP** topics (public API, proxied).
3. Scores every open-window topic (keywords + tags + optional embeddings) —
   there's **no hard cutoff**; anyone can bid anything.

**Using the page**

- **Quick bar — Sort:** *Best match* (ranked topics float up) · *Newest* ·
  *Closing soon*.
- **Quick bar — Score:** *Any* · *10+* · *Strong 20+* (sets `minScore`).
- **Filters:** keyword, release status, solicitation, release; **More filters**
  adds program, min score, and open/due date windows. Solicitation/release
  options are live from DSIP, so even not-yet-open pre-release items show.
- **Re-rank from résumé** writes a short `llm_reason` for the topics that clear
  the noise floor. **Deep-score top N** queues the Council for the top matches.
- **Fresh pull** (top header) refreshes the DSIP data.
- Expand a row's **▼** to see the matched phrases, a **Why matched** breakdown,
  and the **Track / Council / Workspace** actions.

**Worked example.** Set **Sort = Best match**, **Score = Strong 20+**, keyword
`autonomy`. The top row (say a score **22** CBRN UAS topic) expands to show the
phrases that matched your ME/products and a one-line reason. Click **Track** to
add it to your Pipeline, or open its **Workspace** to dig in.

---

## 7. Dig into one topic (Workspace)

> **Goal:** understand a single solicitation deeply and see how well *you* fit it,
> without spending tokens every time you re-open it.

Open a topic's **Workspace** (`/work/:id`). On demand it builds a chain of
artifacts, each cached:

![SCOUT topic intelligence](scout-topic-intel.png)

- **text + summary are shared** — computed once, reused org-wide.
- **fit is private** — scored against your profile, stored per-user; you only see
  your own.

The tabs:

| Tab | What you get |
|-----|--------------|
| **PDF** | The official solicitation embedded inline + PDF/DOCX downloads |
| **Summary** | LLM summary: problem, objective, phases, requirements |
| **Reader** | Raw OCR text with requirements color-linked to their source sentence |
| **Fit** | Requirement-by-requirement scoring vs *your* profile |
| **Write** | Save a draft into the group's shared `proposal.md` |
| **Source** | Raw OCR text dump |

**Summarize first.** On the **Summary** tab, **Summarize this topic** condenses
the PDF into a brief + requirements:

![Workspace — Summary tab](img/workspace-summary.png)

**Then check Fit.** The **Fit** tab scores each requirement **meets / partial /
gap** and rolls up to a 0–100 fit with GO / NO-GO. It's private to you and cached,
so re-opening costs no tokens:

![Workspace — Fit tab](img/workspace-fit.png)

**Worked example.** Fit **78 / 100 · GO**: *"Strong edge AI, modular, and
resilient communications experience aligns well; lacking explicit multi-gigabit
data-rate proof."* The breakdown shows ✓ *meets* for MOSA integration and
disconnected/low-bandwidth ops, a *gap* on multi-gigabit transfer, and a *partial*
on peripheral-agnostic power. That gap list is exactly what your proposal needs to
address.

---

## 8. Run the Council (optional deep pass)

> **Goal:** when a topic is worth it, get a structured multi-agent read and a
> defensible GO / NO-GO.

![Council — deep agent analysis](img/council.png)

The **Council** runs a roster of agents, each with a role, then a **Chair**
synthesizes a **0–100 fit + GO / NO-GO**. It's **never automatic** — you pick the
topics (from a Topics row, or add them here). Results are cached in the vault, so
re-opening is free.

**The roster**

| Agent | Role |
|-------|------|
| **Canari** | Does this topic map to Canari's goals/objectives? |
| **Vein** | Does Vein map to the objectives, with work we can show? |
| **Anthracite** | Customer need, competition, transition path, win probability |
| **Collier** | Teaming & staffing to cover gaps |
| **Hewer** | 0–10 effort to adapt what you already have |
| **Flint** | Unexpected approaches using only tools on *your* ME |
| **Davy** | Do Davy's voice-C2 capabilities meet the objectives? |
| **Chair** | Synthesizes the final fit + GO/NO-GO |

**The gate.** If the cheap match score is below `COUNCIL_MIN_SCORE` (default
**20**), the run is blocked unless you have a Master override role
(`Master` / `user_Master` / `super_admin`). Optional daily caps per user/company
can also apply. This keeps expensive LLM runs off low-fit topics.

**Worked example.** From the Topics list, tick three topics scoring 18–22,
click **Deep-score**. The 18 is blocked by the gate (unless you're Master); the
20 and 22 run. Open each result to read every agent's take and the Chair's
GO/NO-GO before committing effort.

---

## 9. Track the bid (Pipeline)

> **Goal:** keep the bids you're actually pursuing moving, and record outcomes.

![Pipeline — bids you're tracking](img/pipeline.png)

Add a topic to the **Pipeline** (the **Track** button on a Topics row, or from the
topic page). Then move it through bid stages — *Watching → Analyzing → Decided to
bid → Writing → Submitted → Awarded / Not selected* — and record win/loss
outcomes. Tracking a topic also creates the per-bid vault space that the **Team
room** and proposal writing use. Lost bids feed the **Debriefs** loop.

---

## 10. Write the proposal (Proposals + Team room)

> **Goal:** draft a proposal with live LLM feedback, talk to individual expert
> personas, and collaborate without duplicating each other's work.

### Proposals — solo drafting with live feedback

![Proposals — drafts + reviews](img/proposals.png)

- **+ New draft**, give it a title, and **link a topic** (paste the topic ID or
  **Search by text**).
- Write in the editor. **Live feedback** gives incremental LLM notes as you go;
  **Full review** pulls in the topic *and* your past debriefs for a deeper pass.
- **Who to add** suggests teaming/staffing.
- Every persona review (Technical / Military / Researcher) is **snapshotted**, so
  you can browse past reads and watch the proposal improve over time.

**Draft a solution with a voice.** Once a proposal is linked to a topic, pick a
voice — grouped into **Product voices** (Canari / Vein / Davy: *does this SBIR
map?*) and **Team voices** (Anthracite / Collier / Hewer / Flint: *how would we
bid it?*) — and hit **Draft a solution using {voice}**. That voice drafts the
sections it owns (its *Writes into this draft* chips), grounded only in the topic
and what you can actually show, straight into the working log below:

![Proposals — draft a solution with a voice](img/proposals-draft-voice.png)

### Team room — collaborate per bid

The **Team room** (`/desk`, or `/desk/:topicId`) is the shared per-bid workspace
for topics the company is actually bidding (the topic must be tracked). It hosts
the shared `proposal.md`. When two or more writers add approach cards, SCOUT runs
**overlap detection** (a cheap set-diff — the Collier agent only runs if cards
changed) so you don't duplicate effort. Private drafts stay private; teammates
only see *that* a draft/Flint run exists, not its text.

**Talk through your plan.** From a topic's **Write** workspace you can run a
"huddle" — say how you'd bid it (stack, approach, who you need); the coach pushes
back, points at roster people, and only nags Flint/fit gaps your pitch left open:

![Workspace — Write / huddle](img/workspace-write.png)

**Worked example.** You type: *"I'd run PX4 + ULog health scoring on a Jetson
companion computer, push CANARI anomaly detection to the edge, and ingest signed
commands over ATAK. Who on the team has done MOSA C2 integration?"* **Run huddle**
responds with a seeded **Volume 2 draft** (Identification & Significance → Phase I
Objectives → Work Plan) you can edit and **Save to Group desk**, plus live
feedback on open gaps.

---

## 11. Learn from losses (Debriefs)

> **Goal:** turn a lost bid's government feedback into reusable lessons that
> strengthen future proposals.

![Debriefs — win/loss lessons](img/debriefs.png)

Upload the government debrief (optionally linked to a topic) and **Upload &
extract**. Docling OCRs it and the LLM distills concrete, reusable lessons. Those
lessons are automatically pulled into the **Full review** on future proposals, so
the next bid benefits from the last loss.

---

## 12. Settings & admin

### Settings — model + Council roster

![Settings — model + roster](img/settings.png)

- **Ollama / model** — shows the active endpoint and configured model with a
  **model ready** indicator. Local mode uses Ollama; hybrid/cloud use Bedrock.
- **Agent roster** — the Council agents (Canari, Vein, Anthracite, Collier,
  Hewer, Flint, Davy). These run **only when you ask** — Topics ranking never
  calls the Council. Your résumé lives on **Profile**, not here.

### Master — global curation (admins)

**Master** (`/master`) is the GLOBAL artifact review desk (OCR / tags / summary /
objectives / program office). Each model namespace gets a sandbox; **Mark OK**
certifies within a namespace and **Publish** mirrors the sandbox onto the live
keys that TopicDetail and Workspace read. It's gated to admins / Master roles and
is **not** part of the default capture loop.

### Deployment — metrics, people, backup/sync (admins)

![Deployment admin](img/deployment.png)

The **Deployment** dashboard shows live metrics for the install: tracked SBIRs,
submitted/reviewed/awarded counts, a pipeline funnel, Council verdict mix, phase
mix, recorded LLM-operation activity, and a **Users & access** table (Keycloak
accounts merged with who's employed in the company, their skills, and recent
activity). It's also where backup/sync of the vault across local disk, S3, and the
SeaweedFS mirror is managed.

---

## 13. Regenerating the screenshots

Images for this manual live in [`manual/img/`](manual/img). Most are copied from
the polished `anthracite-web/public/scout/*` set; the rest were captured live.

To refresh the live captures, bring up the stack and run the helper. Because the
script imports `playwright`, it must run from a directory that has it installed —
copy it into `frontend/` first:

```powershell
# stack up on :8080 (frontend) + :8000 (backend) — e.g. docker-compose.all.yml
Copy-Item docs\manual\_shoot-manual.mjs frontend\_shoot-manual.mjs
cd frontend
node _shoot-manual.mjs        # writes into docs/manual/img/
Remove-Item _shoot-manual.mjs
```

The stack used here has auth ON and is served under base path `/Scout/` with no
SPA history fallback, so the script signs in as **Ken** (quick-select) and
navigates via in-app clicks rather than deep-linking.

---

## 14. FAQ & tips

- **Does ranking spend LLM tokens?** Barely — it's keyword/tag/embedding overlap.
  The reason pass is a few serial calls. The **Council** is the expensive part and
  is always an explicit, gated button.
- **Why is Deep-score blocked?** The match score is below `COUNCIL_MIN_SCORE`
  (default 20). Raise the fit (better ME/products) or use a Master override role.
- **ME vs Company — what's the difference?** **ME** is what *you personally* have
  used (Flint only invents from ME). **Company** mission + products are shared and
  used as capability context in fit/council.
- **Will my private draft leak to teammates?** No. In the Team room, teammates
  only see *that* a draft/Flint run exists — never the private text.
- **Where does my data live?** Résumé, mission/products, OCR/summaries, fit,
  Council runs, and proposals are all in the vault (disk, SeaweedFS, or S3 — same
  key layout). Full map: [`workflows.md` → Where state lives](workflows.md) and
  [`../architecture/auth-and-storage.md`](../architecture/auth-and-storage.md).
- **Keep your enrichments.** Catalog LLM tags are expensive to rebuild — mirror
  the vault before wiping volumes
  ([`../scripts/README-vault-mirror.md`](../scripts/README-vault-mirror.md)).
