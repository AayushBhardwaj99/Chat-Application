# Veyra 3.0 — Private Connections

## Step 1 of 5 · Backend foundation and database architecture

**Implemented and verified locally. Privacy enforcement is pending.** The People directory still lists other accounts for signed-in users. Users can still send messages and media without mutual approval. Online presence is broadcast globally, and typing events do not check connections. Step 1 is unsuitable for a standalone privacy release.

The [Private Connections specification](VEYRA_PRIVATE_CONNECTIONS_SPEC.md) defines the five steps. This report covers the local Step 1 changes and their verification.

## A–B. Architecture and account provisioning

The React and Vite frontend uses HeroUI, Zustand and Socket.IO. The Express backend verifies Clerk identities, stores accounts and messages in MongoDB through Mongoose, and uses ImageKit for media. The Chats sidebar derives previews from message history. People calls `GET /api/messages/users`.

Clerk's verified user ID maps to `User.clerkId`. The existing MongoDB `User._id` identifies message participants, socket rooms and relationship members. A Veyra ID serves only as a discovery code.

Verified Clerk creation and update webhooks and the first authenticated request now share `provisionUser()`. The fallback fetches a Clerk profile only when the local account is missing. New accounts get their code and preference on insert. If concurrent inserts hit a Clerk or email uniqueness constraint, provisioning looks up the same Clerk identity again. Existing accounts receive missing values through conditional writes that preserve assigned codes and explicit opt-outs.

## C–D. Veyra IDs and profile fields

| Field | Behavior |
| --- | --- |
| `veyraId` | Server-generated string in the form `VY-XXXX-XXXX-XXXX`. Legacy documents can temporarily omit it. |
| `allowConnectionRequests` | Boolean that defaults to true. An existing false value survives provisioning and migration. |

Node's `crypto.randomBytes(12)` supplies 12 independent bytes. The low five bits of each byte select uniformly from `0123456789ABCDEFGHJKMNPQRSTVWXYZ`, giving 60 random bits. Normalization trims outer whitespace and uppercases ASCII input. Validation requires all three groups and hyphens. A duplicate on the Veyra ID index triggers another attempt, up to five total.

Mongoose excludes both fields from default queries and JSON serialization. The provisioning helper strips them from existing lean profiles. People and conversation previews use explicit field projections.

## E–F. Relationship model and indexes

One document represents an unordered pair. The model sorts distinct ObjectIds into immutable `memberA` and `memberB` fields during new-document validation. It stores `requestedBy`, `status`, directional `blockedBy` entries, timestamps and `respondedAt`. Mongoose optimistic concurrency protects document saves.

The model supports `none`, `pending`, `accepted`, `declined`, `cancelled` and `removed`. The neutral state supports blocking before a request. Validation rejects blocks from unrelated accounts, duplicate block entries and blocked pairs in pending or accepted states. The internal `canMessage()` query requires an accepted pair and an empty block list. HTTP and Socket.IO handlers do not call it yet.

| Collection | Index keys | Purpose |
| --- | --- | --- |
| Users | `veyraId` | Unique for strings, allowing multiple missing or null legacy values |
| Relationships | `memberA, memberB` | Unique stored pair |
| Relationships | `memberA, status` and `memberB, status` | Membership queries from either side for incoming and accepted lists |
| Relationships | `requestedBy, status` | Outgoing requests |

Startup awaits initialization of both models. MongoDB enforces uniqueness on the stored order. Raw writes and query upserts can bypass document validation, so future writers must call `canonicalPair()` before building filters and enforce valid transitions atomically.

## G–H. Migration and verification commands

Run these PowerShell commands from the repository root. The example targets a local development database. The migration reads `VEYRA_MIGRATION_URI` explicitly.

~~~powershell
$env:VEYRA_MIGRATION_URI = "mongodb://127.0.0.1:27017/veyra_dev"
node backend/scripts/migrateConnections.js --dry-run
~~~

The dry run disables automatic collection and index creation. It reports scanned accounts, missing codes, missing preferences, invalid codes and duplicate groups. Both modes stop with a nonzero exit code if invalid or duplicate IDs require review.

~~~powershell
node backend/scripts/migrateConnections.js --apply
node backend/scripts/migrateConnections.js --dry-run
~~~

Apply creates the user indexes, reads accounts in batches of 250 and fills only missing or null values. It reports the number of incomplete accounts remaining. Interrupted runs can resume by repeating apply. The follow-up dry run should report zero missing fields, invalid IDs and duplicate groups. The migration writes only to users and creates no relationships.

~~~powershell
$env:MONGOD_PATH = "$env:USERPROFILE\.cache\mongodb-binaries\mongod-x64-win32-7.0.24.exe"
npm.cmd --prefix backend test
npm.cmd --prefix frontend run build
~~~

The binary path above was available on the development machine. The integration suite launches its own temporary loopback MongoDB instance and skips that suite if `MONGOD_PATH` is unset.

## I–J. Implementation files

| Created | Purpose |
| --- | --- |
| [veyraId.js](../backend/src/lib/veyraId.js) | Generation, normalization, validation and retries |
| [provisionUser.js](../backend/src/lib/provisionUser.js) | Shared provisioning and conditional backfill |
| [relationship.model.js](../backend/src/models/relationship.model.js) | Pair validation, indexes and authorization query |
| [migrateConnections.js](../backend/scripts/migrateConnections.js) | Migration CLI |
| [connections.test.js](../backend/test/connections.test.js) | Unit and database tests |

| Modified | Purpose |
| --- | --- |
| [user.model.js](../backend/src/models/user.model.js) | Private fields, serialization and partial unique index |
| [auth.middleware.js](../backend/src/middleware/auth.middleware.js) | Authenticated provisioning fallback |
| [clerk.webhooks.js](../backend/src/webhooks/clerk.webhooks.js) | Shared profile provisioning after signature verification |
| [db.js](../backend/src/lib/db.js) | Await model initialization before listening |
| [security.test.js](../backend/test/security.test.js) | Mock the recipient existence lookup in the existing message retry test |

## K. Recorded verification

**18 tests passed, 0 failed, 0 skipped** on Node.js 24.2.0 with MongoDB 7.0.24. The Vite production build and `git diff --check` passed.

| Evidence | Coverage |
| --- | --- |
| Unit and simulated tests | Format, alphabet, normalization, invalid input, retry limits, unrelated duplicate errors, pair symmetry, invalid members and self-pairs |
| Real isolated MongoDB | Unique index collisions and recovery, reversed duplicate pairs, acceptance and blocking, concurrent signup and legacy provisioning, opt-out preservation, directory and preview projections |
| Migration CLI against synthetic records | Read-only dry run, conflict refusal, repeated apply, stable IDs, history and deletion flag preservation, no automatic connections |
| Existing regression tests | Signed-out rejection, message validation, history, deletion, media presentation, rate limiting, delivery and retry behavior |

The concurrency tests supplied synthetic Clerk-style profiles to the shared helper. Live Clerk sign-in, signed webhook delivery, production indexes and full multi-account behavior remain unverified.

## L–N. Step 2 handoff and production status

1. Add authenticated request, approval, removal, blocking, rotation and preference handlers. Check the actor, expected state and version in atomic updates. Rate-limit code submissions.
2. Restrict `getUsersForSidebar` in the message controller. Preserve participant access to authorized history and deletion actions.
3. Gate text and media sends before upload and coordinate the final write with revocation. Verify transaction support on the target MongoDB deployment before choosing a concurrency strategy.
4. Replace global presence broadcasts in `socket.js` with authorized delivery. Check typing permissions and refresh access after removal, blocking and reconnects.
5. Verify with three isolated accounts, including direct HTTP and socket requests, stale sessions and concurrent revocation.

**Step 1 ended locally.** No production migration, deployment, commit or push occurred. The frontend and request lifecycle remain outside this implementation.
