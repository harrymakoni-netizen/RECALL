# Installation onboarding

Each Jira project is set up independently inside the app. There are no environment variables and no developer involvement.

## States

| State | Who sees what |
| --- | --- |
| Not initialised | Anyone who can browse the project sees the installation checks. Jira project administrators see **Initialise RECALL**. No cases are listed. |
| Ready, no role | Users with no RECALL role (default role "none") see a request-access message and no data. |
| Ready | Users see the workspace for their role. |

## Checks shown

Trusted site context, Browse project, RECALL initialised, Your RECALL role, Create issues, and Jira follow-up creation (issue type exists and the create screen is supported).

## Initialisation

Only a user with Jira's **Administer Projects** permission on that project can initialise. It creates configuration version 1: the administrator as coordinator, default role observer, Jira writes off. If two administrators initialise at the same time, one configuration wins and both see it.

## Project access (Settings & Data)

Administrators can:

- Add members by searching Jira users; only users who can browse the project can be added. Roles: coordinator, investigator, reviewer, observer. At least one coordinator must remain. Up to 100 members.
- Set the default role for other project members: observer (read-only evaluation) or none.
- Choose the issue type for follow-ups (non-subtask types only).
- Turn Jira writes on or off. Turning them on requires a valid issue type.

Each save must name the version it edits; a stale save is rejected. Every change is recorded in the settings history with who and when.

## Permissions are re-checked every call

RECALL roles never grant Jira access. Each request re-checks the user's Jira permissions: losing Browse removes access immediately, and creating issues also needs Jira's Create Issues (and Assign Issues to set an assignee).

## Sample factory and archive

Coordinators load synthetic samples (up to 12 active cases). Coordinators or administrators archive a case by typing its ID; archiving hides it and never touches Jira issues.
