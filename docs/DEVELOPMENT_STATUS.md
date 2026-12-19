# Development status

Updated 19 December 2026. Branch `claude/forge-backend`.

## Progress checklist

- [x] Independent audit ([INDEPENDENT_AUDIT.md](INDEPENDENT_AUDIT.md))
- [x] Remove `RECALL_SITE_ID`, `RECALL_ROLES`, `RECALL_JIRA_WRITES`
- [x] In-app onboarding: initialise, permission checks, roles, issue type, writes toggle, sample factory, read-only evaluation
- [x] Separate local and Forge builds; Forge never falls back to simulation
- [x] Versioned, revision-based storage with CAS, idempotency, isolation, audit
- [x] Jira follow-ups: preview, single create, property correlation, reconcile, release, relink, refresh, redaction
- [x] Jira task completion is never evidence
- [x] Jira events: idempotent, ordered, loop-free stale signal; manual refresh kept
- [x] ATLAS Rovo agent, 11 read-only grounded actions; deterministic in-app fallback
- [x] Evidence revoke and exercise reopen
- [x] RC-014 validation and unseen-data tests
- [x] Documentation set
- [ ] `forge login`, verify installed ID, `forge lint` (owner)
- [ ] Deploy and install on two sites, run the [live checklist](INTEGRATION_TESTING.md) (owner)
- [ ] Enable sharing and test the installation link (owner, after approval)
- [ ] Confluence evidence links (P1, not implemented)
- [ ] Teamwork Graph (P2, not implemented)
- [ ] MCP module declared in manifest (P2, optional snippet only)

## Feature status

| Feature | Status |
| --- | --- |
| Local exercise (browser) | Implemented and locally tested |
| Forge project page and issue panel | Implemented but unverified (live) |
| Installation onboarding and project access | Implemented and locally tested (mocked platform) |
| Forge KVS persistence | Implemented and locally tested (mocked platform) |
| Jira follow-up creation and reconcile | Implemented and locally tested (mocked platform) |
| Jira status refresh | Implemented and locally tested (mocked platform) |
| Jira event sync | Implemented and locally tested (mocked platform) |
| ATLAS Rovo agent | Implemented and locally tested (mocked platform) |
| In-app deterministic ATLAS | Implemented and locally tested |
| Evidence revoke and reopen | Implemented and locally tested |
| Confluence integration | Not implemented |
| Teamwork Graph | Not implemented |
| MCP | Partially implemented (validated snippet, not enabled) |
| Installation-link distribution | Blocked by external dependency (owner's developer console) |

"Locally tested (mocked platform)" means the Forge and Jira APIs were simulated. None of these are live verified.

## Why Confluence, Teamwork Graph and MCP are not shipped

- **Confluence (P1):** linking evidence to Confluence pages needs Confluence read scopes. Adding product scopes for a product a judge's site may not have, days before the deadline and without a live test, risks the consent and installation flow, which is the primary goal. Today an evidence decision reason can cite a document by name, as plain text.
- **Teamwork Graph (P2):** a `graph:connector` requires an external data source and object types RECALL does not have. RECALL's internal traceability graph is not a Teamwork Graph integration and is not presented as one.
- **MCP (P2):** see [Rovo setup](ROVO_SETUP.md). Declared only after a live development test.

## Competition notes

[Devpost](https://codegeist2026.devpost.com/): category Apps for Specialized Industries, deadline 22 December 2026 12:00 PST, installation access, configuration instructions, technology summary and a public video under five minutes. Submission is the owner's action.
