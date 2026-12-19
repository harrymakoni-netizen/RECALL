# RECALL

For the existing registered development installation follow [readiness instructions](docs/READINESS.md) first. Preserve the installed app ID.

Industrial risk intelligence and evidence-based recall management for Jira. Trace a supplier alert through production and recovery. Distinguish recorded uses from exposure questions and task completion from independent evidence. Synthetic exercise only.

## Local setup

Use Node 22 or 24 and npm. From the extracted project directory run

```sh
npm ci
npm run dev
```

Open http://localhost:3000. No credentials are needed. Local storage holds sample history in one browser profile. Use one editor. Default role is coordinator. For permission development set VITE_LOCAL_ROLE and VITE_LOCAL_ACTOR before starting Vite. Local roles simulate permissions only. Never enter real plant records.

## Four-minute exercise

1. Start with RC-014. Compare completed tasks with incomplete verification. Inspect Material Balance and the 80 kg gap.
2. Select Import records, preview Late production record and confirm. Inspect the new Gweru branch and balanced ledger. Trace Run B through Tank 1 and inspect the 15-minute interval.
3. Import Recovery receipts. Compare 9,000 accepted bottles with 9,800 tracked. Inspect duplicate R1 in Distribution. Preview a follow-up under Jira Tasks. Local tasks are simulated; in Jira they are real issues. Complete any new task before requesting review.
4. Import Reviewed evidence. Inspect the independent decisions, open Review checklist and request human review. A separate reviewer signs. Import Consumption correction to invalidate readiness. Use Incident Register to start fresh or load either additional sample.

## Verification

```sh
npm test            # Vitest suite; Forge and Jira are mocked
npm run typecheck
npm run build       # local build to static/recall/dist-local
npm run e2e         # Playwright, local mode; set CHROMIUM_PATH if needed
npm run build:forge # Forge build to static/recall/dist, then bundle verification
```

The Forge bundle can only be produced by `build:forge`, and it is checked to contain no local simulation code.

## Jira (Forge)

RECALL installs as a Forge app with a project page, an issue panel, a Jira event trigger and the ATLAS Rovo agent. Each project is set up inside the app by a Jira project administrator: initialise, assign roles, choose an issue type and enable Jira follow-ups. There are no environment variables.

- Developers: [Forge setup](docs/FORGE_SETUP.md), [deployment](docs/DEPLOYMENT.md)
- Judges: [installation](docs/JUDGE_INSTALLATION.md)
- [Onboarding](docs/INSTALLATION_ONBOARDING.md), [ATLAS in Rovo](docs/ROVO_SETUP.md), [security](docs/SECURITY_AND_PERMISSIONS.md)
- [Architecture](docs/ARCHITECTURE.md), [contracts](docs/SHARED_CONTRACTS.md), [imports](docs/IMPORTS.md), [design](docs/DESIGN_SYSTEM.md), [backend handoff](docs/BACKEND_HANDOFF.md)
- Competition: [Devpost copy](docs/DEVPOST_SUBMISSION.md), [demo script](docs/DEMO_SCRIPT.md), [feature verification](docs/FEATURE_VERIFICATION.md), [release checklist](docs/FINAL_RELEASE_CHECKLIST.md), [impact validation](docs/IMPACT_VALIDATION.md), [progress](docs/COMPETITION_PROGRESS.md)
- [Audit](docs/INDEPENDENT_AUDIT.md), [integration testing](docs/INTEGRATION_TESTING.md), [production readiness](docs/PRODUCTION_READINESS.md), [status](docs/DEVELOPMENT_STATUS.md)

The shared manifest carries a placeholder. Keep the registered ID in the deployment checkout. The Forge features are tested against mocked platform APIs and are not yet verified on a live site. Scenario costs are assumptions. Exercise decisions cannot certify safety.
