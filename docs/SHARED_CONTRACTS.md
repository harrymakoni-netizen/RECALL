# Shared contracts

`src/contracts.ts` is authoritative. Changes are additive; existing fields keep their meaning.

## Engines (pure, shared by UI and backend)

- `analyze(c): Analysis`, `trace(c): Trace`, `backward(c, id): string[][]` in `src/core/analysis.ts`.
- `merge(c, file, capturedAt): Case` and `sample(index): Case` in `src/core/import.ts`. `merge` increments the revision, records the import fingerprint, returns the case unchanged on an exact retry and throws on invalid input.
- `applyCommand(c, command, actor, now): Case` in `src/core/commands.ts`. Enforces roles and appends a decision.
- `followUpDraft(c, findingId)` in `src/core/followup.ts`; insight builders in `src/core/insights.ts`.

## Commands

| Command | Who | Notes |
| --- | --- | --- |
| `import` | coordinator, investigator | Through preview then commit. |
| `root`, `tolerance` | coordinator | |
| `status` | local mode only | Rejected by the Forge backend; Jira status is read from Jira. |
| `task` | coordinator | Forge: `operationId` (UUID), optional `assignee`, required field values. |
| `relink`, `reconcile`, `release` | coordinator | Forge only. |
| `refresh` | any role | Observers get a read-only refresh. |
| `reviewEvidence` | reviewer, not the submitter | `accepted` or `rejected`, reason required. |
| `revokeEvidence` | reviewer | Returns a reviewed item to pending, reason required. |
| `requestReview` | coordinator, reviewer | Only when eligible and not stale. |
| `sign` | reviewer who submitted no evidence and did not request the review | At the requested revision. |
| `reopen` | coordinator, reviewer | Withdraws a review or reopens a closed exercise, reason required. |

Every write takes `{caseId, revision}`. A mismatch returns `STALE_REVISION`.

## Results and errors

Resolvers return `{ok:true,data}` or `{ok:false,code,message,field?}`. Codes: `FORBIDDEN`, `NOT_CONFIGURED`, `STALE_REVISION`, `INVALID_RECORD` (also used for limits), `UNCONFIRMED`, `UNAVAILABLE`. `FORBIDDEN` never reveals whether a case or issue exists.

## Workspace

`getCase` returns `Workspace {actor, cases, issueKey?, projectUrl?, setup?}`. `setup` (`SetupState`) carries readiness checks and, for project administrators, the configuration, issue types, display names and audit trail. When the project is not initialised or the user has no role, `cases` is empty and the UI shows onboarding.

## Configuration

`ProjectConfig {schema:1, projectId, projectKey, version, initialisedBy/At, updatedBy/At, defaultRole:"observer"|"none", members:{accountId:Role}, jira:{writes, issueTypeId?, issueTypeName?}}`. `configureProject` requires the current `version`.

## Resolvers

`getSetup`, `initialiseProject`, `configureProject`, `searchUsers`, `getCase`, `explainFinding`, `trace`, `taskMetadata`, `previewFollowUp`, `searchAssignees`, `loadSample`, `archiveCase`, `previewImport`, `commitImport`, `createFollowUp`, `relink`, `reconcileFollowUp`, `releaseFollowUp`, `refresh`, `reviewEvidence`, `requestReview`, `signExercise`, `reopenCase`, `updateCase`.

UI page keys: overview, factory, trace, mass, distribution, evidence, timeline, scenarios, register, settings, tasks, atlas.
