# RECALL

Industrial risk intelligence and evidence-based recall management for Jira. Trace a supplier alert through production and recovery. Distinguish recorded uses from exposure questions and task completion from independent evidence. Synthetic exercise only.

## Local setup

Use Node 24.22.1+ within 24.x and npm. From the extracted project directory run

```sh
npm ci
npm run dev
```

Open http://localhost:3000. No credentials are needed. Local storage holds sample history in one browser profile. Use one editor. Default role is coordinator. For permission development set VITE_LOCAL_ROLE and VITE_LOCAL_ACTOR before starting Vite. Local roles simulate permissions only. Never enter real plant records.

## Four-minute exercise

1. Start with RC-014. Compare completed tasks with incomplete verification. Inspect Material Balance and the 80 kg gap.
2. Select Import records, preview Late production record and confirm. Inspect the new Gweru branch and balanced ledger. Trace Run B through Tank 1 and inspect the 15-minute interval.
3. Import Recovery receipts. Compare 9,000 accepted bottles with 9,800 tracked. Inspect duplicate R1 in Distribution. Preview a follow-up under Jira Tasks. Local tasks are simulated. Complete any new task before requesting review.
4. Import Reviewed evidence. Inspect the independent decisions, open Review checklist and request human review. A separate reviewer signs. Import Consumption correction to invalidate readiness. Use Incident Register to start fresh or load either additional sample.

## Verification and Forge

Run npm test, npm run typecheck, npm run build and npm run e2e. Playwright expects /usr/bin/chromium or CHROMIUM_PATH pointing to a compatible browser. The browser suite writes screenshots for four widths. Run npm run build:forge last for Jira. The local and Forge builds share an output directory.

React Custom UI uses a shared service over local storage or Forge Bridge. Pure TypeScript computes every assessment. See [architecture](docs/ARCHITECTURE.md), [contracts](docs/SHARED_CONTRACTS.md), [imports](docs/IMPORTS.md), [design](docs/DESIGN_SYSTEM.md) and [status](docs/DEVELOPMENT_STATUS.md).

The manifest ID is unregistered. Follow the [backend handoff](docs/BACKEND_HANDOFF.md) for installation prerequisites, RECALL_SITE_ID, RECALL_ROLES, issue metadata, opt-in RECALL_JIRA_WRITES and site testing. Real Jira, KVS and permissions await tenant verification. Manual synchronization only. ATLAS uses deterministic explanations. Scenario costs are assumptions. Exercise decisions cannot certify safety.
