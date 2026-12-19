# Feature verification

Classification: **Live verified** (observed on `recall-industrial.atlassian.net`, reported by the owner), **Locally tested** (automated tests, with Forge and Jira simulated where noted, or local browser), **Unverified** (implemented, not yet observed live), **Partial**, **Blocked**, **Not implemented**.

Live results below come from the owner's reports. The sprint build has been deployed to development: `forge install list` shows one installation on recall-industrial.atlassian.net (Jira, development, Up-to-date). The new UI features stay "Locally tested" until the owner confirms each one on the site.

| Feature | Status | Evidence | Live check to run |
| --- | --- | --- | --- |
| Install on development site, project RCL | Live verified | Owner report | — |
| Project onboarding, roles, sample load | Live verified (owner's site); locally tested (mocked) | `onboarding.test.ts` | Second site, second user |
| RC-014 values: 0 kg, 7,800 direct, 2,000 under review, 9,800, 9,000 verified, 800 outstanding | Live verified | Owner report; `domain.test.ts` | Re-check after deploy, read-only |
| Real Jira follow-up RCL-1 created and linked | Live verified | Owner report; `jira.test.ts` | — |
| Manual Jira refresh (RCL-1 Done) | Live verified | Owner report | — |
| Background refresh (minute, focus) | Unverified | `readiness.test.ts` (scheduler) | Move a linked issue to In Progress; RECALL updates within about a minute without reload |
| Jira event trigger marks case stale | Unverified | `events-rovo.test.ts` (mocked) | Edit RCL-1 while RECALL is closed; reopen shows "Jira changed" |
| Freshness label "Jira checked n min ago" | Locally tested | Typecheck, screenshot (local shows "Updated") | Visible in Forge with linked tasks |
| Closure decision panel | Locally tested | e2e, screenshots | Matches live RC-014 values |
| Duplicate receipt comparison | Locally tested | e2e, screenshots | Matches live RC-014 |
| Guided evaluation | Locally tested | `guide.test.ts`, screenshots | Works inside Jira iframe (sessionStorage) |
| Executive PDF | Locally tested | `readiness.test.ts`, rendered pages (`media/RC-014-example-report.pdf`) | Download permitted inside Jira |
| Traceability graph fit, plural and percent fixes | Locally tested | Unit test, screenshots | — |
| Scenarios: retained stock, no default cost | Locally tested | `extras.test.ts` | — |
| ATLAS in-app (deterministic) | Locally tested | `extras.test.ts`, screenshots | — |
| ATLAS Rovo agent and 11 actions | Unverified | Manifest validation, `events-rovo.test.ts` (mocked invocation) | Rovo Chat → ATLAS → "Why is review blocked for RC-014 in RCL?" returns cited answer; observer is refused |
| "Open in Rovo" and question chips | Unverified | `readiness.test.ts` (mocked bridge) | Button opens the Rovo sidebar with ATLAS |
| Independent install from link | Blocked | Needs production deploy and sharing (owner) | Install on a second site from the link |
| Production environment | Blocked | Owner authorisation required | — |
| Confluence context | Not implemented | See [BONUS_ELIGIBILITY.md](BONUS_ELIGIBILITY.md) | — |
| Teamwork Graph | Not implemented | See [BONUS_ELIGIBILITY.md](BONUS_ELIGIBILITY.md) | — |
| MCP (`rovo:mcp`) | Partial | Snippet validated offline, not in manifest | — |

## Automated results at commit time

- `npm audit`: 0 vulnerabilities (scoped `prosemirror-view` override).
- `npm test`: 162 tests, 14 files (Forge and Jira simulated where applicable).
- `npm run typecheck`: clean.
- `npm run build`, `npm run build:forge`: pass; bundle verifier confirms no local simulation in the Forge build.
- `npm run e2e`: 2/2 (local mode, Chromium).
- `forge lint`: "No issues found" (owner's machine, after the sprint deploy).
