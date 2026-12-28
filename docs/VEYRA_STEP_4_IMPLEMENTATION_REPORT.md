# Veyra 3.0 · Step 4 implementation report

**Local integration.** In normal connected operation the existing authenticated socket invalidates account data and the client reloads the current HTTP state. A synthetic four-tab Chrome exercise used the actual Express, Socket.IO and MongoDB paths. Production verification remains a Step 5 release gate.

## A–D. Real-time contract and authorization

The server derives the actor from Clerk and the other member from an exact-code lookup or authorized relationship/history. Socket.IO assigns each verified socket to the user's internal room. The only payload for both new server-to-client events is `{eventId: string}`. The server generates a random UUID per room emission. It carries no user, relationship, action, code, preference or profile data. A client cannot join another room or perform a mutation through these events.

| Event | Committed operation | Delivery |
| --- | --- | --- |
| connections:changed | Newly created pending generation | Sender and recipient. A duplicate 200 skips publication. |
| connections:changed | Accept, decline, cancel or remove | Both affected members |
| connections:changed | Block an accepted or pending pair | Both members, with the same neutral payload |
| connections:changed | History-only or inactive block, unblock | Actor only. Repeating an existing block is a no-op. |
| connections:changed | Verified deletion webhook | Disconnect the deleted account. Close each still-active pending or accepted pair conditionally and invalidate that peer after its write. |
| connections:identity-changed | Code rotation or changed opt-in | Owner's sessions only |

The transaction callback returns delivery information. A successful outer transaction resolves before publication. Aborted attempts, failed guesses, unavailable targets and rejected actions produce no event. The test suite forced an abort and a transient retry. The abort emitted nothing and only the successful retry published. Identity writes publish after database acknowledgement. Message fencing, idempotency keys, media authorization and history deletion retain the Step 2 paths.

Delivery is best effort. A crash between commit and publication can lose an event. Account deletion spans multiple conditional writes and a partial failure can require reconciliation. There is no durable event log or distributed delivery guarantee.

## E–G. Synchronization, revocation and notifications

The connections slice binds to the existing message subscription. It removes the same callbacks on teardown. A bounded set remembers 256 recent event IDs. One fixed 140 ms window batches relationship events. The first event immediately marks authorization unknown, invalidates earlier list and preview reads, and suspends sending. An event during the next read supersedes that read and starts another window. Event order never grants permission.

Refresh loads approved peers, incoming requests, conversation previews, the visible Sent view and open blocked management. Hidden views reload on opening. Previously loaded page depth is preserved. Incoming follows all cursors, deduplicates relationship IDs and displays the exact pending count up to 99, then 99+. Initial hydration, account switches and reconnects establish silent baselines. New ID/revision combinations produce one neutral “New connection request” toast with a View requests action. Already handled entries disappear on reconciliation. Notifications are per active browser tab. No sound, push service or inferred block reason is added.

The composer and send functions require current affirmative HTTP authorization. Invalidation and disconnection suppress typing, text, attachment selection and sending. Disconnected clients retain readable messages and in-memory drafts. A restored grant displays the draft without sending it. A send already in progress is still governed by the backend transaction fence. The socket's authorized online snapshots replace presence state. Reconnect, focus and view opening reconcile missed changes. There is no periodic polling.

## H–K. QR, sharing, dependencies and cross-tab identity

- `qrcode.react` 4.2.0 renders the exact owner code locally as a dark-on-white SVG with four modules of margin and level M correction. The owner's code, QR, copy and share controls disappear together when invalidated. No payload is placed in a URL or persistent storage.
- `jsqr` 1.4.0 is dynamically imported for local decoding. Camera access starts with a user action. The scanner checks frames at roughly 300 ms intervals after decoding, with a 640-pixel maximum side. Tracks stop on success, cancellation, errors, unmount or a late permission grant after closure. Manual entry remains available.
- Import accepts PNG, JPEG or WebP up to 8 MiB. The browser decodes the bitmap locally. A 24-megapixel check follows bitmap creation, and the canvas is limited to 1,200 pixels per side. A second pass masks the first detected symbol to check for another readable code. Detection depends on image quality. URLs and unrelated content are rejected. A valid result fills the input and requires explicit submission.
- Share ID invokes Web Share with plain invitation text and the confirmed code on a user gesture. Cancellation stays silent. With no supported share API, the clipboard fallback confirms success only after the write resolves. Manual selection remains available. No external QR service is involved.
- Every owner tab clears its cached identity immediately on invalidation. The open dialog refetches after a 120 ms batch window. Closed dialogs fetch on demand. Owner mutations refetch the server value even after ambiguous results. Superseded HTTP reads cannot restore an earlier code. Previously copied or shared material cannot be recalled.

## L. Changed files

Created

- backend/test-support/realtime.browser.mjs
- frontend/src/components/connections/CodeScanner.jsx
- frontend/src/components/connections/RequestToast.jsx
- frontend/src/lib/connectionCode.js
- frontend/test/clerkFixture.js
- docs/VEYRA_STEP_4_IMPLEMENTATION_REPORT.md
- docs/images/realtime-notice.png
- docs/images/realtime-incoming.png
- docs/images/realtime-identity.png
- docs/images/realtime-add.png

Modified

- backend/src/controllers/connection.controller.js
- backend/src/lib/socket.js
- backend/src/webhooks/clerk.webhooks.js
- backend/test/privacy.test.js
- frontend/package.json
- frontend/package-lock.json
- frontend/src/components/chat/ChatSidebar.jsx
- frontend/src/components/connections/ConnectionDialog.jsx
- frontend/src/components/connections/ConnectionList.jsx
- frontend/src/pages/ChatPage.jsx
- frontend/src/store/connections.js
- frontend/src/store/useChatStore.js
- frontend/src/styles/connections.css
- frontend/test/connections.test.js

## M. Verification

From the repository root with both project packages installed, Node 24.2.0, Chrome and the local Playwright runtime available, I ran these PowerShell commands.

~~~powershell
$env:MONGOD_PATH = "$env:USERPROFILE\.cache\mongodb-binaries\mongod-x64-win32-7.0.24.exe"
npm.cmd --prefix backend test
node --test frontend/test/connections.test.js
npm.cmd --prefix frontend run lint
npm.cmd --prefix frontend run build
git diff --check
$env:NODE_PATH = "$env:USERPROFILE\.cache\codex-runtimes\codex-primary-runtime\dependencies\node\node_modules"
$env:VEYRA_CAPTURE = "1"
node --test backend/test-support/realtime.browser.mjs
~~~

The browser harness uses the installed Chrome channel and Playwright resolved by Node. Adjust NODE_PATH for another local Playwright installation. The local Vite server requires port 5179. Omit VEYRA_CAPTURE to leave the screenshots alone. The harness starts a loopback API, temporary MongoDB replica set and test-only Clerk alias. It closes the browser and servers before deleting the temporary database.

| Check | Actual result |
| --- | --- |
| Backend | 34 passed including suite parents, 0 failed, 0 skipped. Real MongoDB 7.0.24 standalone and replica-set fixtures, HTTP and socket clients. Covered event audience and payloads, rollback, retries, independent blocks, text, simulated uploads, deletion, history and concurrent revocation. |
| Frontend | 9 passed, 0 failed, 0 skipped. Mock Axios and socket tests covered bursts, reversed and duplicate IDs, a change during a read, stale positive results, disconnect, listener cleanup, failed reads, identity invalidation, 54 pending records across overlapping pages and QR input validation. |
| Headless Chrome | 1 retained integration scenario passed, 0 failed, 0 skipped. Four pages with three synthetic accounts. Verified badges, toast navigation, duplicate submission, acceptance, text chat, remote removal and block, draft restoration without automatic send, unblock, cancel, missed request, silent reconnect, decline, switching accounts, preferences and rotation across tabs. |
| QR and sharing in Chrome | Rendered QR screenshot decoded to the current ID through import and simulated camera. Checked explicit consent, old-code rejection, malformed and oversized images, URL rejection, denied camera permission, stopped capture track, mocked native share and cancellation, and real browser clipboard fallback. |
| Static checks | Production build, Oxlint and tracked diff whitespace check passed. Git reported Windows line-ending conversion notices. |

The initial browser run used an ambiguous SVG selector. It now targets the QR alone. An intermediate run completed assertions but shut down MongoDB while tabs still loaded, producing middleware errors. The final run completed cleanly after teardown was reordered. A development lint warning in camera cleanup and a test fixture export warning were resolved.

The browser used reduced motion, desktop dark mode and a 390×844 light mobile viewport with the Ocean accent. Screenshots and account data are synthetic. Clerk SDK identity resolution, native sharing and camera tracks were simulated. ImageKit upload/deletion used backend test doubles. No real camera, OS share sheet, live Clerk webhook, hosted ImageKit, multi-server deployment or full theme matrix was exercised in this step.

## N. Redacted captures

![Incoming notification on the desktop](images/realtime-notice.png)

| Incoming badge | My Veyra ID, masked QR and code | Add Connection |
| --- | --- | --- |
| ![Incoming requests](images/realtime-incoming.png) | ![Mobile owner controls](images/realtime-identity.png) | ![Scan and import options](images/realtime-add.png) |

## O–P. Production blockers and Step 5 test plan

1. Verify transaction topology, majority durability, index creation, migration coverage and rollback on isolated production-like staging. Repeat send versus removal and block under database failover. Verify no orphan upload deletion can affect committed media.
2. Test real Clerk sign-in, session expiry, sign-out, account switching, deletion webhook retries and partial cleanup. Verify real ImageKit private assets, signed URL lifetime and history deletion permissions.
3. Keep the single persistent Node process assumption until a shared Socket.IO adapter, distributed presence, revocation and invalidation are verified together. Put A and B on separate instances and C on an unrelated session. Confirm C receives no events, typing or presence. Simulate lost events between commit and publication. Verify reconnect and focus recovery.
4. Exercise very large incoming queues against API quotas. All incoming pages are read for the badge, so a large backlog can consume the shared request budget. Test rate-limit feedback, burst handling, duplicate and out-of-order delivery, suspended tabs and counters after reconnect.
5. Test physical iOS and Android cameras, permission changes, multiple codes, low light, oversized images, camera close and account switch mid-scan. Verify actual native share sheet cancellation, manual clipboard fallback and QR round-trips after rotation. Previously shared codes should fail discovery.
6. Run keyboard, screen-reader, contrast, reduced-motion and overflow checks across desktop, tablet, mobile, all accents and backdrops. Repeat media sends, history deletion and Appearance Studio workflows in supported browsers. Verify drafts survive revocation and never auto-send.

## Q. Delivery

Step 4 joins Steps 1–3 on the `feature/veyra-private-connections-step-1` branch. No production access, live migration or deployment occurred. Step 5 remains pending.
