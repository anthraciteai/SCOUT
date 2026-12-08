# UX notes — "I clicked a topic and couldn't figure out how to draft"

_Captured from a live walkthrough signed in as `ken` (Dec 8, 2026). This is a
record of where the drafting flow breaks down, plus the fix plan._

## What I did (the path a normal user takes)

1. Signed in as **ken**.
2. Landed on **Company / Org** — not Topics.
3. Went to **Topics**, clicked a topic title.
4. Landed on the read-only **Bid Decision Brief** (`/topic/:id`).
5. Saw "I bid on this" / "Watch" and a product-fit chart — but no obvious
   "write the proposal" action. Dead end for drafting.
6. Eventually found drafting lives in **two** different places that the topic
   page never links to: the **Workspace → Write tab** (`/work/:id`) and the
   **Proposals** editor (`/proposals`).

## Friction points (ranked)

### 1. Sign-in lands on the wrong page
After login you land on **/org (Company)**, not the inbox.
- `frontend/src/pages/Login.tsx:28` and `:51` → `navigate("/org")`.
- Expected: land on **Topics** (`/`), the thing you actually start from.

### 2. Clicking a topic goes to a read-only page with no "draft" action
The topic title links to `/topic/:id` (the read-only Bid Decision Brief).
- `frontend/src/pages/Topics.tsx:694` → `to={`/topic/${t.topicId}`}`.
- On that page the only drafting-adjacent control is a **ghost** "Create
  proposal" button (`TopicDetail.tsx:265`) that is low-emphasis and below the
  fold, and there is **no link to the Workspace / Write tab at all**
  (no `/work/:id` link anywhere in `TopicDetail.tsx`).
- Result: the obvious click is a dead end for someone who wants to write.

### 3. The Workspace opens on a blank PDF, and "Write" is a tiny tab
Opening `/work/:id` defaults to the **PDF** tab — a big empty white PDF frame.
- `frontend/src/pages/Workspace.tsx:46` → `useState<Tab>("pdf")`.
- The tab row (`PDF · Summary · Reader · Fit vs you · Write · Source text`)
  renders as plain inline text; the active tab barely stands out, and **Write**
  is the 5th item. Nothing signals "draft here."
- The real drafting UI (the huddle + "Volume 2 draft" textarea + "Seed Vol 2
  headings") only appears once you click **Write** (`Workspace.tsx:692+`).

### 4. Two competing "draft" surfaces, no bridge between them
- **Workspace → Write tab**: huddle-driven **Volume 2 draft**, per topic + per
  user, "Save to Group desk".
- **Proposals** (`/proposals`): a standalone proposal **entity** with a
  "Write your proposal here…" editor and persona reviews (Technical / Military /
  Researcher).
- They use different words ("Write" vs "drafts + reviews" vs "I bid on this"),
  store different things, and neither links to the other. A first-time user has
  no way to know which one to use.

### 5. Proposals links a topic by **pasting a topic ID**
On `/proposals` you link a topic by pasting a long hash
(e.g. `285351e69db346c3a943f1ee022295f2_86719`) — `Proposals.tsx` "Link a topic:
paste topic ID". There is already a `TopicPicker` component in the codebase that
should be used here instead.

## Fix plan

**Quick wins (low risk):**
- **F1 — Land on Topics after login.** `Login.tsx` `navigate("/org")` →
  `navigate("/")` (both call sites). One-liner, removes the disorienting start.
- **F2 — Make the topic row's primary action "Open & draft".** On the topic
  card and on `TopicDetail`, add a prominent primary button
  **"Open workspace → Write"** that routes to `/work/:id` and deep-links the
  Write tab (e.g. `/work/:id?tab=write`). Keep "I bid on this" and
  "Create proposal" as secondary.
- **F3 — Deep-link the Workspace tab.** In `Workspace.tsx`, read `?tab=` from
  the URL to set the initial tab (so "Write" links land directly on the draft).
  Consider defaulting to **Summary** instead of a blank PDF when there's no
  `?tab=`.

**Polish:**
- **F4 — Style the tab row as real tabs.** The Workspace uses string classes
  (`"tab active"`); make the active tab visually obvious (underline/pill) so
  "Write" reads as a destination.
- **F5 — Bridge the two draft surfaces.** Decide the story and cross-link:
  Workspace "Write" = the per-topic drafting workbench; Proposals = the saved,
  reviewable artifact. Add "Send to Proposals" from the Write tab and
  "Open workspace" from a linked proposal.
- **F6 — Replace "paste topic ID" with `TopicPicker`** on `/proposals`.

**Recommended order:** F1 → F2 → F3 (unblocks the core complaint), then F4–F6.
