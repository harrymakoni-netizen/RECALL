# Architecture

RECALL has one React Custom UI bundle, one Forge backend and a set of pure TypeScript engines that both sides share.

```
static/recall/src  React UI ──► Service interface (src/contracts.ts)
                                 ├─ local mode: src/adapters/local.ts  (browser storage, simulated Jira; dist-local only)
                                 └─ Forge mode: src/adapters/forge.ts  (@forge/bridge invoke; never falls back)
src/index.ts        resolvers ──► src/adapters/access.ts   trusted context, Jira permissions, project role
                                 src/backend/setup.ts     onboarding, roles, issue type, writes toggle
                                 src/backend/cases.ts     follow-ups, reconcile, refresh, redaction
                                 src/adapters/store.ts    Forge KVS: revisions, registry, config, audit, ledgers
                                 src/adapters/jira.ts     Jira REST v3 as the user
                                 src/core/*               pure engines: analysis, trace, mass, recovery, commands, insights
src/backend/events.ts  Jira issue events ──► sync signal only
src/backend/rovo.ts    ATLAS Rovo actions ──► same access checks ──► src/core/insights.ts
```

## Two explicit modes

The mode is fixed at build time by `vite build --mode forge`. The Forge bundle cannot contain the local adapter; `scripts/verify-forge-bundle.mjs` enforces that. Local builds write to `static/recall/dist-local`, Forge builds to `static/recall/dist` (the only path the manifest serves). A Forge bridge failure is reported as `UNAVAILABLE`; the UI never substitutes local data or simulated keys.

## Request path

1. The UI calls a resolver with `{caseId, revision}` and a command. It never sends the actor, role, project, totals or Jira status.
2. `authorize` reads the trusted Forge context (cloudId, accountId, project, issue), checks Jira permissions as the user, loads the project configuration and resolves the user's RECALL role. Unknown or uninitialised means no case data.
3. The command runs through the pure `applyCommand`, which enforces role rules and produces revision n+1.
4. `commit` writes revision n+1 with `FAIL_IF_EXISTS`. A concurrent writer gets `STALE_REVISION`.
5. Responses carry the caller's redacted view: tasks for issues the caller cannot browse are hidden.

## Persistence (Forge KVS)

All keys are prefixed `s:{cloudId}:p:{projectId}` so installations and projects are isolated.

| Key | Purpose |
| --- | --- |
| `…:c:{case}:rev:{n}` | Immutable revision. Created once with `FAIL_IF_EXISTS`. |
| `…:c:{case}:head` | Hint for the latest revision. Readers roll forward past it, so a lost hint is harmless. |
| `…:c:{case}:preview:{uuid}` | Staged import, bound to actor and revision, ten-minute TTL. |
| `…:c:{case}:signal` | Latest Jira event time for the case. Monotonic. |
| `…:case:{id}` | Registry entry (title, created, archived). |
| `…:config:rev:{n}` | Versioned project configuration. |
| `…:audit:{time}:{uuid}` | Configuration and archive audit entries. |
| `…:op:{operationId}` | Idempotency ledger for imports, seven-day TTL. |
| `s:{cloudId}:issue:{issueId}` | Issue to case link, used by events and the issue panel. |

Limits: 12 active and 60 total cases per project; 230,000 bytes per revision (KVS allows 240 KiB).

## Jira follow-ups

Preview, then reserve (CAS commit), then a single POST carrying a `recall-link` issue property with the operation ID, then link by immutable issue ID. A lost response is reconciled by JQL on the indexed property. A reservation is released only after two minutes and a confirmed absence. Completing a Jira task never counts as evidence.

## Events

`avi:jira:updated/assigned/deleted:issue` (with `ignoreSelf`). The handler only writes a monotonic signal for linked issues: no Jira calls, no case revisions, so it cannot loop and out-of-order or duplicate events are harmless. The next view compares the signal with `lastSync` and marks the case stale, which blocks edits until a user-scoped refresh. Manual refresh remains available.

## ATLAS

In the app, ATLAS answers come from `src/core/atlas.ts` and are labelled deterministic. The Rovo agent calls read-only actions that apply the same `authorize` checks and return grounded facts from `src/core/insights.ts`, with citations and disclosures. Rovo composes the wording. Neither path writes.

## Domain engines

Analysis rebuilds the graph and both ledgers for the selected root lot. Traversal tracks node and exposure class separately. The first accepted distinct receipt earns credit up to its shipment size; an unresolved duplicate keeps both sources. Readiness enables a review request only. Signing requires an independent reviewer at the requested revision. Revocation and reopening append decisions and never erase them.

See [shared contracts](SHARED_CONTRACTS.md), [imports](IMPORTS.md), [security](SECURITY_AND_PERMISSIONS.md) and the [backend handoff](BACKEND_HANDOFF.md).
