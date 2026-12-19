# ATLAS in Rovo

ATLAS is a Rovo agent declared in `manifest.yml` (`rovo:agent` key `atlas`). It is installed with the app. It appears only on sites where Rovo is enabled.

## Use

Open Rovo chat, browse agents, choose **ATLAS**. Ask in a Jira project context or name the project key, for example "In project QA, why is RC-014 blocked from review?". When viewing a linked follow-up issue, ATLAS infers the case from the issue.

## Actions (all read-only, `actionVerb: GET`)

list-investigations, get-investigation-summary, generate-management-briefing, explain-finding, trace-material-lot, inspect-equipment-history, reconcile-material-balance, list-missing-evidence, inspect-recovery-status, assess-review-readiness, compare-investigation-revisions.

Each action:

1. Takes identity from the invocation's trusted principal, never from the prompt.
2. Resolves the project as that user and applies the same checks as the app: Browse permission, RECALL initialised, a RECALL role.
3. Returns facts computed by the deterministic engine (`src/core/insights.ts`) with citations to record IDs, open questions and disclosures. Record text is stripped of control characters and treated as data.

## Boundaries

ATLAS cannot write. It must not certify safety, release quarantine, approve evidence or start a recall; the prompt says so and no action exists that could. Answers are composed by Rovo from the returned facts, so wording can vary; the numbers come from the engine.

## Fallback

The in-app explanations are deterministic. On enabled Forge sites Open in Rovo starts a separate conversation via the official bridge. See [readiness](READINESS.md).

## Status

Implemented and tested with mocked invocations. The Rovo invocation payload and context shape have not been observed on a live site; see [integration testing](INTEGRATION_TESTING.md) item R1 to R4.

## MCP (optional, not enabled)

Forge offers a `rovo:mcp` module that exposes actions as MCP tools. RECALL does not declare it, to avoid putting installation at risk on sites without that feature. To experiment on a development site only, add to `modules`:

```yaml
  rovo:mcp:
    - key: recall-mcp
      name: RECALL
      tools:
        - list-investigations
        - get-investigation-summary
        - explain-finding
```

This snippet passes offline `@forge/manifest` validation but has not been deployed. Run `forge lint`, deploy to development and upgrade the installation. Remove it before a production deploy unless it has been verified live.
