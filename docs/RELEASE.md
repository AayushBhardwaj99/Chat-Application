# Veyra release checklist and QA record

**Release decision — hold promotion pending staging sign-off.** The candidate builds and local checks pass. Two independent Clerk test sessions, real ImageKit delivery and an operator with access to deployment and backup settings are still required for the remaining gates.

## Release candidate

Vercel serves the Vite client. Render runs Express and Socket.IO in one persistent Node process. Clerk authenticates users and sends signed account webhooks. MongoDB stores application profiles and message history. ImageKit stores attachments. See the [architecture, feature tour and setup instructions](../README.md) and [security findings](../SECURITY-REVIEW.md).

The candidate adds database-aware readiness, bounded shutdown, database and socket error events, a render error boundary, a backend-session retry screen, a catch-all client route, corrected favicon and sharing metadata. The backend runs JavaScript directly. Its unused shell-based build script was removed.

Message sends now accept an optional UUID in the Idempotency-Key header. A partial unique index on senderId, receiverId and requestKey protects inserts, including concurrent retries. A replay returns the original visible message without emitting a second event. The current composer reuses its last outstanding key for a matching draft within the open session. A page reload or intervening send can discard this key. Concurrent media requests can upload two files before the database chooses the winning insert.

## Verification record

| Check | Result and scope |
| --- | --- |
| Frontend build | Vite 8.4.6 produced the production bundle. Entry JavaScript was 471.13 kB raw and 146.58 kB gzip. |
| Backend tests | Nine Node tests passed, including retry replay, signed-out route rejection, sender attribution, ownership filters, mixed-deletion checks, rate limiting, media validation and signed URL generation. |
| Real database | Production mode started against isolated MongoDB 7.0.24. Readiness returned 200 while connected and 503 after loss of the database. The signed-out conversations endpoint returned 401. |
| Three-user database exercise | Two concurrent sends with one key yielded one record and HTTP 201/200. Opposite-direction messages, unrelated-user history isolation, mixed-ownership bulk rejection, self deletion and sender deletion passed against the same database. Used synthetic profiles at the controller boundary. |
| Chrome and Edge | Local production sign-in rendered without horizontal overflow at 320×700, 375×812, 390×844, 430×932, 768×1024, 820×1180, 1366×768 and 1920×1080. Both rendered the fallback route. An initial fresh-context Chrome run timed out waiting for Clerk after one successful signed-out redirect and refresh. |
| Secrets and assets | Compared configured backend private-key, secret and database URI values against generated JavaScript without printing them. No exact matches. The landing screenshot and logo are repository assets. |
| Public deployment before release | HTTPS GET to the deployed Vercel auth route returned 200. Render health returned an OK response. These probes exercised the already deployed revision. |
| Previous performance baseline | Phase 10 measured 500-message conversation opening at 101 ms desktop and 87 ms mobile median in a local fixture. Eight identical socket deliveries caused one refresh. These figures are historical lab measurements. |
| Current signed-in UI fixture | Production-optimized Chrome fixture at 390 and 1366 px with simulated Clerk, HTTP and sockets. Failed sends retained their draft and reused the same key on retry. All 13 accents, nine outer background selections, three chat styles, light mode, slider keyboard input, refresh persistence and reset passed. |
| Previous feature coverage | The Phase 10 fixture exercised sending, receipt, deletion, attachments, the nine backdrops, three chat styles, themes, navigation and persistence. Actual provider sessions, device keyboards, all accents, blur/dim/reset and signed media still require candidate-level staging sign-off. |

## Deployment checklist

1. Build from one reviewed commit with committed lockfiles. Run npm ci in both directories, npm test in backend, and npm run lint and npm run build in frontend. Use Node 22.12 or later.
2. In Vercel select frontend as the root and dist as output. Set the two public build variables listed in [frontend/.env.example](../frontend/.env.example). Confirm the published origins, social preview URL, favicon, deep-link refresh and headers on the preview deployment.
3. In Render select backend as root, npm ci as the build command and npm start as the start command. Set NODE_ENV to production. Configure [backend/.env.example](../backend/.env.example) using the hosting provider’s secret store. Set FRONTEND_URL to the exact frontend origins. The existing cron uses API_URL or RENDER_EXTERNAL_URL for its health request.
4. Verify MongoDB credentials, network access and backup configuration in the actual provider console. Confirm the message indexes, especially the partial unique request-key index, are built before enabling retries in the released frontend. Verify the Clerk webhook signing secret and delivery history. Check ImageKit permissions and legacy asset delivery policy.
5. Release the backend before the frontend. Older clients can omit the request key. Test the new frontend against the deployed backend with dedicated test accounts before moving public traffic.
6. Configure an external HTTPS check for /ready. Use /health for process liveness. Watch database_connected, database_disconnected and socket_connection_error events and provider HTTP 5xx/429 metrics. Alert on repeated readiness failures, reconnect spikes and media errors. An in-process cron cannot independently monitor an offline process.

## Backups and rollback

Record the previous successful Vercel deployment, Render revision, environment configuration version and database backup timestamp. Enable scheduled database backups with a retention period agreed by the operator. Restore a snapshot into an isolated database and verify representative profile, history and deletion records. Inventory ImageKit retention separately. The database stores media references.

If release smoke tests fail, restore the prior Vercel frontend first, then the previous compatible Render backend. Keep the additive request-key index and existing data during application rollback. Confirm readiness, protected access and two-user messaging again. Use a database restore only for an independently confirmed data-loss incident and verify the restore in isolation first.

## Open release gates

- **P0 — staging sign-off.** With two dedicated Clerk accounts, complete sign-up, sign-in, sign-out, refresh, cross-tab presence, typing, sent/received text, signed image/video playback and deletion. Confirm unauthorized and expired delivery links are denied under actual provider settings. Record native iOS keyboard and Android composer behaviour.
- **P1 — reliability.** Repeat with throttled and offline clients. Disconnect after a send, retry the draft, then verify a single saved message and matching histories on both accounts. Exercise session expiry, reconnect and concurrent conversation switching. Verify all accent choices, backdrop controls, reset and persistence with both accounts. Validate backup restore and operator alerts.
- **P1 — scale and privacy.** Long histories are loaded in full. Multi-instance presence and throttling would require shared state. Private media and legacy files require provider-side verification.
- **P2 — resilience.** Consider a persistent per-draft outbox and cleanup of orphan uploads. Capture real-user latency and accessibility feedback after release.

## Changed files

- Backend lifecycle and monitoring: backend/index.js, backend/src/lib/db.js, backend/src/lib/socket.js, backend/package.json.
- Retry handling and tests: backend/src/models/message.model.js, backend/src/controllers/message.controller.js, backend/test/security.test.js, frontend/src/store/useChatStore.js.
- Frontend branding and recovery: frontend/index.html, frontend/src/App.jsx, frontend/src/main.jsx.
- Documentation: README.md, SECURITY-REVIEW.md and docs/RELEASE.md.
| Browser compatibility detail | Scope |
| --- | --- |
| Firefox and WebKit on Windows | Playwright Firefox and WebKit each passed sign-in layout at 390×844, 820×1180 and 1366×768 and rendered the 404 route. |
| Mobile Safari, desktop Safari and mobile Chrome | Native applications and physical keyboards remain unverified. Desktop viewport checks and the Windows WebKit engine cover only part of this behaviour. |
