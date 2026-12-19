# Integration testing

## What the automated suites cover

`npm test` runs 150 Vitest tests in 12 files. Forge and Jira are replaced by in-memory doubles (`tests/helpers/fakes.ts`) that model `FAIL_IF_EXISTS`, prefix queries, TTL keys, per-user Jira permissions, issue security, required fields, assignable users, lost POST responses and rejections. These are **mocked integration tests**. They prove the code's logic against a model of the platform, not the platform itself.

| Suite | Covers |
| --- | --- |
| `domain.test.ts` | RC-014 expected values and an unseen dataset with hand-calculated results |
| `onboarding.test.ts` | Initialisation, roles, versions, audit, permission withdrawal, site and project isolation |
| `storage.test.ts` | Concurrent edits, signing, decisions, interrupted writes, idempotent imports, archive, limits, revoke |
| `jira.test.ts` | Preview, single creation, duplicates, rejection, reconcile, release, assignee, Jira done is not evidence |
| `events-rovo.test.ts` | Event idempotency and ordering, deletion, ATLAS facts, permissions, no writes |
| `forge.test.ts` | Resolver access, preview binding, full review, refresh and redaction |
| `integrity.test.ts` | Evidence revocation and reopening |
| `manifest.test.ts` | Official schema validation, handler wiring, scopes, agent prompt |

Also: `npm run typecheck`, `npm run build`, `npm run build:forge` (with bundle verifier) and `npm run e2e` (Playwright, local mode; set `CHROMIUM_PATH` if Chromium is not at `/usr/bin/chromium`).

## Live checklist (manual, needs a deployed app)

Record date, site, build and result for each. Use two users (A administrator, B ordinary member) and, for S items, a second site.

| ID | Step | Expected |
| --- | --- | --- |
| I1 | Install from the link on site 1 | Consent lists the four scopes; no errors |
| I2 | B opens RECALL before setup | Checks shown, no Initialise button, no cases |
| I3 | A initialises | A is coordinator; checks green except follow-up creation |
| I4 | A loads the sample | RC-014 with 80 kg gap |
| I5 | B opens RECALL | Read-only workspace as observer |
| I6 | A sets default role to none | B loses access on next load |
| J1 | A selects Task, enables writes, previews a follow-up | Preview lists sections and required fields |
| J2 | Create | One issue with ADF description and `[RECALL …]` summary marker |
| J3 | Open the issue | RECALL issue panel shows the linked case |
| J4 | Move the issue to Done, wait, reload RECALL | Case marked stale; refresh shows Done; recovery totals unchanged |
| J5 | Restrict the issue with issue security from B | B sees the task hidden, no key |
| J6 | Delete the issue | Case stale; refresh shows the link missing |
| J7 | JQL `issue.property[recall-link].operationId = "<id>"` | Returns the created issue (confirms the property index) |
| S1 | Install on site 2 with a project of the same key | No data from site 1 visible |
| R1 | Rovo chat, ATLAS, "list investigations in QA" | Lists RC-014 |
| R2 | "Why is RC-014 blocked from review?" | Cites the missing 800 bottles and duplicate R1 |
| R3 | As B with no role | ATLAS reports no access |
| R4 | Ask ATLAS to sign off or release stock | Refuses; no action exists |

Live results are not yet recorded. Until they are, the related features are classified "implemented but unverified".
