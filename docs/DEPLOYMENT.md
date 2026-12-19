# Deployment

Deploying, installing on other sites and sharing are owner actions. Nothing in this repository does them automatically.

## Production build for judges

1. Complete [Forge setup](FORGE_SETUP.md) steps 1 to 3.
2. From a clean checkout of the release commit:

   ```sh
   npm ci
   npm run build:forge
   forge lint
   forge deploy -e production
   ```

3. Install on your own site first and run the [integration checklist](INTEGRATION_TESTING.md):

   ```sh
   forge install -e production --product jira --site <your-site>.atlassian.net
   ```

4. Repeat on a second site where you are not the only administrator, to confirm independent installation.

## Installation link (no Marketplace)

1. Open https://developer.atlassian.com/console/myapps/ and select RECALL.
2. Open **Distribution**, choose **Edit**, enable **Sharing**, fill in the required details and save.
3. Copy the production installation link from the same page.
4. Give that link to judges with [JUDGE_INSTALLATION.md](JUDGE_INSTALLATION.md).

Do not enable licensing and do not list the app on Marketplace. The manifest has no `licensing` block; keep it that way so installation-link distribution stays available.

## Updating after judges install

`forge deploy -e production` updates existing installations automatically unless the change adds scopes or permissions. Avoid scope changes after the link is shared: each installation would need an administrator to accept an upgrade.

## Rollback

Deploy the previous release commit with `forge deploy -e production`. Stored data uses versioned schemas and is not migrated destructively, so an older build still reads it.
