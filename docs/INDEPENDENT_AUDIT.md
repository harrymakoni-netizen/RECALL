# Independent audit

Audit date 19 December 2026, of the branch as received (commit before `db790d0`). Scope: Forge manifest, resolvers, adapters, persistence, Jira integration, pure engines, build, tests and documentation. The engines were re-derived by hand against the RC-014 specification rather than trusted from existing tests.

Severity: **Critical** blocks the product goal (judges installing it themselves). **High** risks data loss, wrong decisions or a stuck app. **Medium** is a security, integrity or correctness defect with limited blast radius. **Low** is hygiene.

Status values: **Fixed** (corrected and covered by a test or a build check), **Documented** (accepted limitation, written down), **Open** (needs action outside this repository).

## Baseline

Node 22, `npm ci`, then: 78 Vitest tests passed, `tsc --noEmit` clean, local and Forge builds succeeded, Playwright 2/2 passed. `forge lint` could not run (requires `forge login`). The manifest passed offline schema validation with `@forge/manifest` 13.11.0.

Engine probe on RC-014 matched every expected value: base gap 80,000 g; direct runs A and C 7,000 units, indirect run B 2,000; after the late record gap 0 and direct 7,800, total tracked 9,800; after receipts 9,000 accepted and 800 outstanding; after resolution eligible; after the consumption correction a −10,000 g discrepancy blocks readiness. No engine arithmetic defect was found.

## Findings

### A-01 · Critical · Installation gated by developer environment variables

- **Where:** `src/index.ts` `context()` and `roleFor()`; `docs/BACKEND_HANDOFF.md`.
- **What:** every resolver compared the request's `cloudId` with `RECALL_SITE_ID` and looked up roles in a `RECALL_ROLES` JSON variable. Jira writes required `RECALL_JIRA_WRITES` to equal the project ID.
- **Consequence:** a judge installing from a link gets a site ID mismatch and every call fails. Only the developer's own site could ever work, and only after the developer edited variables and redeployed.
- **Correction:** removed all three variables. Configuration is now per installation and per project in Forge storage (`src/backend/setup.ts`): a Jira project administrator initialises RECALL, assigns roles, chooses an issue type and enables writes in the app. Keys are scoped by `cloudId` and project ID (`src/adapters/store.ts`).
- **Verification:** `tests/onboarding.test.ts` (12 tests), including two sites sharing a numeric project ID, default-deny for unknown users and non-admin refusal. `tests/manifest.test.ts` asserts no `process.env` access in `src`.
- **Status:** Fixed (mocked). Live install on two sites: Open.

### A-02 · High · Project lease could block edits and be deleted by the wrong holder

- **Where:** `src/adapters/store.ts` `withLease()` (original).
- **What:** writes took a 90-second project-wide lease key with `FAIL_IF_EXISTS`. A crashed invocation left the lease until expiry. Release deleted the key unconditionally, so a slow holder could delete a lease another request had since taken. Contention surfaced as `UNAVAILABLE`, which tells the user to retry blindly.
- **Consequence:** up to 90 seconds of failed edits after any crash; two concurrent writers possible after a lease was wrongly deleted; lost updates.
- **Correction:** replaced the lease with immutable, append-only revisions. A commit writes `…:rev:{n+1}` with `FAIL_IF_EXISTS`; exactly one writer can create a given revision. Losers get `STALE_REVISION` and reload. A head key is only a hint; readers roll forward to the true latest revision.
- **Verification:** `tests/storage.test.ts`: simultaneous edits, simultaneous signing, simultaneous evidence decisions, corrupt head hint, crash between revision and hint.
- **Status:** Fixed (mocked KVS models `FAIL_IF_EXISTS`). Behaviour under real KVS contention: Open.

### A-03 · High · Follow-up creation could duplicate or silently lose Jira issues

- **Where:** `src/index.ts` `createFollowUp` (original), `src/adapters/jira.ts`.
- **What:** a timeout after POST left an "unconfirmed" task whose only recovery was a manual relink by key. There was no correlation from the Jira issue back to the operation, so a lost response could not be found reliably, and nothing prevented a second creation attempt from another tab.
- **Consequence:** duplicate recall follow-ups in Jira, or a case that shows no task although one exists.
- **Correction:** the client generates an operation ID. The server previews the issue, then reserves the finding with a CAS commit (one reservation per revision), then POSTs once with an issue entity property `recall-link` holding the operation ID, indexed by `jira:entityProperty`. A lost response is reconciled by JQL on that property, or by the summary marker. A reservation can be released only after 2 minutes and a confirmed absence. Jira rejections remove the reservation.
- **Verification:** `tests/jira.test.ts` (11 tests): lost response then reconcile, concurrent creations, rejection, release timing, relink validation, missing type, required fields, assignee.
- **Status:** Fixed (mocked Jira). Live creation and JQL property search: Open.

### A-04 · Medium · Local simulation code shipped in the Forge bundle

- **Where:** `static/recall/src/main.tsx`, `vite.config.ts`.
- **What:** the Forge bundle included the browser-storage adapter and simulated `SIM-` issue keys. Both builds wrote to the same directory, so deploying after `npm run build` would ship the local build.
- **Consequence:** production could run on browser storage with fake Jira keys and no error.
- **Correction:** adapter selection is a compile-time branch on `import.meta.env.MODE`; the local adapter is eliminated from Forge builds. Local builds write to `static/recall/dist-local`; only Forge builds write to `static/recall/dist`. `scripts/verify-forge-bundle.mjs` fails the Forge build if local storage keys or `SIM-` appear. The Forge adapter wraps bridge failures as `UNAVAILABLE` and never falls back.
- **Verification:** `npm run build:forge` runs the verifier; `tests/forge.test.ts` checks the bridge client does not fall back.
- **Status:** Fixed.

### A-05 · Medium · Decision trail leaked Jira issue keys

- **Where:** `src/backend/cases.ts` `linkCreated` (found during this work).
- **What:** the "Jira task linked" decision reason contained the issue key. Decisions are shown to every project member, including users who cannot see that issue.
- **Consequence:** disclosure of issue existence and key under issue security.
- **Correction:** the reason records the finding ID only. Task rows are redacted per user by `inspectTasks`.
- **Verification:** `tests/jira.test.ts` hidden-issue test.
- **Status:** Fixed.

### A-06 · Medium · Commands returned the stored snapshot rather than the caller's view

- **Where:** `src/index.ts` command handlers.
- **What:** relink, reconcile and release returned the persisted case, including task keys for issues the caller cannot browse.
- **Consequence:** same as A-05 through a different path.
- **Correction:** these handlers return `inspectTasks(...)`, the per-user redacted view.
- **Verification:** `tests/jira.test.ts`.
- **Status:** Fixed.

### A-07 · Medium · Task completion could be read as verification

- **Where:** `src/core/commands.ts`, Jira refresh.
- **What:** the engine already separated task status from evidence. The risk was in the new Jira sync: a "Done" Jira status must not add recovery credit.
- **Correction:** refresh stores Jira status only on the task; evidence credit comes only from reviewed evidence. A task reopened in Jira marks the case stale, blocks edits until refresh, and then fails the "Jira tasks" readiness check.
- **Verification:** `tests/jira.test.ts` "keeps review blocked when every Jira task is done but 800 bottles lack distinct evidence" and "reopens readiness when a completed Jira task is reopened".
- **Status:** Fixed.

### A-08 · Medium · No way to withdraw a reviewed evidence decision or reopen a closed exercise

- **Where:** `src/core/commands.ts`.
- **What:** an accepted item could not be revoked, and a signed exercise could not be reopened, except by importing a correction.
- **Consequence:** a reviewer who discovers an error cannot record it, so the case continues to show an invalid basis.
- **Correction:** added `reopen` (coordinator or reviewer, reason required) and `revokeEvidence` (reviewer only, reason required). Both append decisions; neither erases history. Revocation returns readiness to false and withdraws a pending review.
- **Verification:** `tests/integrity.test.ts`, `tests/storage.test.ts`, `tests/commands.test.ts`.
- **Status:** Fixed.

### A-09 · Low · Vite development host for an unrelated site

- **Where:** `vite.config.ts` `server.allowedHosts`.
- **What:** included a third-party preview host.
- **Correction:** removed.
- **Status:** Fixed.

### A-10 · Low · Case index lost-update risk

- **Where:** original `p:{projectId}:index` single key.
- **What:** creating two cases at once could overwrite each other's index entry.
- **Correction:** one registry key per case (`…:case:{id}`), listed by prefix query. Case IDs are claimed by creating revision 1 with `FAIL_IF_EXISTS`.
- **Verification:** `tests/storage.test.ts` concurrent sample loads.
- **Status:** Fixed.

### A-11 · Low · Tasks stored only the issue key

- **What:** issue keys change when an issue moves project. Links by key break silently.
- **Correction:** tasks store the immutable issue ID; the key is re-read on refresh. Events are indexed by issue ID.
- **Status:** Fixed.

### A-12 · Low · Documentation claimed capabilities by intent

- **What:** README and handoff described Rovo, events and multi-site as future work but the handoff's configuration steps no longer apply.
- **Correction:** documentation rewritten; every feature now carries one of the status labels in `DEVELOPMENT_STATUS.md`.
- **Status:** Fixed.

### A-13 · Low · Upstream advisory in a transitive dependency

- **Where:** `@forge/bridge` 7.5.1 → `@atlaskit/editor-prosemirror` (pins `prosemirror-view` 1.41.5; its latest 9.1.0 pins 1.41.9) → `prosemirror-view`. Advisory GHSA-c8x8-7fp4-3x9w, paste-handling XSS, fixed in 1.42.3.
- **Consequence:** none observed for RECALL: it renders no rich-text editor and the Forge bundle contains no ProseMirror code.
- **Correction:** a scoped npm override, `"@atlaskit/editor-prosemirror": {"prosemirror-view": "1.42.3"}`, resolving every copy to the first patched release, 1.42.3. `npm audit fix --force` was not used.
- **Verification:** `npm audit` reports 0 vulnerabilities; 150 tests, typecheck and `build:forge` pass; no ProseMirror code in `static/recall/dist`.
- **Status:** Fixed. Remove the override once `@forge/bridge` ships a patched dependency.

## Not verified by this audit

- Anything requiring a live Atlassian site: installation consent, scopes, real KVS, Jira REST behaviour, events delivery, Rovo invocation and payload shape. These are classified as unverified in `PRODUCTION_READINESS.md`.
- `forge lint` (needs login).
