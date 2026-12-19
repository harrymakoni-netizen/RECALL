# Installing RECALL (judges)

About ten minutes. You need a Jira Cloud site where you are a site or Jira administrator.

1. Open the installation link supplied with the submission. Choose your site and approve the requested access (read and create Jira issues, read users, app storage).
2. Create or pick a Jira project you administer. A new Scrum or Kanban project works.
3. Open the project. In the project sidebar choose **RECALL**.
4. Select **Initialise RECALL for** followed by your project key. You become the coordinator.
5. Select **Load sample factory**. Case RC-014 opens with synthetic data.
6. Follow the four-minute exercise in the README. Everything except Jira issue creation works now.
7. Optional, to create real Jira follow-ups: open **Settings & Data**, and under **Project access** choose an issue type such as Task, tick **Allow coordinators to create Jira follow-up issues**, then **Save settings**. Then open **Jira Tasks**, preview a follow-up and create it. It appears as an ordinary issue in your project.
8. Optional, to try independent review: in **Project access** add a second user as reviewer. Reviews and sign-off require a different person from the one who requested them.
9. Optional, ATLAS in Rovo (sites with Rovo only): open Rovo chat, choose the **ATLAS** agent and ask "Why is the investigation blocked from review?".

Read-only evaluation: other project members see RECALL as observers by default. An administrator can switch the default to no access in Project access.

All data is synthetic. RECALL never certifies safety, releases stock or starts a real recall. To remove it, uninstall from **Apps → Manage apps**. Jira issues it created stay in your project.
