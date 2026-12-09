# Scout Commons (ScoutCommonsLibs) — similarity ledger

A running inventory of duplicated logic found while refactoring, consolidated
into `app/commons/`. Everything here is **portable** (stdlib-only, no SCOUT
domain), so it can seed a shared library for other products too.

Legend: ✅ migrated to commons · ⏳ still duplicated (migrate when that file is
refactored) · 🧭 domain-specific (stays in SCOUT, not commons).

## Consolidated utilities

### `jsonx` — JSON out of LLM replies
Canonical: `extract_json_object`, `strip_code_fence`, `payload_empty`.
| Origin | Status |
|---|---|
| `json_extract.extract_json_object` / `payload_empty` | ✅ moved here; `json_extract.py` is now a shim |
| `routers/proposals/tasks._safe_json` | ✅ uses `extract_json_object` |
| `agents._safe_json` (used by matcher, catalog.text, collab, topic_intel) | ✅ now wraps `extract_json_object` (name kept for callers) |
| `bedrock_client.strip_json_fence` | ⏳ migrate with `bedrock_client.py` |
| `matcher.reasons._strip_fence` | ✅ uses `strip_code_fence` |
| `matcher.reasons._parse_reason_json` | ✅ uses `extract_json_object` (verdict-merge stays domain) |

### `hashing` — stable content hashes
Canonical: `sha16`, `sha_hex(data, n)` (accepts str or bytes).
| Origin | Status |
|---|---|
| `routers/proposals/_common.sha16` | ✅ re-exports `commons.sha16` |
| `vault.versions.put_blob` `[:16]` | ✅ uses `sha16` |
| `catalog.fingerprints.fingerprint`/`content_sha` + `catalog.tags.write_resume_tags` (×3) | ✅ use `sha16` |
| `collab._util.content_sha` `[:16]` / `fingerprint` `[:24]` | ✅ use `sha16` / `sha_hex(.,24)` |
| `me_versions` `[:16]` | ⏳ separate `me_versions.py` (not in the <300 split set); migrate its `content_sha` to `sha16` next time it's touched |
| `topics` etag `[:32]` (bytes) | ⏳ (use `sha_hex(data, 32)`) |
| `identity.tokens` HMAC (`_b64`/`issue_token`) + `org_seed` password hashes | 🧭 security-specific, kept local (identity split into package, not commons) |

### `coerce` — defensive value coercion
Canonical: `to_bool`, `clamp`, `clamp01`, `clamp_int`, `clean_str_list`.
| Origin | Status |
|---|---|
| `routers/proposals/coach_logic._coach_bool` + confidence/missing normalize | ✅ uses `to_bool` / `clamp01` / `clean_str_list` |
| `agents.normalize._clamp_trl` / `_flint_score` / brief confidence + odds clamps | ✅ use `clamp_int` (added for int-with-default clamping) |

### `text` — keyword/search normalization
Canonical: `strip_html`, `tokenize`, `dedupe`, `STOPWORDS`.
| Origin | Status |
|---|---|
| `matcher._strip_html` / `_tokens` / `_uniq` / `_STOP` | ✅ uses `strip_html` / `tokenize` / `dedupe` / `STOPWORDS` (legacy names aliased in `matcher/__init__`) |
| `topic_intel.source._strip_html` | ⏳ identical to `commons.strip_html`; kept local for now (tests call `topic_intel._strip_html`) — swap body to `commons.strip_html` + alias when convenient |

## Candidate commons NOT yet extracted (watchlist)
- **Topic summarization** `agents.summarize_topic` — reused by proposals, topic_intel. 🧭 domain (SBIR topic shape), keep in a SCOUT domain module, not commons.
- **Grounding rule** `grounding.with_grounding` — already single-source; 🧭 domain.
- **Roster block formatting** (`coach_logic._coach_roster_block`, huddle roster slim) — 🧭 domain.
- **Plain-text LLM stream response** (`proposals/_common.stream`) — thin FastAPI wrapper; revisit if a 2nd caller appears.
- **Collab tokenizer** `collab.cards._tokens` / `_STOP` — token regex intentionally allows tool symbols (`+.#/-`) and a collab-specific stopword set, so it is NOT the same as `commons.tokenize`. 🧭 domain; keep local.
- **Slugify** `routers/org/products._slug` (`re.sub("[^a-z0-9]+","-",...)`) — portable; watch for a 2nd caller (catalog/identity) before extracting to `commons.text.slugify`.

## Frontend commons (`frontend/src/lib/commons/`)
Portable, no SCOUT domain. Migrate deliberately (one at a time, re-run E2E)
since some helpers feed DOM class strings that Playwright selects on.

### Consolidated
| Canonical | Origin | Status |
|---|---|---|
| `commons/text.stripHtml` | `pages/topic-detail/helpers.stripHtml` + `components/agentWorkspace.stripHtml` (byte-identical) | ✅ both now re-export `commons/text` (import sites unchanged) |
| `commons/format.fmtBytes` | `pages/admin/helpers.fmtBytes` | ✅ `admin/helpers` re-exports `commons/format` |
| `components/agentWorkspace.COLORS` (agent palette) | `pages/analysis/helpers.AGENT_COLORS` (+`Vien` alias) · `components/AgentChat.AGENT_COLORS` | ✅ both reuse `COLORS`; analysis spreads `{...COLORS, Vien}` so resolved hexes are unchanged |
| `commons/verdict.recClass` (GO/LEAN GO→green, LEAN NO-GO→yellow, NO-GO→red, else muted) | `pages/analysis/helpers` · `pages/topics/helpers` · `pages/workspace/helpers` · `pages/Tracker` (4 byte-identical copies) | ✅ all re-export/import `commons/verdict`; output unchanged (analysis's two-`if` form folded into the `||` form, same result) |
| `commons/verdict.recColor` (verdict → hex) | `components/bid-brief/helpers` | ✅ bundled next to `recClass` in `commons/verdict`; single caller re-exports |

### Watchlist (NOT extracted — behavior/DOM risk or not actually identical)
- **`timeAgo(iso)`** — 🧭 NOT a true duplicate: `past-reviews/helpers` uses `Math.round` + `"Xs ago"` + `toLocaleDateString`, while `admin/helpers` uses `Math.floor` + `"just now"`/`"Xd ago"` and `"—"` for null. Merging would change rendered text; keep both.
- **`scoreColor` / `scoreTextCls` / `fitClass`** — each has a single caller (`past-reviews`, `topics`, `workspace` respectively) with different thresholds and return types (hex vs tailwind class vs pill class), so there is no actual duplication to resolve. Leave as-is.
- **Persona / owner color maps** — `components/gantt` PERSONA_COLORS vs `past-reviews` PERSONA_COLORS use DIFFERENT hues for the same keys (blue/orange/purple vs ember/steel/green), so they are intentionally distinct; `task-gantt` OWNER_COLORS is unique. Do NOT merge.
- **`useJobPoll` reconnect pattern** — already single-sourced in `components/JobProgress`; canonical hook, no action.
