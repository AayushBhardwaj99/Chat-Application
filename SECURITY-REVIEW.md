# Phase 11 findings before implementation

| Severity | Evidence in the audited revision (1263924) |
| --- | --- |
| High | ImageKit uploads return durable delivery URLs. Message reads check participation, but the application does not authorize requests to the CDN. Existing provider delivery settings require verification. |
| Medium | The send controller accepts blank or non-string text and does not verify recipient existence before uploading. |
| Medium | Multer trusts the declared media type and buffers up to 25 MiB. Routes and typing events have no application-level throttling. |
| Medium | Authentication error logging includes an Axios error object. Backend handlers log provider errors that may contain sensitive data. |
| Low | The frontend host lacks explicit frame, referrer and MIME-sniffing policies. |

Clerk supplies the HTTP identity. Socket rooms use server-derived database user IDs. Message queries constrain both participants. Bulk deletion validates the entire requested set and requires sender ownership for global deletion. Appearance preferences are browser-local. No raw HTML rendering or end-to-end encryption claim was found in frontend/src. The server can read message content.
## Implementation and verification

The backend now validates message text and recipient IDs, checks recipient existence before storage, bounds multipart requests, checks the media signature against the declared format, and caps image dimensions at 40 megapixels. Uploads use random storage names. New files are private. Authorized history and send responses issue one-hour signed delivery URLs. Private video posters use their own signatures. Text remains React-rendered. History visibility and deletion ownership rules remain server-side.

Authenticated message routes allow 240 requests per user per minute, with narrower limits for sends (90), multipart uploads (12) and deletions (40). Auth checks have a per-user limit of 60 per minute after identity resolution. Limits are local to one process. Typing events are throttled per connection. Socket transports reconnect at token expiry to obtain fresh credentials. Authenticated directory users continue to see directory-wide presence.

The API sets no-store for private responses and suppresses parser and provider error details. Vercel headers restrict framing, object embedding and base URLs. Neither reviewed environment file was tracked. Example files contain placeholders. A pattern scan is limited to recognizable secret formats.

The frontend development dependency audit originally reported a critical Vite advisory. Vite now resolves to 8.4.6. The backend audit reported two moderate findings on the development-only nodemon dependency path. Pinning nodemon to 3.1.11 resolved them. Both npm audits reported zero remaining advisories at the time of this run. New backend runtime dependencies are express-rate-limit, file-type and image-size.

Eight local Node regression tests passed. Tests use three synthetic identities and mocked database and provider boundaries. They cover signed-out route rejection, history filters, verified sender identity, recipient room targeting, mixed-ownership deletion, upload rejection, content validation, expiring URL generation and rate limiting. The frontend production build passed. Lint reported the existing App.jsx effect warning.

## Production checks still required

Verify Clerk token expiry and revocation, real socket reconnection, upload and playback, and signed/unsigned CDN delivery using dedicated staging accounts. Configure the ImageKit delivery endpoint for custom paths. Review existing assets and provider settings before enforcing signed-only delivery for legacy images and videos. A previously shared URL can remain accessible until provider settings and caches have been addressed. A signed URL is shareable until expiry. Reopening chat refreshes its URLs. Long-open conversations can encounter expired media.

Verify deployed HTTPS/WSS, database role grants, backup and at-rest encryption, and provider retention in their respective consoles. The API processes readable message text. There is no end-to-end encryption. Confirm applied frontend headers after deployment. Multi-instance deployments require a shared limiter store for a global quota. The auth limit currently follows profile resolution. Phase 12 introduced server-side deduplication for sends carrying a request key. The browser retains the last pending key in memory. Media validation checks identifiers and dimensions, not complete decoding or malware scanning. Full multi-account staging verification remains open.
.gitignore
backend/index.js
backend/package-lock.json
backend/package.json
backend/src/controllers/message.controller.js
backend/src/lib/db.js
backend/src/lib/imagekit.js
backend/src/lib/socket.js
backend/src/middleware/auth.middleware.js
backend/src/middleware/upload.middleware.js
backend/src/routes/auth.route.js
backend/src/routes/message.route.js
backend/src/webhooks/clerk.webhooks.js
frontend/package-lock.json
frontend/src/components/chat/MessageBubble.jsx
frontend/src/components/chat/MessageVideo.jsx
frontend/src/hooks/useSelectedConversation.js
frontend/src/lib/imagekit.js
frontend/src/store/useAuthStore.js
frontend/vercel.json
Additional new files include backend/.env.example, frontend/.env.example, backend/src/lib/security.js, backend/test/security.test.js and this report.
