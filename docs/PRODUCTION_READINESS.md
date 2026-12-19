# Production readiness

Classification used throughout: **Live verified** (observed on a real Atlassian site), **Locally tested** (automated tests with platform doubles, or local browser), **Unverified** (implemented, no test against the real dependency), **Partial**, **Blocked** (external dependency), **Not implemented**.

No feature is live verified yet: no deployment or installation has been made from this repository.

| Area | Status | Evidence | Remaining |
| --- | --- | --- | --- |
| Pure engines, RC-014 values | Locally tested | `domain.test.ts`, original suites | none |
| Local mode UI | Locally tested | Playwright 2/2 | none |
| Forge build separation | Locally tested | bundle verifier | none |
| Manifest | Locally tested | `@forge/manifest` validation | `forge lint` after login |
| Installation onboarding, roles | Locally tested, unverified live | `onboarding.test.ts` | I1 to I6 |
| KVS persistence, CAS, idempotency | Locally tested, unverified live | `storage.test.ts` | contention on real KVS |
| Jira follow-up creation | Locally tested, unverified live | `jira.test.ts` | J1 to J3 |
| Reconcile by issue property | Locally tested, unverified live | `jira.test.ts` | J7 (property index and JQL timing) |
| Refresh and redaction | Locally tested, unverified live | `forge.test.ts`, `jira.test.ts` | J4, J5 |
| Jira events | Locally tested, unverified live | `events-rovo.test.ts` | J4, J6 (payload shape, delivery) |
| ATLAS Rovo actions | Locally tested, unverified live | `events-rovo.test.ts` | R1 to R4 (payload and context shape) |
| Evidence revoke, reopen | Locally tested | `integrity.test.ts` | none |
| Multi-site isolation | Locally tested, unverified live | `onboarding.test.ts` | S1 |
| Installation-link distribution | Blocked | needs owner's developer console | owner enables sharing |
| Confluence evidence links | Not implemented | | see status |
| Teamwork Graph | Not implemented | | see status |
| MCP | Partial | snippet validated, not declared | live test on development |

## Known limits

- Up to 12 active cases per project and about 230 KB per revision. History is read revision by revision; very long histories will slow the history view.
- Jira create screens with required field types other than single-line text, priority and single select are reported as unsupported in the preview.
- Events only mark cases stale; a user must refresh. This is deliberate (no background writes as the app).
- No operational logging, so diagnosing live failures relies on the error codes shown in the UI.
- Exercise data is synthetic. The product is not validated for real food-safety decisions.
