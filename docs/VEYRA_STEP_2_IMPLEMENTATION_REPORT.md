# Veyra 3.0 · Step 2 backend implementation report

## A. Scope and architecture

Local Step 2 implementation on the Step 1 feature branch. Express mounts a Clerk-protected connections router at `/api/connections`. The authenticated MongoDB User._id supplies the actor throughout HTTP, relationships, messages and Socket.IO. The Step 1 discovery code, provisioning, profile model, canonical pair model and migration remain the foundation. No UI or notification work is included.

**Release gate.** Verify production transaction support, indexes and socket topology before release. The current UI cannot create connections. A newly registered account sees an empty People list.

## B–C. HTTP contract

All paths in the following table are relative to `/api/connections`. Use the existing Clerk bearer token and JSON. The application sets `Cache-Control: no-store` on API responses. Empty writes take an empty body or `{}`. The server resolves both the actor and the authorized pair. IDs are 24-character hexadecimal strings. Dates use ISO 8601.

| Method and path | Body or query | Success |
| --- | --- | --- |
| GET /me | None | 200 `{veyraId, allowConnectionRequests}` for the caller |
| POST /me/rotate | Empty | 200 same shape with fresh code |
| PATCH /me/preferences | `{allowConnectionRequests: boolean}` only | 200 `{allowConnectionRequests}` |
| GET / | Optional after | 200 page of `{id, revision, user: {_id, fullName, profilePic}, canSend: true}` |
| GET /requests | Required direction=incoming or outgoing, optional after | 200 page of pending items |
| POST /requests | `{veyraId: string}` only | 201 new or 200 same-direction pending item |
| POST /requests/:id/accept | `{revision: number}` | 204 recipient accepts |
| POST /requests/:id/decline | `{revision: number}` | 204 recipient declines |
| POST /requests/:id/cancel | `{revision: number}` | 204 requester cancels |
| POST /:id/remove | `{revision: number}` | 204 either accepted participant removes |
| POST /:id/block | Empty | 204 participant sets own block |
| POST /history/:id/block | Empty, **peer user ID** with visible shared history | 204 block, including a legacy pair with no relationship |
| POST /:id/unblock | Empty | 204 removes caller's flag only |
| GET /blocked | Optional after | 200 page of `{id}` for caller's own blocks |

Except for the history path, `:id` is the relationship ID. Use `user._id` for chat URLs. Each page is `{items, next}`, sorted by relationship ID, up to 50 items. Use `?after=<next>` or `&after=<next>` until next is null. Pending items contain `{id, revision, requestedAt}`. Incoming items also include `user: {fullName, profilePic}`. Outgoing and blocked lists omit peer profiles to prevent discovery through an outgoing request followed by a block. Keep the relationship ID for later actions.

Errors use `{message}`. Handle 400 malformed code, ID, revision, boolean or unexpected write fields, 401 missing authentication, 403 denied messaging or deletion, 404 unavailable connection or unauthorized action, 409 stale state, conflicting update, deleted retry or in-progress upload, 413 oversized attachment, 415 unsupported content, 429 rate limit, and 5xx service failures. A 204 has no JSON body. Unknown, disabled, blocked, self, cooling-down, recipient-limited, reversed pending and already connected targets return the same 404 on submission. A successful request necessarily signals deliverability.

## D–E. State, database and indexes

- Exact normalized code plus current eligibility can create one pending request per canonical pair. A crossed request leaves the original pending. The recipient must explicitly accept. Decline and cancel close the generation. Removal closes an accepted pair.
- A block closes pending or accepted access in the same save. A history-only block can use neutral status `none`. Each member can independently unblock. Fresh consent is required after removal or unblocking. Rotation and opt-out affect future submissions and preserve pending and accepted rows.
- Relationship fields added are `requestedAt`, `retryAfter` and a private numeric `sendFence`. A multikey index on `blockedBy` supports the caller's blocked list. Existing pair uniqueness, membership and request indexes remain. Document saves use Mongoose optimistic concurrency. The API exposes `__v` as a nonnegative integer revision. A stale accept, decline, cancel or remove cannot act on a later generation. Blocks are current safety actions, independent of request generation.
- MongoDB collection `connectionwindows` uses a string primary key and an `expiresAt` TTL index for counters and upload reservations. Startup awaits User, Relationship, Message and ConnectionWindow initialization. No new profile migration is required beyond Step 1.

## F–H. Messaging, discovery and sockets

- `POST /api/messages/send/:id` checks the accepted, unblocked relationship and recipient before Multer. It checks the revision again in the controller, before ImageKit, and during the final database transaction. The authenticated sender overrides any client identity. Denials create no new delivery, message or preview. Text, images, video and retries share this route. There is no socket send endpoint.
- `GET /api/messages/users` returns an array of approved peers only, with `_id, fullName, profilePic`. There is no global fallback, search or profile lookup. The compatibility route returns the full approved list. Prefer the paginated route for new screens.
- Sockets verify Clerk identity, join only the server-assigned user room, and reconnect on token expiry. The account deletion webhook disconnects that user's local sockets. No client-controlled join listener exists. Each `getOnlineUsers` array contains only the recipient's online approved peers. First and last tabs update peers. Acceptance and revocation refresh both sides. Superseded presence reads are discarded.
- Incoming `typing` takes `{receiverId, active}`. The server checks the pair for each permitted attempt and emits `{senderId, active}` to the authorized peer room. A local revision marker drops stale in-flight checks. `newMessage` targets the recipient after commit, with no retry key. `messagesDeleted` targets the actor and, for sender deletion for everyone, the other historical participant. No request notification events are added.

## I. Limits

| Scope | Fixed window or cooldown |
| --- | --- |
| Authenticated actor, code submissions including invalid codes | 10/minute and 40/hour |
| Recipient, new pending requests | 30/hour |
| Actor, code rotation | 3/hour |
| Actor, preference writes | 10/minute |
| Actor, accept, decline, cancel, remove, block and unblock combined | 40/minute |
| Pair after decline or cancellation | 24 hours or 60 seconds respectively |
| Existing process-local routes | 180/minute connections, 240/minute messages, 90/minute sends, 12/minute uploads, 40/minute deletions |
| Socket typing | One attempt per 100 ms per socket |

MongoDB counters survive process restarts and coordinate replicas using the same database. Each key includes the time bucket. TTL deletion can lag without prolonging a quota. Fixed windows allow bursts at boundaries. The broad Express quotas and socket throttles are local. No trusted proxy chain was established for distinct client IPs, so forwarded addresses are excluded from rate-limit decisions. Distributed account abuse remains a risk.

## J–K. Concurrency and history

Each send conditionally increments the pair's sendFence with the original accepted revision and empty blocks, then inserts the message in the same transaction. Removal and blocking write that same document. A transaction that loses the race must recheck the conditions, even if the users have since reconnected. A send that wins can deliver after the sender's transaction commits. The fence does not advance the lifecycle revision.

Request creation conditionally increments the target user's version while matching current code, opt-in and a distinct actor. Rotation and opt-out contend on that user document. The recipient quota and canonical pair save participate in the same transaction. A duplicate pair insert is retried once. The driver handles transient transaction retries. Unsupported topology fails closed for sends and relationship writes.

Private uploads occur outside transaction retries. A keyed upload acquires a 15-minute reservation. Concurrent retries can get 409. A completed authorized retry returns 200 without redelivery. The message request-key index prevents duplicate inserts. Known failed uploads with a returned file ID are discarded by that ID. An ambiguous commit retains the asset to protect potentially committed history. Process crashes, failed cleanup, unknown upload outcomes or an expired reservation can leave orphaned assets. Reconcile them before deleting anything.

`GET /api/messages/conversations` returns visible partner previews with `_id, fullName, profilePic, preview, canSend`. Disconnected history uses “Previous conversation” and an empty avatar. `GET /api/messages/:id` retains the participant and deletion filters. `POST /api/messages/delete` retains `{messageIds, scope: "self" | "everyone"}` and sender-only deletion for everyone. Historical access does not grant new-send permission. Signed media URLs issued for authorized history can remain usable for their validity period.

## L. Files

Created

- `backend/src/controllers/connection.controller.js`
- `backend/src/routes/connection.route.js`
- `backend/src/lib/limits.js`
- `backend/test-support/mongo.js`
- `backend/test/privacy.test.js`
- `docs/VEYRA_STEP_2_IMPLEMENTATION_REPORT.md`

Modified

- `backend/index.js`
- `backend/src/controllers/message.controller.js`
- `backend/src/routes/message.route.js`
- `backend/src/models/relationship.model.js`
- `backend/src/lib/db.js`
- `backend/src/lib/imagekit.js`
- `backend/src/lib/socket.js`
- `backend/src/webhooks/clerk.webhooks.js`
- `backend/test/connections.test.js`
- `backend/test/security.test.js`

## M. Verification

Run from the repository root with both packages installed. The socket tests use the existing frontend socket.io-client dependency. The path below points to the local MongoDB binary used during verification.

~~~powershell
$env:MONGOD_PATH = "$env:USERPROFILE\.cache\mongodb-binaries\mongod-x64-win32-7.0.24.exe"
npm.cmd --prefix backend test
npm.cmd --prefix frontend run build
git diff --check
node --check backend/index.js
node --check backend/src/webhooks/clerk.webhooks.js
~~~

Node 24.2.0 reported **33 passed, 0 failed, 0 skipped** including suite parents. Vite production build, syntax checks and tracked diff whitespace check passed. Without MONGOD_PATH the database suites skip. The Step 1 migration tests used a temporary standalone database. The Step 2 suite used a separate temporary single-node MongoDB 7.0.24 replica set, real Express routes, HTTP requests and Socket.IO clients.

Three synthetic accounts exercised directory isolation, unknown and disabled targets, rotation, malformed input, actor and revision checks, concurrent duplicate and crossed requests, competing acceptance and cancellation, blocking, cooldowns, rates, deletion and media history. Barriers forced rotation and opt-out before the eligibility write, revocation before the send fence, and a competing removal after the send acquired the pair write. Tests also covered a blocked and reconnected upload, idempotent delivery, unauthorized typing, attempted room join, stale sockets, reconnects and multiple tabs.

The replica-set suite substituted Clerk token verification and HTTP identity extraction at the SDK boundary. ImageKit upload and deletion were simulated. The server still resolved real database profiles and applied route guards. Existing controller unit tests use explicit approved filters and mocked persistence. Live Clerk sessions, webhooks, ImageKit uploads, failover, multiple server instances and browser end-to-end flows remain unverified.

## N–O. Infrastructure and remaining risks

- **Production transaction support is unverified.** Repository notes mention Atlas but do not establish the live topology or permissions. Verify a writable replica set or transaction-capable sharded cluster, primary reads, majority durability, collection permissions and all required indexes. Verify Step 1 coverage before rollout. Standalone MongoDB returns 503 for relationship writes and authorized sends.
- The documented deployment uses one persistent Node server. Presence maps, room membership and invalidation are process-local. Before scaling out, coordinate presence, socket delivery and revocation across instances with a shared adapter and invalidation mechanism. Database authorization and counters operate independently of that local state. Already transmitted packets cannot be recalled.
- Session expiration closes the transport. Revocation of a Clerk session before JWT expiry depends on the identity provider and client session handling. Verify this behavior before release. Validate private media delivery, orphan reconciliation and rate limits under real traffic.
- The current People view can be empty, a legacy composer can still attempt forbidden sends, and disconnected chat labels are generic. Multiple blocked entries expose only opaque relationship IDs. A clearer private labeling scheme remains a product decision.

## P. Step 3 frontend integration

1. Use the existing authenticated Axios client with paths relative to its /api base. Keep the caller's code in account-scoped memory. Load /connections/me on demand. Confirm rotation and replace the displayed code from the response. Send a boolean for preferences.
2. Load the connected, incoming, outgoing and blocked pages separately. Filter only fetched authorized profiles. Use the relationship ID as list key, and keep revision as a number. Use a neutral outgoing label with requestedAt. Submit only the exact veyraId. Show the same unavailable message for all 404 submissions.
3. Post the displayed revision on accept, decline, cancel and remove. On 204 reload lists and conversation previews. On 409 discard stale state and refetch before any new action. Never auto-accept a crossed request. Use the history block path only for visible chats without an available relationship ID.
4. Open chats using user._id. Enable the composer only with current canSend permission. On 403 stop retrying, preserve readable history, clear typing and refresh authorization. Show a neutral connection-required state. Preserve the same idempotency key for a genuine send retry.
5. Replace online state with each getOnlineUsers snapshot. Clear it on disconnect, and refresh lists and previews on reconnect and account change. Presence does not grant send permission. Request notification UX and event synchronization belong to Step 4.

## Q. Delivery boundary

Local files only. No production data access, production migration, deployment, commit or push occurred in Step 2. The frontend production build was a local verification step.
