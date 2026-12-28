Veyra 3.0 — Private Connections: implementation reference
Status: proposed engineering contract, not a description of verified repository contents. The existing UI reportedly has Chats and People tabs, a public People directory, Clerk authentication, MongoDB, real-time messaging, and text/image messages. Codex must inspect the actual repository before choosing files, libraries, or APIs. Preserve the current UI, appearance preferences, authentication, existing messages, and deployment architecture. Do not expose credentials, use production data for tests, or deploy without explicit approval.
1. Product problem and target
Currently, a newly registered account can reportedly see every other account and initiate messages without consent. Veyra should instead allow direct messaging only after a mutually approved connection. Users must not be globally discoverable by name, email, internal database ID, or Clerk ID. No phone number required for discovery. This is access-control and discoverability privacy, not end-to-end encryption.

Example: A shares their Veyra ID with B outside the app. B enters A's exact ID and sends a request. A accepts; both can then send messages. C, who has not been approved, cannot list their profiles or send messages to them even by manipulating API requests or socket events. No manual exchange of two codes is necessary. A code alone never grants messaging access.
2. Staged delivery and release boundary
Step	Scope	Deliverable
1	Backend data foundation	Secure IDs, identity mapping, relationship model, indexes, migration and focused tests
2	Backend connection workflow and enforcement	Request lifecycle, rotation, privacy controls, removal/blocking, directory restriction, authenticated HTTP/socket enforcement, private presence, request limits and API tests
3	Frontend experience	Replace People with private Connections, request tabs, Add Connection, My Veyra ID, composer permission states, loading/error/empty states, mobile and accessible controls
4	Realtime UX and finishing	Private request notifications/badges, synchronization and reconnection, copy/share/QR, request preferences UI, polish and integration tests; recheck all enforcement
5	Final testing	Full multi-account end-to-end, security, concurrency, migration, responsive, regression and release-readiness verification
Steps 1–4 are local or isolated staging work, not individually releasable changes. Do not ship a half-connected system. The existing public directory/send behavior is not necessarily fixed by Step 1; explicitly report this. Before any production release, all new entry points must enforce permissions, legacy bypasses must be removed, and Step 5 launch blockers must be resolved. Work in small reviewable changes; do not overwrite unrelated user edits. No commit, push, deploy, or live data migration unless explicitly authorized.
3. Veyra ID design
- Example: VY-K7MX-9P4R-3T8N (illustrative, not a real account ID).
- Suggested alphabet: 0123456789ABCDEFGHJKMNPQRSTVWXYZ (32 characters, avoids I/L/O/U). Generate 12 independent uniformly random characters from this alphabet using the server's cryptographic RNG. This gives 60 bits of randomness; enforce uniqueness with a database unique index and retry only genuine code collisions with a bounded retry limit. Do not use Math.random, sequential IDs, timestamps, names, email, or Clerk identifiers. A longer code is acceptable if justified.
- Canonical form: uppercase, exact VY-XXXX-XXXX-XXXX structure using the allowed alphabet. Normalize pasted lowercase/outer whitespace; optionally accept explicitly documented unhyphenated input, but reject malformed input and do not silently reinterpret arbitrary characters. Do not perform prefix or fuzzy lookup.
- Stable internal user identity (existing canonical user identifier mapped from verified Clerk identity) must be separate from a rotatable Veyra ID. Never use the discovery code for authentication, authorization, or as a conversation/relationship primary key.
- Generate once per account, including existing users. Repeated provisioning or webhook delivery must not rotate the code. Concurrent provisioning must be safe. Later rotation generates a new unique code atomically and invalidates the old code for new lookup; approved relationships, history and existing requests remain keyed to stable identities. An already-created pending request is not cancelled by rotation under the proposed policy.
- Return a user's current code only to that user (or explicit authorized share UI). Do not include it in public profile DTOs, directory responses, logs or unrelated socket payloads. QR codes later contain only the discovery ID or a trusted app invite URL carrying it, never an auth token. No public unauthenticated lookup.
- Code guessing protection is a Step 2 requirement. Entropy alone is not a substitute for rate limits or approval. If a code is leaked, the owner can rotate it or disable requests.
4. Suggested data model (adapt to repo)
Existing user/profile
Add a veyraId field to the existing canonical application profile (or equivalent name) and a unique index. Add allowConnectionRequests (default true) if consistent with the app's schema. Avoid duplicating Clerk user records or creating a second user source of truth. Internal IDs remain stable. No codes in unrestricted responses; inspect existing serializers/projections when adding the field.
One relationship document per unordered pair
Prefer a single canonical relationship record to avoid inconsistent request, connection and block collections. The repository may justify a different equivalent design, but document its atomicity and invariants.

Illustrative record (not literal implementation code):
{
  "memberA": "stable-user-A",
  "memberB": "stable-user-B",
  "status": "pending",
  "requestedBy": "stable-user-A",
  "blockedBy": [],
  "createdAt": "date",
  "updatedAt": "date",
  "respondedAt": null,
  "version": 1
}
- Sort the two stable IDs using a consistent canonical comparator; enforce a unique compound index on (memberA, memberB) or equivalent canonical key. Reject self-pairs. Use the existing ID type and avoid unsafe concatenation.
- Status values: pending, accepted, declined, cancelled, removed. A block is an independent directional flag (e.g. blockedBy) so both users may block independently and one cannot unblock for the other. Support a neutral/no-request record for blocking an unconnected account if needed (e.g. none). No active accepted relationship survives a block; removing a block does not restore access automatically.
- Only the recipient of a pending request can accept/decline; only sender can cancel. Explicit acceptance is required even when both users attempt to send requests concurrently. No duplicate or auto-accepted cross requests. Either party may remove a connection; a new request/acceptance is needed to reconnect. Blocking invalidates an active connection or pending request; unblock removes only the actor's own block.
- Messaging is permitted only when the pair is accepted AND neither participant has blocked the other, and the authenticated actor has the relevant permissions. A missing pair denies new messaging. Use atomic compare-and-set updates/unique indexes or transactions as appropriate. For later send/revocation races, define an authorization consistency strategy so new sends after committed revocation are denied; avoid a stale cache bypass. Any transactions require support from the actual MongoDB deployment; report constraints instead of assuming.
- Add indexes to support listing incoming/outgoing/accepted records efficiently based on actual query shapes; avoid speculative over-indexing. No relationship data for unrelated users is returned to a requester.
5. Legacy accounts and historical messages
- No auto-connection between all users, or between users simply because they have historical conversations. Existing account creation and sign-in must remain functional.
- Preserve historical messages, attachments, ownership and per-user deletion flags. Historical reads remain limited to existing authorized participants, even without an accepted connection. Historical conversation previews can remain under Chats; they cannot be used to discover unrelated users or bypass new-send checks.
- Proposed policy: a disconnected or blocked participant may still read their previously authorized history and use existing permitted deletion actions, but cannot send new messages, emit typing indicators, receive new private presence information, or see unrelated profiles. If a stricter retention policy is desired later, make it an explicit product decision rather than silently deleting history.
- Migration should be idempotent, batched, restart-safe, and use conditional updates for users with no valid code. Dry-run reports counts only, not raw codes or personal details. Do not silently overwrite existing IDs or repair collisions without reporting. Plan safe index creation in the presence of legacy missing/null values (e.g. partial unique index during rollout, then validate full coverage). A dry run must not write or create indexes.
6. Future API and realtime contract (for Steps 2–4, not Step 1)
Names below are illustrative. Follow the repository's API conventions, auth middleware, store and error formats. Every caller is authenticated and identified server-side.
- GET /me/connection-code — own discovery code/preferences only.
- POST /me/connection-code/rotate — rotate own code with throttling.
- PATCH /me/connection-preferences — owner controls new requests.
- GET /connections — accepted connections only; return minimal authorized profile info, paginated as needed.
- GET /connection-requests?direction=incoming|outgoing — actor's own pending requests; limited profile info.
- POST /connection-requests — exact code only; do not add a public lookup or accept an arbitrary target user ID as a shortcut. Generic unavailable result for unknown, disabled or blocked targets as appropriate; no target email, private metadata or online status before acceptance. The intended recipient may see the requester's limited display name/avatar to decide.
- Accept/decline/cancel endpoints target an actor-authorized request; remove connection and block/unblock actions enforce ownership and direction. Return safe error responses, not internal IDs of unrelated users. Block responses should not explicitly reveal that another user blocked the caller.
- All text, image/media sends, socket events, typing, presence and conversation discovery paths must check current authorization; no client-only gating. Direct API/socket use cannot bypass it. Restrict any upload path that can be used to send media to a stranger. Private media/history remains governed by authorized access rules.
- Private real-time request created/updated, relationship updated and preference updates as appropriate; only involved authenticated users receive events. Remove access on block/removal and ensure stale room subscriptions cannot receive newly private events. Never broadcast connection lists, codes, or presence globally. Refetch authoritative state on reconnect and deduplicate events.
- Rate-limit by authenticated actor and, where appropriate, source/network and recipient, using existing reliable shared infrastructure where available. Prevent code guessing, recipient spam and repeated decline/blocked request probing. Do not rely on CORS or the UI as security boundaries.
7. UI specification (Steps 3–4)
Keep existing Veyra Crimson Silk desktop shell, light/dark mode, accents, HeroUI components, nine backdrops, and mobile navigation. Rename People to Connections or retain the tab label if space requires it; it must never display a global directory.
- Connections view: Connected, Incoming requests, Sent requests; accessible counts and empty states. Search filters only the current authorized list. New chat button opens connections/add flow, never a global directory.
- New user empty state: “Great conversations start with a connection.” Supporting text: “Share your Veyra ID or enter a friend's code to connect.” Actions: Add connection, Share my Veyra ID.
- Add Connection modal: exact code field, paste support, send request, loading/error/sent states; no arbitrary global search.
- My Veyra ID in profile: own code, copy/share, QR, regeneration confirmation, allow-new-requests setting. Clearly communicate rotation does not remove approved connections.
- Chat UI: existing historical conversation is readable when authorized; disable new message composer when connection is absent/removed/blocked, with neutral wording and a connection action when allowed. No UI disclosure of who blocked whom. Backend remains authoritative. Update both clients when relationship changes.
8. Test reference
Use three synthetic accounts A, B, C and isolated data. Step 1 focused tests: code format, normalization, invalid input, generated-code uniqueness index, simulated collision and retry, stable repeated/concurrent provisioning, canonical pair symmetry, self-pair rejection, duplicate pair prevention, migration dry run and rerun, and no accidental serialization of own code into existing directory payloads. Where integration infrastructure is unavailable, distinguish mocks/unit tests from real DB tests; do not claim unrun tests passed.

Step 5 scenarios (later): A/B request then accept, C denied direct HTTP/socket sends and unrelated reads, duplicate/cross requests, decline/cancel/remove/block/unblock, request toggle, code rotation, rate limits, media send restrictions, private presence, reconnect synchronization, stale events, history and deletion preservation, mobile/theme behavior, clean production build, safe rollout and rollback. Test with deliberately manipulated authorized test requests as well as normal UI flows. No live destructive tests.
9. Step 1 deliverable boundary
Implement only secure ID utilities, stable provisioning hooks, data model/indexes, safe migration and focused tests, plus an internal reusable pair/authorization predicate if helpful. Do not expose new public APIs, implement request handlers, change People UI, build QR features or ship to production. Existing serializers must not accidentally expose new fields. Prepare a concise handoff with actual files, schema choices, migration dry-run command, test output, unverified items, unresolved legacy exposure, and proposed integration points for Step 2. If a repo constraint changes this design, record why and preserve the privacy invariants.