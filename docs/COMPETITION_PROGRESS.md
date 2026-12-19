# Competition progress

Final sprint for Codegeist 2026. Deadline 22 December 2026, 22:00 CAT. Branch `claude/forge-backend`.

## Inherited

| Source | Work |
| --- | --- |
| Earlier backend sprint | Installation-aware Forge backend, onboarding, CAS storage, Jira follow-ups with reconcile, event signal, 11-action ATLAS Rovo agent, evidence revoke, 150 tests, documentation set |
| Astra (`astra/final-sprint`, d89f911) | Registered app ID `578f684b…`, TypeScript emit fix (`noEmit:false`, `outDir .tsbuild`), scoped prosemirror-view override, background Jira refresh (minute cadence, focus, 20 s cooldown), Rovo launch via `@forge/bridge` `rovo.open`, PDF report (pdf-lib), first contradiction banner and receipt cards, plural fixes, `docs/READINESS.md`, 6 tests |

Astra's branch was merged unchanged except for package files, where Astra's scoped override replaced the broader one from `b95b1d6`.

## Log

| Date | Change | Verified by |
| --- | --- | --- |
| 20 Dec | Merge Astra checkpoint (`728edb3`) | 156 tests, typecheck, `build:forge`, app ID check |
| 20 Dec | Closure decision panel on Command Centre: Jira completion, material balance, distinct recovery evidence, calculated headline, direct action to the unresolved evidence | Screenshot, e2e |
| 20 Dec | Side-by-side duplicate receipt comparison with credit per engine rule, conflict, required action, review button | Screenshot, e2e |
| 20 Dec | Traceability graph fits height so late-discovered runs are visible | Screenshot |
| 20 Dec | Percent shown to one decimal, truncated (91.8%); `plural()` helper; plural fixes in graph, register footer, decision text | Unit test |
| 20 Dec | Visible Jira freshness label ("Jira checked n min ago"), stale notice offers Refresh from Jira | Typecheck, manual |
| 20 Dec | ATLAS questions phrased from calculated values (Run B under review, outstanding bottles, review blocked, duplicate receipt); Rovo panel offers the same questions as prompts | Unit test |

| 20 Dec | Executive PDF: decision callout, 91.8%, equipment relationships, per-receipt duplicate table, review restrictions, source provenance with "cited by"; example `media/RC-014-example-report.pdf` | Rendered pages inspected |
| 20 Dec | Guided evaluation: ten live steps on the Command Centre and in Exercise guide | `guide.test.ts`, screenshots |
| 20 Dec | Scenarios: prevented-run material counted as retained stock; no default cost, exposure only from user-entered cost | `extras.test.ts`, screenshot |
| 20 Dec | Competition documents: demo script, shot list, recording guide, Devpost copy, feature verification, bonus eligibility, release checklist, impact validation | Review |

## Open

See [final release checklist](FINAL_RELEASE_CHECKLIST.md).

### Development deploy (owner)
- Sprint build deployed to development. `forge install list`: recall-industrial.atlassian.net, Jira, development, Up-to-date.
- `forge lint`: No issues found.
- Live checks of the new features (decision panel, receipt comparison, freshness, Rovo, PDF, guide) pending owner report.
