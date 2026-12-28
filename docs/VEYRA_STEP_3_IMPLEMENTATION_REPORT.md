# Veyra 3.0 · Step 3 frontend implementation

**Local implementation complete.** Users can exchange an exact Veyra ID, request and approve a connection, start a chat, and revoke access. Existing participants can read and delete permitted history after access ends. The [Step 2 backend report](VEYRA_STEP_2_IMPLEMENTATION_REPORT.md) defines the API used here.

## A–B. Frontend architecture and entry points

React and Vite render the existing floating chat window. ChatSidebar now offers Chats and Connections. Connected, Incoming and Sent share its scroll region. The plus button and welcome action lead to the approved picker or the exact-code dialog. The profile shield, Clerk menu action and empty state open My Veyra ID. ConnectionList reuses ConversationRow and HeroUI avatars and menus. ConnectionDialog uses the HeroUI modal, with distinct confirmation views.

## C. API integration

The authenticated Axios instance already includes /api. All paths below are relative to it.

| UI operation | HTTP request | Expected behavior |
| --- | --- | --- |
| Approved peers | GET /connections | Open chat with user._id. Keep id and revision for relationship actions. |
| Incoming and Sent | GET /connections/requests?direction=incoming or outgoing | Incoming includes a limited profile. Sent uses a neutral title and timestamp. |
| Submit | POST /connections/requests with {veyraId} | 200 and 201 close the form and show the same success. All 404 responses share one unavailable message. |
| Accept, decline, cancel | POST /connections/requests/:id/accept, /decline or /cancel with {revision} | Wait for 204. Refresh lists and previews. A 409 refreshes state without replaying the action. |
| Identity | GET /connections/me, POST /connections/me/rotate with {} | Read and replace the code from the server. |
| Request preference | PATCH /connections/me/preferences with {allowConnectionRequests} | Use the confirmed boolean. |
| Remove | POST /connections/:id/remove with {revision} | Confirm and suspend sending immediately. |
| Block, unblock | POST /connections/:id/block or /unblock with {} | Use relationship ID. |
| History block | POST /connections/history/:id/block with {} | Use the visible history peer's user ID. |
| Blocked list | GET /connections/blocked | Show only a stable six-character reference suffix. |
| Chat | GET /messages/conversations and /messages/:id, POST /messages/send/:id and /messages/delete | Preserve original attachment format, idempotency key and deletion scopes. |

Lists follow next via after and deduplicate by relationship ID. Search filters loaded approved rows and indicates when more pages are available. The legacy directory endpoint has no frontend caller.

## D–G. State and workflows

The connections slice lives inside useChatStore. Each list tracks items, next cursor, loading, readiness and error. Per-action locks prevent duplicate submissions. Refresh retains the loaded page depth, supersedes older responses and rechecks conflicting authorization once. Focus refreshes are throttled. The view also refreshes on opening, explicit action, reconnection and successful mutations.

Add Connection validates grouped ASCII input locally, trims whitespace, uppercases letters and performs no partial lookup. The input lives only in the mounted form. Sent requests never reconstruct recipient information. Incoming cards show the sender, date and independent accept, decline and block actions.

The owner code loads on demand. Copy feedback follows clipboard completion and manual selection remains available. Rotation requires confirmation. Ambiguous preference or rotation failures trigger a read instead of a repeated write. Remove and block retain chat history. Unblock confirms the opaque reference and explains the need for fresh consent.

## H–I. Composer and privacy

The composer mounts only with affirmative server authorization. A new approved peer can chat without history. A negative preview, missing authorization, failed refresh or pending revocation prevents sending. Store guards cover direct calls, form submission, Enter, the media picker and attachment processing. The existing composer has no separate paste-to-send or drag-and-drop upload handler. Read-only history offers an exact-code action and a history block where applicable.

A send 403 clears the retry entry, revalidates permissions and retains the draft without adding a message. A deleted retry and a pending upload have distinct 409 messages. The client respects Retry-After for the same method and path. A 401 invokes the existing session check. Feedback avoids displaying backend exceptions.

Only the sound preference persists in the chat store. Account changes reset lists, code, dialogs, selected chat, draft, message history, unread state, presence and retries. Abort signals and request generations protect against late responses. Socket snapshots replace online IDs. Disconnect clears presence. Typing is gated by permission, and listeners and timers are removed on revocation. Existing message delivery and deletion events remain in use.

## J. Layout and accessibility

The new controls use the existing sidebar widths, Crimson Silk and Porcelain variables, and selected accent. The shared style tokens also reach the portaled modal. Keyboard controls include focus outlines, Escape dismissal, labeled inputs and accessible menus. Status and error messages use live roles. The list scrolls independently. Mobile retains the existing back action and larger touch targets. Reduced-motion styles suppress new transitions.

## K. Verification

PowerShell commands from the project root

~~~powershell
node --test frontend/test/connections.test.js
npm.cmd --prefix frontend run lint
npm.cmd --prefix frontend run build
$env:MONGOD_PATH = "$env:USERPROFILE\.cache\mongodb-binaries\mongod-x64-win32-7.0.24.exe"
npm.cmd --prefix backend test
git diff --check
~~~

| Check | Recorded result |
| --- | --- |
| Frontend store suite | 5 passed, 0 failed, 0 skipped. Mock Axios adapter tested 51 records with duplicate cursor overlap, account reset, stale responses, conflicting access, text and media denial, 403 recovery and stale acceptance. |
| Backend suite | 33 passed, 0 failed, 0 skipped, including suite parents. Real temporary standalone and replica-set MongoDB 7.0.24 instances. Clerk and external media operations used fixtures. |
| Frontend build and lint | Vite production build and Oxlint passed. |
| Whitespace | git diff --check passed with Windows line-ending notices. |

A temporary Playwright harness ran headless Chrome against local Vite, Express routes, Socket.IO and a temporary single-node MongoDB replica set. It used three synthetic users. Clerk identity extraction, the profile widget, ImageKit transfer and image delivery were simulated. The harness and test database were removed after verification.

The browser run checked empty Connections, Escape, successful clipboard content, toggle and rotation, generic 404, exact-code submission, sent cancellation, accept and decline, new chats, text and image sends, removal, historical block and unblock, read-only deletion, mobile back, stale 409, switching accounts with the ID dialog open, and an actual HTTP 403 after a remote block. It also opened and closed Appearance Studio. Sidebar overflow checks covered 13 accents in light and dark at 1366×768, 768×1024, 320×640 and 390×844. Desktop capture used 1440×900.

## L. Browser captures

All people and conversations are synthetic. The capture process masked the email and discovery code.

![Desktop empty Connections](images/connections-empty.png)

| Add Connection | My Veyra ID | Incoming request |
| --- | --- | --- |
| ![Add dialog](images/connections-add.png) | ![Masked owner ID](images/connections-identity.png) | ![Incoming card](images/connections-incoming.png) |

| Light mobile sidebar | Read-only mobile history |
| --- | --- |
| ![Light Connections](images/connections-light.png) | ![History after removal](images/connections-history.png) |

## M. File inventory

Created

- frontend/src/components/connections/ConnectionDialog.jsx
- frontend/src/components/connections/ConnectionList.jsx
- frontend/src/store/connections.js
- frontend/src/styles/connections.css
- frontend/test/connections.test.js
- docs/VEYRA_STEP_3_IMPLEMENTATION_REPORT.md
- docs/images/connections-add.png
- docs/images/connections-empty.png
- docs/images/connections-history.png
- docs/images/connections-identity.png
- docs/images/connections-incoming.png
- docs/images/connections-light.png

Modified

- frontend/src/App.jsx
- frontend/src/components/chat/ChatHeader.jsx
- frontend/src/components/chat/ChatSidebar.jsx
- frontend/src/components/chat/MessageActions.jsx
- frontend/src/hooks/useSelectedConversation.js
- frontend/src/hooks/useTyping.js
- frontend/src/lib/axios.js
- frontend/src/pages/ChatPage.jsx
- frontend/src/store/useAuthStore.js
- frontend/src/store/useChatStore.js
- frontend/src/styles/workspace-light.css
- frontend/src/styles/workspace.css

## N–P. Limits, next integration and release

Remote changes can remain invisible in an idle open tab until refresh, focus, reconnect or a denied send. The backend remains authoritative. Live Clerk login and profile-menu behavior, hosted media, physical devices, screen-reader testing, exhaustive wallpaper and contrast checks, and distributed sockets remain unverified. The appearance check covered opening the studio and programmatic accent and mode changes. Pagination beyond 50 used mocked pages.

Step 4 can route authorized event invalidations through the existing refresh and page loaders, deduplicate by relationship ID and revision, and clear stale client state on reconnect. Add QR and native sharing only to the owner-code view and invalidate previously rendered codes on rotation. Keep authentication tokens out of sharing payloads.

Step 3 joins Steps 1 and 2 on the `feature/veyra-private-connections-step-1` branch. No production deployment or live data migration occurred. Production transaction topology, indexes, authentication, media delivery and socket coordination remain release gates.
