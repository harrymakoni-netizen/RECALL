# Devpost submission (copy-ready)

Review before pasting. Claims marked † depend on the live checks in [FEATURE_VERIFICATION.md](FEATURE_VERIFICATION.md); remove any that are not verified when you submit.

## Name

RECALL — Industrial Risk Intelligence for Jira

## Elevator pitch (≤200 characters)

> Every Jira task done, every kilogram found, 800 bottles still unproven. RECALL traces a contaminated lot to each shipment and blocks closure until recovery evidence is real.

(173 characters)

## Category

Apps for Specialized Industries

## Inspiration

A manufacturing recall is usually tracked as a list of tasks. When every task is ticked off, the investigation looks finished. But task completion records that work happened, not that product came back. In food and beverage, a duplicated receipt or an unrecorded production run can leave hundreds of units unaccounted for behind a green dashboard. RECALL makes Jira show that gap instead of hiding it.

## What it does

RECALL is a Forge app for Jira that runs an evidence-based recall investigation inside a Jira project.

- **Trace.** From a supplier lot, RECALL follows recorded material inputs into production runs, output lots and shipments. Runs that only shared equipment are kept separate as *under review*, never silently counted as exposed.
- **Reconcile.** A material balance compares sugar received with consumption, stock and waste. The sample opens with 80 kg unaccounted for; importing a late production record reveals Run D and shipment S4 and closes the gap.
- **Prove recovery.** Receipts earn credit only when they are distinct and independently reviewed. A duplicate receipt reference earns no credit for the second shipment.
- **Decide.** The Command Centre's closure decision puts three facts side by side: 100% of Jira tasks done, 0 kg unaccounted, and 800 bottles without distinct recovery evidence. Closure stays blocked, with one click to the unresolved evidence.
- **Act in Jira.** Coordinators preview and create real Jira follow-up issues. Status syncs back on a one-minute cadence, on focus, and through Jira issue events. A Done issue never counts as evidence.
- **Ask ATLAS.** ATLAS is a Rovo agent with eleven read-only actions that answer from the investigation's own records, cite record IDs and respect the user's Jira permissions.† The in-app ATLAS page answers the same questions deterministically on sites without Rovo.
- **Report.** A four-page executive PDF covers the decision, material balance, exposure, recovery, evidence conflicts, Jira status, review restrictions and source provenance.
- **Replay and simulate.** Replay the investigation by occurrence or capture time, and test counterfactuals such as earlier detection or production interruption in an isolated simulation that never changes the record.

## How we built it

- Atlassian Forge: Custom UI project page and issue panel, Forge resolvers, Forge KVS storage, Jira entity properties, Jira issue event trigger, Rovo agent with eleven `GET` actions.
- TypeScript throughout. Pure, deterministic engines for traceability, material balance, recovery credit, findings and readiness are shared by the UI, the resolvers and the Rovo actions, so every surface reports the same numbers.
- React and Vite for the interface, including an isometric factory view and a traceability graph.
- Storage is append-only revisions with optimistic concurrency, so two people can never overwrite each other's decisions.
- Jira calls run as the signed-in user. Project administrators configure roles in the app; there are no environment variables to set.
- Tested with Vitest and Playwright.

## Challenges

- Keeping *task done* and *evidence verified* strictly apart, in the engine, the UI, the PDF and ATLAS.
- Creating Jira issues safely: a lost network response must never produce a duplicate. Each issue carries a correlation property, so RECALL can find it again instead of retrying blindly.
- Making the app installable by anyone: per-project onboarding, role management and permission checks on every call, instead of developer-controlled configuration.

## Accomplishments

- One decision panel that shows why "100% complete" can still be unsafe to close.
- Duplicate receipts compared field by field, with recovery credit following one explicit rule.
- An AI agent that is grounded: ATLAS answers only from calculated results and cites the records.

## What we learned

Investigators trust a tool that shows its arithmetic. Every number in RECALL can be traced to source records, and every closure blocker names the record that would clear it.

## What's next

Connecting evidence to Confluence pages, measured trials with quality professionals (see the impact validation plan in the repository), and support for more industries' traceability records.

## Built with

atlassian-forge, jira, jira-cloud, forge-custom-ui, forge-kvs, forge-resolver, forge-bridge, rovo, rovo-agents, jira-rest-api, jira-events, typescript, react, vite, node.js, zod, pdf-lib, vitest, playwright

## Links to fill in

- Installation link: (from the developer console after production deploy and sharing)
- Video: (public YouTube, under five minutes)
- Repository: https://github.com/harrymakoni-netizen/RECALL (confirm visibility rules)

## Disclosure text

All data in RECALL's sample factory is synthetic. RECALL is a decision-support exercise tool; it does not certify product safety, release quarantined stock or initiate a real recall.
