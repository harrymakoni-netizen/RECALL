# Bonus eligibility

The exact bonus prizes and their rules are on the Codegeist 2026 Devpost rules page. They could not be read from this development environment, so check each claim below against the current rules before entering. Claim a bonus only for integrations verified on a live site.

## Rovo (agents and actions)

- **Implemented:** `rovo:agent` ATLAS with eleven read-only `action` modules (`actionVerb: GET`) in `manifest.yml`, handlers in `src/backend/rovo.ts`, launch from the app with `@forge/bridge` `rovo.open`.
- **Grounding:** actions return facts computed by the same engines as the app, with record citations and disclosures; identity comes from the invocation principal; Jira permissions and RECALL roles are enforced.
- **Verified:** mocked invocation tests and manifest schema validation only.
- **To claim:** run the Rovo checks in [FEATURE_VERIFICATION.md](FEATURE_VERIFICATION.md) on the live site and capture a screenshot of a cited ATLAS answer.

## Teamwork Graph

- **Not implemented.** Teamwork Graph connectors (`graph:connector`) ingest objects from an external system. RECALL's records already live in Forge storage inside Jira, and there was no external source to connect within the deadline.
- RECALL's internal traceability graph is **not** Atlassian Teamwork Graph and is not presented as such.
- Do not claim this bonus.

## MCP

- **Partial.** A `rovo:mcp` module exposing three ATLAS actions passes offline manifest validation (snippet in [ROVO_SETUP.md](ROVO_SETUP.md)) but is not in the shipped manifest, so judge installations do not depend on it.
- Do not claim unless it is added, deployed, and called from an MCP client on a live site.

## Confluence

- **Not implemented.** Linking evidence to Confluence pages would add Confluence scopes, which risks the consent flow on Jira-only judge sites. Evidence decisions can cite a document by name as text.
- Do not claim this bonus.

## Forge platform features used (for the "How we built it" section)

Custom UI (`jira:projectPage`, `jira:issuePanel`), resolvers, Forge KVS, `jira:entityProperty`, `trigger` on Jira issue events, `rovo:agent`, `action`, `@forge/bridge` (`invoke`, `rovo`).
