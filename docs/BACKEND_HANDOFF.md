# Backend handoff

For the frontend developer and anyone continuing backend work.

## Ownership

Backend: `manifest.yml`, `src/index.ts`, `src/adapters/{access,forge,jira,store}.ts`, `src/backend/*`, `src/core/{followup,insights}.ts`, `scripts/verify-forge-bundle.mjs` and the Forge test suites. Frontend: everything under `static/recall/src` except `Admin.tsx` and `admin.css`, which are the onboarding and project access screens added for Forge mode. They use the shared styles and can be restyled freely.

## What changed for the UI

- `Workspace.setup` drives onboarding. `main.tsx` shows `Onboarding` when the project is not ready or the user has no role.
- Settings shows `ProjectAccess` (roles, default role, issue type, Jira writes) and `ArchiveCase` in Forge mode.
- In Forge mode the task form is `ForgeTaskForm`: server-built preview sections, required fields, assignee search, and reconcile, release or relink for existing tasks.
- Task rows show `status` and the assignee from Jira.
- The evidence drawer offers "Revoke … decision" to reviewers for reviewed items.

## Rules to keep

- Never send actor, role, totals or Jira status from the client.
- Never add a fallback from Forge mode to the local adapter.
- Keep `npm run build:forge` as the only way to produce `static/recall/dist`.
- Decisions must not contain issue keys; tasks are redacted per user.
- Jira task completion is not evidence.

## Next backend steps

1. Live verification (see [integration testing](INTEGRATION_TESTING.md)).
2. Pagination of case history once cases exceed a few hundred revisions.
3. Confluence evidence links and Teamwork Graph are not implemented; see [development status](DEVELOPMENT_STATUS.md).
