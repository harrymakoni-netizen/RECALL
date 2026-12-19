# Demo recording guide

## Before recording

1. Deploy the final build to development and confirm the live checks in [FEATURE_VERIFICATION.md](FEATURE_VERIFICATION.md). Record only features marked verified.
2. Prepare two browser profiles:
   - **Live:** signed in to `recall-industrial.atlassian.net`, project RCL, RC-014 open. Do not import or edit anything in RC-014.
   - **Fresh copy:** local build (`npm ci && npm run dev`, open http://localhost:3000) at revision 1, or a second test project on the site with the sample loaded.
3. In the fresh copy, clear the guided-evaluation progress by opening a new tab (it is per tab), so the strip starts at step 3.
4. Close notifications, chat and other tabs. Hide bookmarks. Use 1920×1080, 100% zoom.
5. Turn off desktop notifications and set the system to Do Not Disturb.

## Recording

- Use a screen recorder that captures a single window (OBS, or the built-in recorder on your OS). 30 fps is enough.
- Record narration separately or with a good headset; read [DEMO_SCRIPT.md](DEMO_SCRIPT.md).
- Move the cursor slowly and pause on each number you mention.
- Record each section separately and join them; this keeps retakes cheap.

## Editing

- Target 3:45, hard limit under 5:00 (competition rule).
- Add the end card: "RECALL · Industrial Risk Intelligence for Jira · All data synthetic".
- Do not add music over narration.
- Do not show account names, email addresses or API tokens on screen. Blur the Atlassian account avatar if it shows your name.
- Do not attribute the product to any person, team or organisation in the video.

## Upload

- YouTube, visibility **Public** (competition requirement), title "RECALL — Industrial Risk Intelligence for Jira (Codegeist 2026)".
- Paste the link into the Devpost form.

## What not to show

- Any simulated Rovo answer presented as live.
- Financial estimates from Scenarios (they require a user-entered cost and are hypothetical).
- Imports into the live RC-014.
