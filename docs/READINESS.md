# Existing development installation · release notes

The cloud branch starts from 62aafde. The Windows checkout contains the registered application and deployment fixes. This cloud checkout retains the all-zero source placeholder. **Never deploy the placeholder or register again.** The owner's reported installation and RCL-1 state were not independently queried. Local RC-014 exports show synthetic tasks, not the site's revision 6.

## Integrate safely in PowerShell

Download RECALL-readiness.bundle into Downloads. Review local config, including any already staged changes. Do not commit secret values. Use the existing deployment checkout, not a fresh clone. Stage only reviewed changes and make the checkpoint before integrating. Keep local changes to the manifest, existing app ID, ignore rules, scripts and TypeScript settings. The cloud config checkpoint b9ea0b8 only removes compiler noEmit (the check script still uses --noEmit) and ignores local files. It is deliberately excluded below.

```powershell
Set-Location C:\Users\DELL\recall-forge
git status --short --branch
git diff HEAD -- manifest.yml tsconfig.json .gitignore package.json package-lock.json
git diff --cached
git add -p -- manifest.yml tsconfig.json .gitignore package.json package-lock.json
git diff --cached --check
git diff --cached
git commit -m "Checkpoint verified Windows development deployment configuration"
git status --short
```

Proceed from a clean checkpoint. Preserve any other edits in their own reviewed checkpoint. If there is nothing to commit, verify that the registered ID and packaging fix are already present. The following creates an integration branch without moving the original branch.

```powershell
$bundle = "$HOME\Downloads\RECALL-readiness.bundle"
git bundle verify $bundle
git fetch $bundle refs/heads/readiness/recall:refs/remotes/readiness/recall
git switch -c readiness/registered-development
git cherry-pick b9ea0b8..refs/remotes/readiness/recall
git status --short
```

Stop on a conflict. Merge the existing package scripts and dependencies with the scoped override and pdf-lib. Regenerate the lock using npm install --package-lock-only if necessary, inspect, stage the resolved files and use git cherry-pick --continue. Do not copy the cloud manifest. Confirm the app ID still matches the installed app and the compiler allows emission. Windows needs a Playwright browser. Use an installed Chrome path or point CHROMIUM_PATH at Playwright Chromium.

```powershell
$ErrorActionPreference = 'Stop'
function Invoke-Checked([scriptblock]$Step) {
  & $Step
  if ($LASTEXITCODE -ne 0) { throw "Check failed: $Step" }
}
if (Select-String -Quiet -Path manifest.yml -Pattern '00000000-0000-0000-0000-000000000000') { throw 'Restore the installed ID from your verified local checkpoint first.' }
Invoke-Checked { npm ci }
Invoke-Checked { npm audit }
Invoke-Checked { npm ls prosemirror-view }
Invoke-Checked { npm run build }
Invoke-Checked { npx playwright install chromium }
$env:CHROMIUM_PATH = node -p "require('@playwright/test').chromium.executablePath()"
Invoke-Checked { npm run e2e }
Invoke-Checked { npm run build:forge }
Invoke-Checked { forge whoami }
Invoke-Checked { forge lint }
Invoke-Checked { forge install list }
```

Confirm the listed development installation is recall-industrial.atlassian.net. Authenticate with forge login locally if needed. Only after checks pass and the owner is ready to update development, run the following.

```powershell
forge deploy -e development
```

No module or scope changes are in these commits. No initialisation or reinstall is needed for a normal minor update. Only if Forge specifically requires an installation upgrade, review the requested access before running forge install --upgrade -e development --site recall-industrial.atlassian.net --product jira. Never reset RC-014, import more records into it, change RCL-1, or create issues for this check.

## Security and packaging

The previous npm audit returned five high entries for [GHSA-c8x8-7fp4-3x9w](https://github.com/advisories/GHSA-c8x8-7fp4-3x9w), the ProseMirror paste-handler advisory. Bridge 7.5.1 is the current release checked. Its adf-schema 56.7.3 pulls editor-prosemirror 8.0.3 and 9.1.0, pinning view 1.41.5 and 1.41.9. Even the latest editor wrapper checked pins a vulnerable release. The scoped npm override selects the first patched 1.42.3 across both paths. A clean install deduplicates all copies. npm audit returns zero. Remove the override when both upstream pins are secure. Regression tests do not certify all editor integrations.

npm ls --all reports a separate pre-existing peer range mismatch. Atlaskit telemetry dependencies under tmp-editor-statsig require React ^18.2.0 while this project uses 19.3.1. Keep monitoring upstream compatibility and exercise the real bridge. No forced fix or Forge downgrade. The new lazy-loaded PDF library is pdf-lib 1.17.1. The renderer uses standard Latin fonts and replaces unsupported characters with question marks. Verify download permission inside Jira. Keep reports within authorized channels.

## Status and evidence

[Issue events](https://developer.atlassian.com/platform/forge/events-reference/jira/) carry epoch milliseconds. Update, assignment and deletion trigger recall-events with ignoreSelf. The handler writes an invalidation signal only. Open pages previously had no way to observe this until reloading. Numeric timestamp strings now retain event time. No logs were available to attribute the actual RCL-1 delay to delivery or ordering.

The visible Forge investigation checks linked tasks every minute and on focus or visibility return with a 20-second cooldown. Background refresh skips concurrent requests, settings, register, replay, open dialogs, local mode and cases without tasks. It stops on transport or revision errors pending reload. Manual refresh remains available. This is polling, not a guaranteed latency bound. Each call invokes the existing refresh resolver and checks each linked issue as the caller. Observers cannot persist changes. Actual changes may create a new revision and invalidate previous review, while a matching status alone never verifies receipts. The issue panel remains on manual reload. Verify quotas with real task volume.

Check existing RC-014 read-only. Expect 0 kg, 7,800 direct, 2,000 potential, 9,000 of 9,800 distinct, 800 outstanding, Done and blocked. Verify the dashboard, Distribution comparison, PDF and checklist. Test future transitions using a separately authorized test case. Do not close or change the current investigation.

## ATLAS

[Bridge Rovo](https://developer.atlassian.com/platform/forge/apis-reference/ui-api-bridge/rovo/) supports Jira modules. The in-app page remains deterministic. Its explicit action checks tenant enablement and opens a separate same-app Forge agent in the Rovo sidebar with just the project key, case ID and readiness question. Replay and local mode never launch live chat. If unavailable, check site entitlement, admin settings, agent visibility and installation. In Rovo Chat browse agents for ATLAS. Ask for a cited comparison of task completion and receipt coverage in project RCL, case RC-014. Verify the answer against actual sources. Confirm denial for an unauthorized account.

The [agent](https://developer.atlassian.com/platform/forge/manifest-reference/modules/rovo-agent/) and eleven GET [actions](https://developer.atlassian.com/platform/forge/manifest-reference/modules/rovo-action/) map to exported handlers. The prompt requires grounding, citations and uncertainty. Actions depend on the invocation principal, site context, project permission and role. Missing identity fails closed. Existing storage:app, read:jira-work, read:jira-user and write:jira-work scopes remain unchanged. Issue writes are separate from agent actions. Tenant availability, action invocation context and bonus eligibility still need live confirmation. Do not claim the bonus on mock tests alone.
