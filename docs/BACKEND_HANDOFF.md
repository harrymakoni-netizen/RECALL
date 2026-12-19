# RECALL · Forge handoff

## Scope and current state

This is a **single-site, single-editor synthetic exercise scaffold**. Its server calls real Forge and Jira APIs when registered, configured and installed. The browser demo uses separate storage and never contacts Jira. Only local test doubles have exercised the resolver to date. No tenant, user consent, registration, CLI lint, Jira issue, Rovo session, distribution link or deployment is implied.

Claude owns `manifest.yml`, `src/index.ts`, `src/adapters/{forge,store,jira}.ts`, future event and Rovo handlers, and `tests/forge.test.ts`. Preserve `Service`, `TaskMetadata`, `Command`, `Result` and the small DTOs in `src/contracts.ts`. Coordinate interface changes through [shared contracts](SHARED_CONTRACTS.md). Keep persistence and permissions outside the pure engines. Do not replace `src/adapters/local.ts` or fork the React views. Keep sample data isolated from live operations.

## Configure a development site

1. Use a disposable Jira Software Cloud project. Check **Browse Projects**, **Create Issues**, issue security, a non-subtask Task type with summary and description on the create screen, and project defaults including assignee. Confirm administrator installation access. Prepare separate coordinator and quality reviewer accounts.
2. Use a supported Node.js LTS version, for example Node 24.22.1 or newer within 24.x. Run `npm ci`, `npm run build:forge`, and `npx vitest run tests/forge.test.ts` from the root. The Forge build and the local build write to the same directory. **Build in Forge mode immediately before CLI lint or deployment.** Check that relative assets and `icon.svg` exist under `static/recall/dist`. The Forge app runs on `nodejs24.x` with Custom UI modules for the project page and issue panel. Inline styles support dynamic diagram positioning. Scripts and fonts are bundled.
3. Once authorized by the product owner, use `npm install --global @forge/cli`, `forge login`, and **only for the unregistered all-zero ID** `forge register RECALL`. If an existing app ID is available, use that registration. Registering again disconnects previous environments, variables and data. See [register](https://developer.atlassian.com/platform/forge/cli-reference/register/).
4. Set the following [environment variables](https://developer.atlassian.com/platform/forge/cli-reference/variables-set/) in the intended Forge environment. For private values run `forge variables set --encrypt -e development RECALL_ROLES` and paste the JSON at the prompt. The template below has illustrative identifiers only. Do not include personal details or secrets in fixtures.

| Variable | Value |
| --- | --- |
| `RECALL_SITE_ID` | Exact trusted Jira Cloud site UUID, matching resolver `cloudId`. |
| `RECALL_ROLES` | JSON map such as `{"10000":{"account-A":"coordinator","account-B":"reviewer","account-C":"investigator","account-D":"observer"}}`. The outer key is the numeric Jira project ID as text. |
| `RECALL_JIRA_WRITES` | Exact project ID as text to enable issue creation on that project. Unset disables Jira creation. Authorized case edits still target Forge KVS. |
| `RECALL_ISSUE_TYPE_ID` | Optional exact numeric type ID as text. Otherwise the first visible non-subtask issue type named Task is used. |

5. Run `forge lint`. Review every requested scope against the actual endpoints. `storage:app` enables KVS, `read:jira-work` enables permission, metadata and linked issue reads, and `write:jira-work` enables explicit creation. No outbound host is required. Environment variable changes take effect on the next deployment.
6. **Only with explicit authorization** run `forge deploy -e development` and `forge install -e development`, select Jira and the intended test site, then verify consent and effective permissions. Open the project page, choose **Load sample factory** and exercise the test matrix below. No registrations, deployments or installations are part of the automated build.

## Invocation contract

The bridge adapter sends names through `invoke`. Every handler returns `{ok:true,data:T}` or `{ok:false,code,message,field?}`. All references use `{caseId, revision}`. The client never supplies the authoritative actor, project, current case, totals, Jira status or role. The server reads [trusted resolver context](https://developer.atlassian.com/platform/forge/app-context-security/), checks site, role and [project permissions](https://developer.atlassian.com/cloud/jira/platform/rest/v3/api-group-permissions/) as the user, then checks linked issue visibility. Issue panels have read access to linked cases only. An unavailable issue stays unresolved, its identifying details hidden. Access denial must clear the UI. Stale state blocks writes until refresh or authorized relinking.

| Resolver | Payload in addition to the case reference | Returns |
| --- | --- | --- |
| `getCase` | Empty, no reference | `Workspace` with permitted snapshots, role and panel context. The UI calculates views through `analyze`. |
| `loadSample` | `{sample:0\|1\|2}`, no reference | Fresh case. Strips local simulated tasks. Preserves existing cases and issues. |
| `previewImport` | `{file}` | Candidate snapshot and a ten-minute, revision-bound, actor-bound preview ID. No case or Jira mutation. |
| `commitImport` | `{previewId,operationId}` | Reloads the staged input and applies validated changes. Exact import ID and content on current state are idempotent. Replaying an outdated revision yields `STALE_REVISION`. |
| `trace` | `{nodeId,direction}` with forward or backward | Nodes, edges, paths, reasons and sources. UI can use the same pure engine locally. |
| `explainFinding` | `{findingId}` | Deterministic `AtlasAnswer`, including authorized prior totals for the changes topic. |
| `taskMetadata` | No other properties | `TaskMetadata` for the allowed issue type and supported required fields. |
| `createFollowUp`, `relink`, `refresh` | `{command}` using task, relink or refresh respectively | Current case. Jira status is read from Jira. The local status toggle is rejected here. |
| `reviewEvidence`, `requestReview`, `signExercise`, `updateCase` | `{command}` using reviewEvidence, requestReview, sign, or root/tolerance respectively | Current case after authorization, exact revision and role checks through `applyCommand`. |

## Persistence and failure handling

- KVS keys use `p:{projectId}:index`, `p:{projectId}:c:{caseId}:head`, immutable `:rev:{revision}` and expiring `:preview:{uuid}`. A [transaction](https://developer.atlassian.com/platform/forge/storage-reference/kvs-transactions/) updates head, revision and optional index. A 90-second project lease using `FAIL_IF_EXISTS` limits overlapping edits. A crash may temporarily block subsequent edits. Keep one active editor until concurrency and failure recovery have been validated with enforced conditional writes.
- The prototype caps a project at 12 samples and each serialized case at 210 KB, below the [240 KiB KVS limit](https://developer.atlassian.com/platform/forge/limits-kvs-ce/). Import validation allows at most 100 KB and 200 total records. The full workspace must fit a [5 MB response and 25-second invocation](https://developer.atlassian.com/platform/forge/limits-invocation/). Paginate and separate history before scaling. Add an administrator-only purge with preview of case IDs, retention safeguards and explicit confirmation. Never delete Jira tasks as a side effect of reset or purge.
- Jira reads use [REST v3](https://developer.atlassian.com/cloud/jira/platform/rest/v3/api-group-issues/) with `api.asUser().requestJira` and `route`. The adapter retries short server/rate-limit read failures up to twice and stops when the requested wait exceeds two seconds. Metadata supports a single page of 100 fields, required single-line custom text, priority and single-select values. Unknown requirements, including an explicit required assignee without a project default, block submission. Add pagination and supported field-specific controls after testing tenant screens.
- The server rechecks metadata on confirmation, whitelists required values, constructs ADF and prefixes the summary with `[RECALL {caseId} {findingId}]`. It saves an unconfirmed revision under that finding before issuing one POST. A timeout leaves it pending. Reload, search Jira manually, and relink by key. The server must verify both project and exact marker. Never retry automatically. A definitive rejection records failure. An unresolvable pending operation needs an audited administrator workflow before broader use. Manual refresh compares Jira status category to `done`. A material status change invalidates prior review. A task being done cannot add recovery credit.
- Use only case ID, operation ID, elapsed time and outcome for future instrumentation. Do not log prompts, raw Jira payloads, credentials or evidence.

## Claude's release checklist

- Replace the single-site environment mapping with an installation-scoped project administrator role editor, deny unknown users, and test isolation across two sites sharing a numeric project ID. Confirm default-deny behavior before granting judges access. Current environment bindings require advance setup and are unsuitable for independent installations.
- Verify the project and issue surfaces, links, evidence drawer, consent, metadata, pending reconciliation, and re-open behavior under real Jira permissions. Add a durable operation ledger for cross-request acknowledgements, tested retention and cleanup, and production-grade transaction isolation. Keep synthetic signed examples visually identified.
- Add [Jira event handling](https://developer.atlassian.com/platform/forge/events-reference/jira/) for `avi:jira:updated:issue` and deletion only after manual refresh passes. Index immutable issue IDs. Mark affected cases stale, then re-read as the current user. A user-scoped refresh is still required before approval.
- Optionally add [rovo:agent](https://developer.atlassian.com/platform/forge/manifest-reference/modules/rovo-agent/) and a read-only [action](https://developer.atlassian.com/platform/forge/manifest-reference/modules/rovo-action/) named `explain-finding` with `actionVerb: GET`. Derive identity and project access from the **action's own trusted context**. Validate the supplied case and finding IDs. Use `explain` only after all permission checks. Provide source links scoped to the authorized user, cite relationships and preserve uncertainty. Treat record text as untrusted data. Never infer blame, decide safety or release stock. No Rovo module or event subscription is activated in this scaffold.
- Run all 14 PDF checks in a clean project, plus interrupted writes, stale preview, duplicate task, denied access, user switching and unsupported field cases. Repeat the core exercise on a second site. Capture measured outcomes and actual build ID. Current Vitest tests mock cloud dependencies, so live behavior remains unverified.
- Obtain separate approval before sharing or submission. Use an unlicensed production build, enable [external sharing](https://developer.atlassian.com/platform/forge/distribute-your-apps/) for a judge install link, and verify independently. Include project setup, access steps, sample reset, separate Jira cleanup, required disclosures and the public demonstration. Do not claim unverified integrations.
