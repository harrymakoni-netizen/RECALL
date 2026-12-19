# Final release checklist

Owner actions run on the Windows checkout `C:\Users\DELL\recall-forge`, which holds the Forge login. Do not register a new app. Do not change the app ID (`578f684b-d11b-4715-9432-ad049158668c`).

## 1. Bring the checkout up to date (PowerShell)

```powershell
Set-Location C:\Users\DELL\recall-forge
git status --short --branch           # must be clean; commit or stash first
git fetch origin
git switch -c release/final origin/claude/forge-backend
Select-String -Path manifest.yml -Pattern "578f684b"   # must match
```

## 2. Verify

```powershell
npm ci
npm audit                 # expect 0 vulnerabilities
npm test                  # expect all passing
npm run typecheck
npm run build
npx playwright install chromium
$env:CHROMIUM_PATH = node -p "require('@playwright/test').chromium.executablePath()"
npm run e2e
npm run build:forge       # ends with "Forge bundle OK"
forge whoami
forge lint                # expect no errors
```

## 3. Update development and run live checks

```powershell
forge deploy -e development
```

No scopes or modules changed in this sprint, so no `forge install --upgrade` should be needed. If Forge asks for one, review the access it lists, then run `forge install --upgrade -e development --site recall-industrial.atlassian.net --product jira`.

Then work through every "Live check to run" in [FEATURE_VERIFICATION.md](FEATURE_VERIFICATION.md). Use a separate test project for any import or edit. **Do not import into, edit, archive or reset RC-014, and do not change RCL-1.**

Update FEATURE_VERIFICATION.md with what you observed.

## 4. Production (needs explicit go-ahead)

```powershell
npm run build:forge
forge deploy -e production
forge install -e production --product jira --site recall-industrial.atlassian.net
```

Production has its own storage: RC-014 from development will not appear there. Load the sample in production to test.

## 5. Installation link (no Marketplace)

1. Open https://developer.atlassian.com/console/myapps/ and select RECALL.
2. **Distribution** → **Edit** → enable **Sharing**. Fill in the required fields and save.
3. Copy the **production** installation link.
4. On a second Jira site you administer, install from the link and follow [JUDGE_INSTALLATION.md](JUDGE_INSTALLATION.md) end to end.

Do not enable licensing. Do not list on Marketplace.

## 6. Submission (owner)

- Record the video per [DEMO_RECORDING_GUIDE.md](DEMO_RECORDING_GUIDE.md); upload to YouTube as Public.
- Paste [DEVPOST_SUBMISSION.md](DEVPOST_SUBMISSION.md), removing any claim not verified in step 3.
- Thumbnail: `media/recall-thumbnail-3x2.png`.
- Add the installation link and the judge instructions.
- Submit before 22 December 2026, 22:00 CAT.

## Rollback

`git switch` to the previous commit, `npm run build:forge`, `forge deploy -e <env>`. Stored data is append-only and versioned, so an older build still reads it.
