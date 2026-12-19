# Forge setup (developer)

**Existing installation:** Follow [the update procedure](READINESS.md). Do not register this application again.

Everything here runs on your own machine. Credentials stay in the Forge CLI's local keychain. Never paste an API token into chat, an issue, a commit or a file in this repository.

## Prerequisites

- Node.js 22 or 24 and npm.
- An Atlassian account with a Jira Cloud site you administer, for development. A free Jira site is enough.
- For ATLAS in Rovo: a site where Rovo is enabled.

## 1. Build and check locally

```sh
npm ci
npm run build:forge      # typecheck, unit tests, Forge build, bundle verifier
npm run validate:manifest
```

`build:forge` fails if the local simulation adapter reaches `static/recall/dist`.

## 2. Install the CLI and log in

```sh
npm install --global @forge/cli
forge login
```

`forge login` asks for your email and an API token. Create the token at https://id.atlassian.com/manage-profile/security/api-tokens and paste it only into the CLI prompt in your own terminal.

## 3. Register the app (once)

The manifest ships with the placeholder ID `ari:cloud:ecosystem::app/00000000-0000-0000-0000-000000000000`. Replace it by registering:

```sh
forge register RECALL
```

This writes your new app ID into `manifest.yml`. Commit that change; an app ID is not a secret. If you already registered RECALL, keep that ID instead: registering again creates a separate app and the old installations do not move.

Then run `forge lint`. It must report no errors.

## 4. Deploy and install for development

```sh
npm run build:forge
forge deploy -e development
forge install -e development --product jira --site <your-site>.atlassian.net
```

Approve the consent screen. Requested scopes: `storage:app`, `read:jira-work`, `write:jira-work`, `read:jira-user`. No egress hosts and no environment variables are needed.

After any scope or module change run `forge install --upgrade -e development` on each site.

## 5. First use

Open any Jira project as a project administrator, then the RECALL project page in the project sidebar. Follow [installation onboarding](INSTALLATION_ONBOARDING.md).

## Useful commands

- `forge logs -e development` shows platform invocation errors. RECALL itself writes no log lines.
- `forge tunnel` for live backend reloads during development (UI still needs `npm run build:forge`).
