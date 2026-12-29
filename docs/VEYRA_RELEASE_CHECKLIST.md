# Veyra 3.0 release checklist

Hold promotion. Record the approved revision, environment, operator, UTC time, evidence and result beside each gate. Use separate synthetic identities A, B and C. Keep credentials, QR images, codes, tokens, chat bodies and signed URLs out of evidence.

## Before any change

- [ ] Obtain separate approval for staging resources and data handling. Confirm account, cluster, database name, network allowlist, TLS and backup policy in the provider console. Use a sanitized isolated copy with a distinct database role and separate Clerk and ImageKit test tenants. Never point test harnesses at shared resources.
- [ ] Pin a tested Node runtime and lockfiles. Run `npm.cmd --prefix backend ci` and `npm.cmd --prefix frontend ci` in a clean checkout. Repeat the QA report commands. Review new advisories and investigate skipped tests.
- [ ] Vercel frontend root `frontend`, build `npm run build`, output `dist`. Explicitly set VITE_API_URL to the intended HTTPS API origin and VITE_CLERK_PUBLISHABLE_KEY for that environment. Inspect output for fixture markers, local endpoints, embedded secrets and wrong tenant. Only public configuration belongs in Vite.
- [ ] Run `node frontend/scripts/checkRelease.mjs` from the root with the approved HTTPS VITE_API_URL exported in the release job. Reject a nonzero exit. This static check looks for known markers. Independently verify the actual destinations and tenant. Staging builds with test keys should fail this production gate.
- [ ] Render root `backend`, build `npm ci`, start `npm start`. Use NODE_ENV=production, provider PORT, API_URL or RENDER_EXTERNAL_URL for health, exact comma-separated FRONTEND_URL origins. Supply MONGO_URI, CLERK_PUBLISHABLE_KEY, CLERK_SECRET_KEY, CLERK_WEBHOOK_SIGNING_SECRET, IMAGEKIT_PRIVATE_KEY and IMAGEKIT_URL_ENDPOINT via secret management.
- [ ] Enforce one persistent Node process and one replica. Disable autoscaling and avoid overlapping traffic during replacement. Validate HTTPS, WSS upgrade and polling fallback through the actual proxy, allowed and disallowed browser origins, idle timeouts, reconnect, and shutdown. Multiple processes require shared room routing, presence, typing authorization, revocation and deletion tests across workers before consideration.

## Database and rehearsal

- [ ] Confirm replica set with a writable primary or transaction-capable sharded deployment. Inspect `db.adminCommand({hello:1})` through an authorized console and verify driver topology, majority write concern, journaling, primary reads and appropriate snapshot transaction semantics. Prove commit, abort, primary failover, retry and ambiguous completion using disposable staging records. Standalone is unacceptable. Health and readiness alone cannot establish transaction support.
- [ ] Limit runtime access to required database operations and session transactions. Account for automatic collection and index initialization at startup. Verify create/index privileges for migration and startup or pre-provision and validate under the actual role. Review each collection with `getIndexes()`. Require the default unique _id and these ascending indexes.

| Collection | Additional indexes |
|---|---|
| users | unique clerkId, unique email, unique veyraId partial on string type |
| relationships | unique (memberA,memberB), (memberA,status), (memberB,status), (requestedBy,status), blockedBy |
| messages | (senderId,receiverId,createdAt,_id), receiverId, unique (senderId,receiverId,requestKey) partial on string requestKey |
| connectionwindows | expiresAt TTL 0 seconds |

- [ ] Take an encrypted consistent snapshot and verify restore to a separate isolated database. Record restore time, retention, recovery objectives, per-collection counts, opt-outs, deletion flags, message references, index definitions and media inventory. Confirm the previous safe application builds and secret versions are recoverable. Back up media separately.
- [ ] Quiesce writes for cutover. Rehearse on staging first. Inject VEYRA_MIGRATION_URI from the secret manager only after checking the target independently. The script accepts any URI. Run these PowerShell steps individually from the repository root.

```powershell
if (-not $env:VEYRA_MIGRATION_URI) { throw "Missing approved migration target" }
node backend/scripts/migrateConnections.js --dry-run
if ($LASTEXITCODE -ne 0) { throw "Stop for review" }
```

- [ ] Compare scanned count with baseline. Stop on duplicates, invalid codes, unexpected missing fields, invalid preference types or index conflicts. Obtain operator approval before each apply. The script creates User indexes only.

```powershell
node backend/scripts/migrateConnections.js --apply
if ($LASTEXITCODE -ne 0) { throw "Keep writes paused and investigate" }
node backend/scripts/migrateConnections.js --dry-run
if ($LASTEXITCODE -ne 0) { throw "Verification failed" }
Remove-Item Env:VEYRA_MIGRATION_URI
```

- [ ] Require remaining, missingIds, missingPreferences, invalidIds and duplicateGroups all zero. Compare original IDs, existing codes and preferences privately. Verify unchanged histories, deletion flags, relationship states and no implicit grants. Rehearse partial completion and rerun on staging. Never replace populated codes to resolve conflicts automatically.

## Live staging and device sign-off

1. Register A and B in separate browser profiles, open a second B tab and sign in C separately. Verify signup webhook and fallback create one identity each, sign-out, reload, account switching, token expiry and Clerk session revocation. Record actual HTTP denial and socket close delays. Check account changes during upload, QR scanning, pending request and open chat. Inspect URLs and storage locally for leakage.
2. Configure Clerk signed user.created, user.updated and user.deleted events at `/api/webhooks/clerk`. Use provider test delivery and replay. Check invalid signatures give 400. Delete only a disposable staging identity with pending and accepted rows. Verify sockets close, rows are removed, history survives and retries reconcile after a controlled staging outage. Check out-of-order delivery and monitor 503 retries.
3. With A and B unconnected, verify text and multipart denial before upload. Request, accept, send both ways, check typing/presence, then remove, block and unblock. Check C sees no profiles, events, history or media. Test retry and bulk deletion for self and everyone. Disconnect and reconnect during changes. Confirm silent recovery and no access after revocation.
4. Upload a small authorized image and supported video. Verify private flags, thumbnail, playback, unsigned denial and fresh signed delivery from participant history. Confirm C cannot mint a URL. Test a copied bearer URL immediately and after the configured 3600 seconds plus clock skew. Check provider cache behavior. Previously issued links may remain usable. Message deletion removes references for everyone without guaranteeing provider erasure.
5. Interrupt an upload before commit, revoke consent, and simulate an ambiguous response. Compare private asset inventory against committed references and active upload leases. Hold uncertain files for review, recheck after transaction resolution and lease expiry, and verify deletion only on confirmed disposable orphans under approved retention rules. Confirm cleanup alerts and provider deletion independently.
6. On physical iPhone Safari and Android Chrome over HTTPS, record OS and browser versions. Check portrait, landscape, zoom, safe areas, keyboard, chat back navigation and attachment picker. Deny, allow, interrupt, reopen and close camera, switch accounts during permission prompt, verify camera indicator stops. Scan another screen and import photos. Confirm input only, then submit explicitly. Rotate and retest the old code. Test native share success, cancellation, clipboard denial and manual selection.
7. Use VoiceOver, TalkBack and a desktop screen reader with keyboard only. Verify names, reading order, focus return, Escape, live status, errors, badges and contrast across themes. Check reduced motion, touch targets, slow/offline states and long lists in supported Chrome, Edge, Firefox and Safari versions.

## Approved deployment and rollback

- [ ] Record product, security, QA, infrastructure and database sign-off. Obtain explicit release authorization. Keep traffic in maintenance until migration, indexes, compatible backend and frontend are verified. Avoid routing old clients to public discovery endpoints.
- [ ] Smoke test /health and /ready, unauthenticated 401, empty directory, synthetic approved chat, private media, C isolation, remote revocation and reconnect. Monitor transaction errors, webhook failures, socket churn, 429/503 rates, upload cleanup, latency and database load. Stop promotion on unexpected grants or data changes.
- [ ] On failure pause writes and isolate traffic. Drain sockets. Restore only a previously verified private-connection-compatible backend and matching frontend, then repeat denial and history smoke tests before reopening. If none exists, stay in maintenance. Never roll back to public People or unrestricted messaging. Preserve additive fields, indexes, revocations and consent history. For confirmed corruption restore separately, reconcile post-snapshot writes and privacy changes, validate and obtain explicit recovery approval before switching. Reconcile webhook backlog and media separately.
