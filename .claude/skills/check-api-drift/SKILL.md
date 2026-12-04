---
name: check-api-drift
description: Investigate how far the three KYC Central clients (Python, JavaScript, Elixir) have drifted from the backend API in ../kyc, then write an update plan for the user's approval. Generates the backend OpenAPI schema offline, fans the comparison out to three cheaper read-only subagents (endpoint coverage, backend change history, assessment model), verifies their headline claims, and produces a plan. Use when asked to check the clients against the API, find API drift, see what changed in the backend since the last release, or plan a client catch-up. Read-only until the user approves the plan.
---

# Checking the clients for API drift

The backend lives in `../kyc` (FastAPI, `backend/app`). The clients are the three
packages in this repo. This skill **investigates and plans only**. Nothing in either
repo is edited until the user approves the plan. Never release (see root `CLAUDE.md`).

Use the scratchpad for every intermediate file. Call it `$S` below.

## 1. Establish the window

```bash
git log -1 --format='%h %cd' --date=short -- python/src javascript/src elixir/lib   # last client sync
git -C ../kyc log -1 --oneline                                                       # backend HEAD
git -C ../kyc log --since=<sync date - 1 day> --oneline -- backend/app/routers backend/app/main.py backend/app/models | wc -l
```

If the client was synced the same day as a backend commit, mark that commit UNVERIFIED
rather than assuming either way.

## 2. Generate the schema offline

Don't read route decorators by hand. Generate the real schema:

```bash
cd ../kyc/backend && COMPANIES_HOUSE_API_KEY=dummy ../.venv/bin/python -c \
  "from app.main import app; import json; print(json.dumps(app.openapi()))" > $S/openapi.json
python3 -c "import json; d=json.load(open('$S/openapi.json'))
for p,v in sorted(d['paths'].items()):
  if p.startswith('/v1'): print(','.join(m.upper() for m in v), p)" > $S/paths.txt
```

Settings validation fails on any other missing required env var. Add another dummy
value for it in the same way. Note the `/v1` path count and compare it with the last
run's count (kept in this skill's run log below).

## 3. Fan out three read-only Sonnet agents in parallel

Send all three in **one message**, with `model: "sonnet"` and `run_in_background: true`.
Tell every agent: read-only, write only to `$S`, use `/usr/bin/git` if `git` is
rewritten or blocked, mark anything unchecked as UNVERIFIED, and return ≤40 lines plus
a full report file.

1. **Endpoint coverage → `$S/drift-endpoints.md`.** Compare `$S/openapi.json` with every client:
   - `python/src/kyccentral/resources/`, `javascript/src/`, `elixir/lib/`;
   - the table-driven routing tests, as a cross-check.
   - Report:
     - MISSING routes;
     - STALE client URLs, checking in `backend/app/routers` whether each was removed, renamed or only hidden;
     - query/path/body parameter drift on covered routes;
     - any difference between the three clients.
   - Give it the exclusion list from root `agents.md`, so it doesn't report deliberate gaps.
2. **Backend change history → `$S/drift-backend-changes.md`.** List everything an `X-API-Key`
   caller would notice since the sync date:
   - routes added, removed or hidden (`include_in_schema`);
   - auth changes: newly key-required, session-only (`get_session_user`) or anonymous;
   - status codes: 202/jobs, `Retry-After`, 503, 403 bodies;
   - request params and response shapes of API-owned responses;
   - redirects, pagination and deprecations.

   Give commit SHA and date and current file:line for each item. Suggest the method
   that worked: run `git archive` on the backend at the pre-sync commit and at HEAD,
   generate both schemas, and diff paths, params and resolved auth dependencies.
3. **Assessment model → `$S/drift-assessment.md`.** Compare `KYCAssessment`
   (`backend/app/models/kyc.py`, which is absent from the schema because of
   `response_model=None`) and the finished `/v1/jobs/{id}` result with each client's
   typed `Assessment`. Report:
   - fields added and removed;
   - type and optionality changes;
   - enum drift: severities, risk levels and **rule statuses**, and which real backend
     values a client would mis-map;
   - the inputs behind `is_partial`;
   - differences between the clients.

## 4. Verify before planning (Opus)

Don't put a finding into the plan unseen. Check the headline claims yourself against
`$S/openapi.json` and the backend source:

- Each MISSING route: read its handler's auth dependency. A route behind
  `get_session_user` serves browser sessions only, so an API key gets 401, and it
  is **not** covered (as with `/v1/fca/*`). `get_current_user`, `get_required_user`,
  `require_signed_in_api` and `require_subscription` all accept an API key.
- Each STALE route: confirm it is absent from `paths.txt` and why. A hidden route
  (`include_in_schema=False`) falls under the "internal, not covered" rule.
- New enum values: grep the backend enum, then grep how each client maps an unknown
  value. Unknown severity/risk must rank above critical and never coerce to low.

## 5. Write the plan for approval

Group findings so each one becomes one change made in all three clients (plus the
Python `Async` twin):

1. **Breaking removals:** routes that now 404 and dead assessment fields.
2. **New endpoints.**
3. **New params** on existing endpoints.
4. **Assessment model:** fields and enum values.
5. **Behaviour/doc-only changes:** auth tightening, default changes, new error bodies.
6. **Client bugs found along the way.**

Each item needs a routing or model test in all three suites and an `## Unreleased`
CHANGELOG entry per client. Keep the compliance wording in root `CLAUDE.md` intact.

List the **decisions the user must make** separately. They are usually: partial/clean
semantics for new result scopes, whether to drop still-accepted but undocumented
params, and removal vs deprecation. Give a recommendation for each.

Propose execution following `delegate-to-cheaper-models`:

- Opus writes one exact spec, `$S/update-spec.md`, with per-language signatures.
- One Sonnet worktree agent per language, one commit per plan item. Follow the
  worktree quirks: base SHA, `/usr/bin/git`, own venv.
- Haiku handles README endpoint tables, CHANGELOG entries and a parity grep.
- Opus reviews the diffs and runs each package's full command set from its
  `agents.md`.

Present the plan and **stop for approval**.

## Run log

| Date | Backend HEAD | `/v1` paths | Notes |
|---|---|---|---|
| 2026-10-02 | — | 61 | 61/61 covered per client |
| 2026-12-04 | dd5366d97 | 60 | 7 new routes, 3 removed (hmrc-vat ×2, individual-insolvency), news/status unrouted, docs/ask hidden |

Add a row after each run.
