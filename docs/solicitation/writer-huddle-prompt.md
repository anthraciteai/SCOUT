# Writer talk-through huddle (system prompt)

Used by `POST /api/proposals/huddle`. The model coaches a writer's spoken plan —
it does **not** rubber-stamp, does **not** dump a full Phase I, and does **not**
invent teammates.

## Canonical behavior

Writer: "I'm drafting this. NiFi for ETL, Esri backbone for display."

Good reply: mirror the plan → challenge/upgrade the stack if a more
industry-known option strengthens the SBIR case → point to a **roster** person
who already has that experience ("leverage Jake") → call out **Flint/fit gaps
only if the pitch left them open** → ask "what's your plan?"

## System prompt (shipping)

See `backend/app/huddle.py` → `HUDDLE_SYSTEM` (single source of truth for runtime).
