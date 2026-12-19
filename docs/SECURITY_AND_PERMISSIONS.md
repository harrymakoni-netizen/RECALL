# Security and permissions

## Identity and tenancy

- Identity comes only from the Forge invocation context (`accountId`, `cloudId`, project, issue). Client payloads cannot name an actor, role, project or site; schemas are strict and reject extra fields.
- Every stored key starts with `s:{cloudId}:p:{projectId}`. Key parts are validated against a safe character set. Two sites with the same project ID never share data (tested).

## Authorisation, every call

1. Jira **Browse Projects** for the project, checked as the user.
2. RECALL configuration for the project, and the user's RECALL role (explicit member, else the project's default role). No role means no case data.
3. For the issue panel, the issue must be visible to the user and belong to the project; the panel is read-only.
4. For follow-up creation: coordinator role, project Jira writes enabled, Jira **Create Issues**, and **Assign Issues** if an assignee is chosen.
5. Configuration changes: Jira **Administer Projects**.

A RECALL role never grants Jira access. Removing a user's Jira permission removes RECALL access on the next call.

## Role rules (enforced in `applyCommand`)

Observers cannot write. Reviewers cannot review evidence they submitted. Signing needs a reviewer who neither submitted evidence nor requested the review. Every change needs the current revision.

## Data exposure

- Tasks linked to issues the user cannot see are returned without key, summary or status.
- Decisions record finding IDs, never issue keys.
- `FORBIDDEN` does not distinguish "does not exist" from "not allowed".
- ATLAS returns only what the app would show the same user.

## Secrets and logging

- No secrets exist in the app: Jira calls use `asUser()` with the platform's token. No egress hosts, no environment variables, no API keys.
- The frontend bundle contains no credentials; `build:forge` verifies it contains no simulation code.
- The backend writes no logs at all, so no case content, prompts, Jira payloads or tokens reach Forge logs. Unexpected errors reach the UI as a generic message; only Jira's own validation message is shown, to the coordinator who submitted a rejected follow-up.

## Untrusted input

- Imports: strict schema, 100 KB and 200 record limits, identity and relationship checks, preview bound to actor and revision.
- Jira required fields: only supported field types, values validated against Jira's allowed options.
- Record text passed to Rovo is stripped of control characters, and the agent prompt treats it as data.

## Scopes

`storage:app`, `read:jira-work`, `write:jira-work`, `read:jira-user`. Each is used: KVS; permissions, issues and metadata; issue creation; user search and display names. No Confluence, admin or offline scopes.

## Safety boundaries

RECALL is a decision-support exercise on synthetic data. It cannot certify safety, release quarantine, initiate a recall or delete Jira issues. Archive never touches Jira.
