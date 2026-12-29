# Veyra 3.0 • Step 5 final QA report

## A–C. Decision, architecture and environment

**NOT READY.** The local optimized build contains a loopback API origin and Clerk test configuration. The production artifact gate fails. No approved target database, deployment console, provider tenants, physical devices or production configuration were supplied. Do not promote this artifact. No deployment, production migration, commit or push was performed.

Tested branch `feature/veyra-private-connections-step-1`, clean baseline `dc309c13033533a80431c1a9fab920ae985b4516` plus the uncommitted Step 5 files below. Windows, Node 24.2.0, MongoDB 7.0.24 temporary standalone and one-member replica set on random loopback ports. Each database used a fresh temporary directory. Browser tests use Vite on 127.0.0.1:5179, real Express routes, Axios, Zustand, React, HeroUI and Socket.IO with three synthetic identities. A and C have independent browser profiles, B has two tabs. No external app traffic is required. Clerk identity and sockets use fixture authentication. The deletion test verifies a locally signed payload with the installed webhook SDK. ImageKit upload and disposal are mocked. Camera and Web Share are simulated.

Inspected Express mounting, route guards, visibility projections, Mongo indexes, migration, webhook, transaction fences, socket rooms, session reset, list and QR code paths. Clerk maps to a local user. A random 12-symbol discovery code is separate from authentication. Only pending recipients can approve. A unique canonical pair stores consent and independent blocks. History remains participant-scoped. HTTP determines grants. Real-time events invalidate cached state. This is access control and provides no end-to-end encryption or guaranteed event delivery.

### Reproduction and evidence keys

Run in PowerShell at the repository root, with both dependency trees installed and the test-only Mongo binary verified. Do not set VEYRA_CAPTURE. Use the equivalent installed paths if different. Run the two browser modes separately.

```powershell
$env:MONGOD_PATH = "$env:USERPROFILE\.cache\mongodb-binaries\mongod-x64-win32-7.0.24.exe"
if (!(Test-Path -LiteralPath $env:MONGOD_PATH)) { throw "Test server missing" }
npm.cmd --prefix backend test
node --test frontend/test/connections.test.js
npm.cmd --prefix frontend run lint
npm.cmd --prefix frontend run build
npm.cmd --prefix frontend audit --omit=dev
npm.cmd --prefix backend audit --omit=dev
git diff --check
$env:NODE_PATH = "$env:USERPROFILE\.cache\codex-runtimes\codex-primary-runtime\dependencies\node\node_modules"
node --test backend/test-support/realtime.browser.mjs
# Use playwright-core 1.66.1 with the matching browser revisions.
$env:NODE_PATH = "$env:USERPROFILE\AppData\Local\Temp\veyra-phase6\node_modules"
$env:VEYRA_MATRIX = "1"
$env:VEYRA_FIREFOX = "$env:USERPROFILE\AppData\Local\ms-playwright\firefox-1589\firefox\firefox.exe"
$env:VEYRA_WEBKIT = "$env:USERPROFILE\AppData\Local\ms-playwright\webkit-2413\Playwright.exe"
node --test backend/test-support/realtime.browser.mjs
Remove-Item Env:VEYRA_MATRIX
node frontend/scripts/checkRelease.mjs
```

| Key | Executable evidence or procedure |
|---|---|
| M | backend/test/connections.test.js, backend/scripts/migrateConnections.js |
| P | backend/test/privacy.test.js, actual local HTTP, sockets and replica transactions |
| S | backend/test/security.test.js, controller/unit fixtures |
| F | frontend/test/connections.test.js, Vite SSR with Axios adapters and event emitter |
| B | backend/test-support/realtime.browser.mjs, headless Chrome 159.0.8154.113 |
| X | Same harness with VEYRA_MATRIX enabled |
| R | Build, audit and Git commands above, frontend/scripts/checkRelease.mjs |
| L | [Release checklist](VEYRA_RELEASE_CHECKLIST.md), operator procedures |

Baseline backend 32 leaf cases plus two parent tests, frontend 9 cases, zero skips. Build, lint and Git diff check succeeded. Chrome navigation failed twice under the 10 s interaction timeout. Vite trace showed 4.39 s for main.jsx alone and nested JSX still transforming at the deadline. Separating cold navigation (60 s) yielded a pass. The expanded scenario later reached the original 180 s suite limit after the block sequence. The expanded harness has a 360 s overall limit, unchanged 10 s Chrome action checks and no automatic retries.

## D–E. Acceptance matrix

PASS describes the named local observation only. BLOCKED means the stated external or manual portion has no verified result. Extra rows distinguish fixture coverage. No blocked item counts as a pass.

| ID | Evidence | Expected → observed | Result |
|---|---|---|---|
| A01 | M | Stable identity on repeated profile sync → one user with preserved code and opt-out | PASS |
| A02 | M | Concurrent provisioning and collision retry → 12 calls converge, real duplicate retried, synthetic cap five, strict alphabet | PASS |
| A03 | M | Dry run read-only → unchanged documents and indexes, apply fills absent fields | PASS |
| A04 | M | Reject malformed and duplicate values, resume mixed data → refusal without mutation, rerun identical. No process-kill test | PASS |
| A05 | M | Preserve IDs and history → existing code, opt-out, message and deletion flag unchanged, zero relationships | PASS |
| A06 | P B F | Rotate during request → old lookup 404, pending acceptance and existing grant survive, tabs converge | PASS |
| A07 | P | Disable during lookup → 404 and zero inserted pairs, pending can still be accepted | PASS |
| A08 | P M B | Owner only → missing/invalid auth 401, private fields absent in sampled DTOs and localStorage, code submitted in body | PASS |
| B01 | P M B | No directory → empty users for C, only approved peer for A, local list search | PASS |
| B02 | P | Invalid 400, protected cases unavailable → self, unknown, disabled and reversed denied | PASS |
| B03 | P B | Consent required → 403 before, 201 request, 204 acceptance, both directions 201 | PASS |
| B04 | P B | Duplicate and crossed requests → 201/200 same row, no implicit approval or second toast | PASS |
| B05 | P | Actor/revision enforced → wrong actor 404, competing acceptance 204/409, cancel and decline cooldowns hold | PASS |
| B06 | P B | Remove and request again → send 403, restricted history, fresh acceptance restores draft | PASS |
| B07 | P B | Block active, pending and historical pairs → permissions closed, generic history, no block flags in responses | PASS |
| B08 | P B | Independent unblock → remaining block effective and fresh consent still required | PASS |
| B09 | P | C cannot mutate A/B → accept and block 404 | PASS |
| B10 | P F | Opaque outgoing and blocked rows, valid cursor → no outgoing profile, dedupe and invalid cursor 400. Large backlog exercised on incoming only | PASS |
| B11 | P | Fixed windows → 11th submission, fourth rotation and exhausted mutation allowance 429, recipient cap generic 404 | PASS |
| C01 | P S | Actor verified before media → pre-consent multipart and text 403, zero uploads, spoofed sender ignored | PASS |
| C02 | P B | Two-way text and media → one received message, private image fixture committed once and recorded WebM accepted with mocked storage, retry 200 | PASS |
| C03 | P | C gets no history or mutation → empty list, send and delete 403 | PASS |
| C04 | M P | Preserve history and enforce deletion ownership → self visibility isolated, invalid everyone 403, valid bulk 200 | PASS |
| C05 | P | Serialize consent and message → removal/block first deny, earlier fenced send commits | PASS |
| C06 | P | Reapproval during upload → original revision rejected, no insert and discard called | PASS |
| C07 | P | Idempotent retry → one 201 and five 200, deleted retry 409 | PASS |
| C08 | P | Ambiguous commit keeps media → injected postcommit exception 503, replay 200, no extra discard or upload | PASS |
| C08-live | L4–5 | Verify provider cleanup and orphan reconciliation → no authorized asset inventory | BLOCKED |
| C09 | L4 | Private delivery and expiry → provider policy unavailable | BLOCKED |
| C10 | F B | Disconnect, failed reads or 403 → send disabled and draft retained | PASS |
| C11 | M P | Standalone and transaction errors fail closed → standalone guards 503, injected failure 503, no new insert | PASS |
| D01 | B P | Request, accept, cancel and decline → live badge and lists converge | PASS |
| D02 | B F | Received invalidation suspends composer → send false immediately, restriction visible after removal and block | PASS |
| D03 | P | C isolated → zero unrelated invalidations, messages or presence; no unauthorized typing | PASS |
| D04 | P | Commit-only events → rollback zero, retry and duplicate one per authorized tab | PASS |
| D05 | F | Reversed duplicate events and late positive read → two refreshes, stale grant ignored | PASS |
| D06 | B F | Reconnect with missed request → silent badge hydration, permission waits for HTTP | PASS |
| D07 | P F | Suppress publication → database denies 403, simulated idle tab corrects on timer | PASS |
| D08 | F B | Account change → pending media/request callbacks ignored, listeners gone, identity hidden and track ended | PASS |
| D09 | P F B | Owner events only → two owner tabs refresh, superseded identity ignored | PASS |
| D10 | P | Invalid and expired fixtures rejected, forged joins ineffective → private rooms remain scoped | PASS |
| D11 | P | Signed deletion, failure and replay → tamper 400, injected failure 503, retry/replay 200, two closed rows, preserved history | PASS |
| D12 | L | Single process only → multi-worker routing and revocation excluded from release | NOT APPLICABLE |
| E01 | B | Decode rendered SVG screenshot → input exactly equals current code with four-module quiet zone. Generated locally | PASS |
| E02 | B | PNG and rotated JPEG/WebP → exact value, heavy blur gives error. No remote decoder | PASS |
| E03 | B F | URL, corrupt bytes, duplicate symbols and invalid alphabet → no submit, empty input | PASS |
| E04 | B | Over 8 MiB and huge dimensions → rejected, zero bitmap calls for oversized header | PASS |
| E05 | B | Denial, missing API, late stream, scan and account switch → manual path remains, observed tracks stopped | PASS |
| E06 | L6 | Phone cameras → physical devices unavailable | BLOCKED |
| E07 | B | Share succeeds, cancels or fails → simulated payload contains ID, cancellation silent, clipboard fallback and manual instruction | PASS |
| E08 | L6 | Native OS share → no device share sheet available | BLOCKED |
| E09 | B P | Rotate and import → old code 404, new code fills input, database empty until explicit action | PASS |
| F01 | P F | Queue boundary counts → aggregate HTTP reads below, automatic fetch capped at 100 rows with cursor | PASS |
| F02 | P F | Burst and 429 → duplicate events batched, unavailable page unready, Retry-After suppresses read until expiry | PASS |
| F03 | F B | Unbind, reconnect and camera disposal → no listeners after cleanup, ended tracks. No long-duration soak | PASS |
| F04 | P | Concurrent writes → one durable keyed send, valid competing transition ordering | PASS |
| F05-local | P | Transient error and lost commit acknowledgement → retry publishes once, ambiguous upload preserved | PASS |
| F05 | L | Real primary stepdown → one member cannot demonstrate failover | BLOCKED |
| F06 | F P | Missed event → idle revalidation in simulated minute and server still denies | PASS |
| G01 | X B | Keyboard opening, Tab, Escape and return → focus returned on all three X engines, Tab stayed inside on Chrome | PASS |
| G02 | B L7 | Accessible names and status roles sampled. No actual screen reader session | BLOCKED |
| G03 | B | 13 presets in two modes → selection confirmed. Minimum enabled primary action contrast 5.03:1 across 26 combinations via computed colors rendered into canvas. | PASS |
| G04 | B | Six requested viewport sizes → identity dialog fits, focus remains inside, mobile chat back and reopen work | PASS |
| G05 | B | Nine backdrop and three wallpaper buttons selected, sliders via End, blur persisted and reset invoked. Reload visuals not established | PASS |
| G06-local | B X | Reduced-motion browser preference and keyboard → flows usable | PASS |
| G06 | L6 | Physical keyboard occlusion and touch → no device | BLOCKED |
| G07-local | X B | Desktop engines → Chrome full scenario, Edge 159.0.4402.78, Firefox 162.0.1 and Playwright WebKit 27.2 keyboard and layout smoke passed | PASS |
| G07 | L6–7 | Native Safari and mobile browsers → unavailable | BLOCKED |
| G08-local | P B S | Messaging, deletion, typing, presence, identity fixture and appearance → local regression cases passed | PASS |
| G08 | L1–5 | Actual Clerk and asset lifecycle → no staging tenant | BLOCKED |
| H01 | L | Verify production topology, permissions and durability → no target access | BLOCKED |
| H02 | L | Staging snapshot, migration and restore → local synthetic migration only | BLOCKED |
| H03 | L1–2 | Live Clerk sessions, expiry, revocation and webhooks → no authorized tenant | BLOCKED |
| H04 | L4–5 | Real private upload, delivery, expiration and cleanup → no staging credentials | BLOCKED |
| H05 | L | Single persistent server, TLS/WSS, CORS → local sockets only, deployment unverified | BLOCKED |
| H06 | R | No dev configuration → build, lint, Git whitespace and locked production audits pass, local bundle fails release gate | FAIL |
| H07 | L | Approval, backup, deployment, smoke and fail-closed rollback → written plan, no live actions | PASS |

## F–J. Security, ordering, real-time, QR and accessibility

- Verified protection on auth check, owner identity, preferences, request directions, actions, historical blocking, accepted list, former users directory route, conversations, history, send and deletion routes. User lookup remains limited to exact codes and authorized relationships. Denied operations can consume rate-limit counters. No unauthorized message insert, successful mutation event or pre-consent upload observed in the tested paths.
- The message transaction updates sendFence against captured __v and approved/unblocked membership. Barriers immediately before that update let removal or block win. A barrier after the pair write allowed the earlier message to commit. Upload is outside the transaction. A changed revision after block/unblock/reapproval still denied the original send. Unknown commit simulation threw after a real database commit. The replay found the original message. An uncertain result may still miss a push and needs reconciliation. Real network partition, storage cleanup and primary change remain unverified.
- Only eventId was present in sampled relationship and identity invalidations. In A/B/B2/C order, totals were 0/0/0/0 on rollback, 1/1/1/0 after retried request plus duplicate and 5/5/5/0 after the mixed block, history and owner mutations. Relationship invalidations suspend immediately and batch for 140 ms. Identity changes clear the code and debounce for 120 ms. The cache holds 256 event IDs. Focus, reconnect and visible idle revalidation read HTTP. A 60 s tick skips hidden, disconnected, busy, refreshing and recently refreshed tabs. Sleep, throttling, outages and long requests can delay recovery. There is no hard delivery deadline.
- The lost-event experiment used a committed relationship write without publishing and a separate store fixture withholding the event. The UI still allowed a send at 59,999 simulated ms. The next tick issued three reads and withdrew the grant. This isolates the gap without killing any production process.
- QR import reads up to 8 MiB and checks common still-image headers before bitmap creation, checks the decoded 24 MP ceiling again and scales to 1200 px. Camera frames use 640 px at roughly 300 ms intervals. 24 MP alone can represent roughly 96 MB of RGBA data. Header screening reduces exposure and cannot guarantee browser decoder memory bounds for every malformed stream. Browser round-trip uses the app decoder. No hardware or native share claim.
- Chrome covered 320×640, 390×844, 768×1024, 1366×768, 1440×900 and 1920×1080. Automated dimensions and named controls sample layout and semantics. They do not certify full WCAG compliance, every keyboard path or every combination of wallpaper, focus and accent.

## K–L. Measurements and regression

Single loopback samples, no production throughput inference. P seeded pending canonical pairs in an isolated database using synthetic requester IDs without profile documents, so profile payloads use the fallback. The benchmark deliberately traverses every cursor for correctness and records the time at the badge cutoff. F separately measures client read count. Timings include HTTP and application work. Heap is the Node test process at the end of each traversal, including the server.

| Incoming | Full reads | Full ms | Automatic reads | Time to badge cutoff ms | Heap MiB |
|---:|---:|---:|---:|---:|---:|
| 0 | 1 | 28 | 1 | 28 | 57 |
| 1 | 1 | 17 | 1 | 17 | 58 |
| 50 | 1 | 27 | 1 | 27 | 59 |
| 51 | 2 | 59 | 2 | 59 | 60 |
| 99 | 2 | 50 | 2 | 49 | 61 |
| 100 | 2 | 87 | 2 | 87 | 62 |
| 1000 | 20 | 494 | 2 | 65 | 68 |

At 1,000 rows nine full scans alone consume the 180/minute connection-route allowance. Two browser tabs share one user's limits. The bounded path reads at most two ordinary non-overlapping pages, with 99+ announced as 100 or more. Additional pages are explicit. A busy queue may change between reads. No snapshot guarantee. A six-way concurrent same-key send took 457 ms wall time with one insert and zero failed responses. One Chrome run measured rotated JPEG at 184 ms and WebP at 166 ms including Playwright input and rendered feedback. These are samples, without percentile or sustained-load claims.

Final backend 35 leaf cases passed plus two suite parents (37 Node entries, 56.25 s). Frontend 12 passed (2.16 s). No final skips, cancellations or failures in these suites. Chrome full scenario passed in 49.03 s excluding process startup. Three additional browser smoke cases passed in 23.22 s combined including setup. The initial sandbox Edge launch and browser paths failed. A mismatched WebKit driver then failed before page creation. Playwright Core 1.66.1 with matching installed browsers resolved the protocol mismatch. A concurrent browser launch also found 5179 occupied. Both modes passed separately. Lint, build and git diff --check exited zero with a line ending warning on the webhook. Both production npm audits returned zero known vulnerabilities after registry access was enabled. The separate production marker check exited 1 as intended on this development configuration. No live integration pass is claimed.

## M–P. Defects, remediation, files and regression tests

| Severity and reproduction | Root cause and targeted change | Retest |
|---|---|---|
| P1 deletion retry. Sign deletion with pending and accepted rows, interrupt relationship lookup and replay | User was deleted before cleanup and the retry lost its lookup key. Group user deletion and active relationship closure in one transaction, return 503 for verified processing failures, disconnect and refresh after commit. Serialize outgoing creation against requester deletion | P failed on missing user before fix, now rollback, replay and send race pass |
| P1 lost notification. Commit removal without publishing and leave socket connected | No periodic reconciliation. Added one visible idle timer per binding with teardown and generation checks, retaining the composer on healthy background reads | F simulated timer, P silent database revocation |
| P1 large inbox. Refresh 1,000 pending rows repeatedly | Unconditional cursor traversal. Bound automatic incoming reads to the badge threshold, keep explicit paging, label 100 or more truthfully | P queue workload, F 1,000 rows and 429 recovery |
| P1 QR allocation risk. Import compressed data declaring oversized dimensions | Bitmap creation preceded dimension validation. Added still-image header checks, cancellation before decode and retained post-decode checks | B oversized PNG header blocked before bitmap, valid PNG/JPEG/WebP and malformed files tested. No out-of-memory crash induced |
| P0 release configuration if promoted. Build under local settings and run artifact check | Vite uses local origin and test Clerk publishable key. New independent release check rejects those markers. No environment settings changed | R fails on current output. Remains open until an approved production build passes |

Modified application files are `backend/src/controllers/connection.controller.js`, `backend/src/webhooks/clerk.webhooks.js`, `frontend/src/store/connections.js`, `frontend/src/components/connections/ConnectionList.jsx`, `frontend/src/components/connections/CodeScanner.jsx` and new `frontend/src/lib/qrDimensions.js`. No API response schema, package or migration changes. Verified webhook processing failures now use 503.

Extended `backend/test/connections.test.js` for standalone denial, `backend/test/privacy.test.js` for signed deletion, failed and uncertain commits, load, authentication, idempotency and ordering, `frontend/test/connections.test.js` for idle recovery, account changes, quota and bounded pages, and `backend/test-support/realtime.browser.mjs` for independent contexts, browser matrix, permission and UI regressions. Added `frontend/scripts/checkRelease.mjs`, this report and the release checklist. The artifact script is an explicit operator gate and must be run in release CI. Pattern checks cannot authenticate the configured tenant or establish absence of all secrets.

## Q–T. Remaining risks, blocked checks and release assessment

1. **Do not distribute the local dist.** Rebuild in approved release configuration and run the marker check with the approved HTTPS origin exported. No test alias or synthetic local fixture markers were found. The current origin and Clerk test setting still fail H06.
2. **Production topology is unverified and blocks release.** Require a writable transaction-capable replica set or supported sharded cluster, validated indexes, roles, durability, restore rehearsal and a single persistent server. Single-node local execution cannot prove high availability. The intended Vercel/Render topology comes from repository documentation.
3. Live Clerk creation, deletion delivery, revocation timing, session sign-out, expired active sessions and delayed webhook ordering remain blocked. A failed deletion transaction retains the pre-event state until successful delivery. Monitor retries. A commit-to-publish crash can miss disconnect or refresh. The socket token has an expiry timer. Verify the actual invalidation window before approval.
4. ImageKit private delivery, signed URL expiration, asset deletion and orphan reconciliation require staging. The configured signing interval is 3600 seconds. Previously issued bearer links may continue to work. No provider erasure guarantee. Verify media playback and network interruption on real devices.
5. Automatic inbox refresh returns to the first 100 rows. Users can load later pages. Toast detection compares loaded IDs and revisions, so changes beyond that window may go unnoticed or page shifts may surface an existing request. Badge counts above 99 remain capped. No guarantee of a toast per request. Large accepted lists, sustained reconnects, heap growth over hours, actual query plans and production-scale transaction latency need separate profiling.
6. Remaining manual coverage includes native Safari, iOS and Android, OS sharing, real camera lifecycle, actual screen-reader output, full contrast review, appearance persistence across reload, visual checks of each backdrop, every touch target and provider outage recovery. Browser emulation and controlled fixtures cannot establish those results. See [release checklist](VEYRA_RELEASE_CHECKLIST.md) for ordered procedures, migration commands and privacy-preserving rollback.

**Final decision — NOT READY.** Require a clean release artifact, evidence for all mandatory staging and device gates, review of remaining limitations and explicit approval.
