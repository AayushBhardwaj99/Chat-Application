<div align="center">
  <img src="frontend/public/logo.png" width="64" alt="Veyra logo" />
  <h1>Veyra</h1>
  <p><strong>Good conversations. Great connections.</strong></p>
  <p>A real-time messenger for one-to-one conversations, photo and video sharing, and a workspace you can make your own.</p>
  <p><a href="https://veyra-xi-dun.vercel.app"><strong>Open Veyra ↗</strong></a> · <a href="#inside-the-app">Features</a> · <a href="#run-locally">Local setup</a> · <a href="SECURITY-REVIEW.md">Security review</a></p>
  <img src="docs/images/veyra-sign-in.png" width="960" alt="Veyra sign-in page with crimson glass chat bubbles and the Enter Veyra button" />
</div>

## Inside the app

| | What you can do |
| --- | --- |
| **Find your people** | Search the directory, start a direct chat, or pick up an existing thread from its latest-message preview. Online status and typing indicators show when someone is around. |
| **Keep a conversation going** | Send multiline text, photos, and videos. Messages have timestamps and date separators. New messages arrive over Socket.IO, with unread indicators for other threads. |
| **Manage your history** | Select one message or several at once. **Delete for me** hides them from your history. **Delete for everyone** is available to the sender. |
| **Make it yours** | Switch between dark and porcelain light mode, choose from 13 accent colours, and adjust the workspace backdrop independently of the chat wallpaper. |
| **Chat on a smaller screen** | Phones get separate conversation-list and chat views, a back action, a multiline composer, and a mobile Appearance Studio. Wider screens put the list beside the conversation. |
| **Use your preferred controls** | Keyboard focus indicators, labelled controls, deletion confirmations, reduced-motion support, and optional typing sounds carry through the workspace. |

### Appearance Studio

Three settings give the workspace its character. The **accent** colours outgoing messages and active controls. The **workspace backdrop** sits behind the floating application, with adjustable blur and dimming. The **conversation wallpaper** sits behind messages and can be Atmospheric, Doodles, or Minimal. Appearance preferences persist in the browser.

| Crimson Silk | Midnight Sapphire | Amethyst Aurora |
| :---: | :---: | :---: |
| ![Crimson Silk](frontend/public/wallpapers/thumbs/originals/crimson-silk.webp) | ![Midnight Sapphire](frontend/public/wallpapers/thumbs/originals/midnight-sapphire.webp) | ![Amethyst Aurora](frontend/public/wallpapers/thumbs/originals/amethyst-aurora.webp) |
| **Emerald Mist** | **Golden Hour** | **Rose Quartz** |
| ![Emerald Mist](frontend/public/wallpapers/thumbs/originals/emerald-mist.webp) | ![Golden Hour](frontend/public/wallpapers/thumbs/originals/golden-hour.webp) | ![Rose Quartz](frontend/public/wallpapers/thumbs/originals/rose-quartz.webp) |
| **Obsidian** | **Ocean Glass** | **Porcelain** |
| ![Obsidian](frontend/public/wallpapers/thumbs/originals/obsidian.webp) | ![Ocean Glass](frontend/public/wallpapers/thumbs/originals/ocean-glass.webp) | ![Porcelain](frontend/public/wallpapers/thumbs/originals/porcelain.webp) |

## How a message travels

1. **Sign in.** Clerk manages the browser session. The React client supplies a session token for protected API calls and the socket handshake.
2. **Send.** Express resolves the sender from the verified session, validates the recipient and content, and saves the message in MongoDB. For attachments, the server checks the file type and uploads the file to ImageKit.
3. **Deliver.** The sender receives the saved message in the HTTP response. Socket.IO delivers the event to the recipient’s authenticated room, which also supports multiple connected tabs.
4. **Reopen.** The client fetches conversation history through the API. Queries check both participants and each user’s deletion visibility. Media responses include expiring signed URLs.

| Layer | Implementation |
| --- | --- |
| Web client | React, Vite, React Router, Zustand |
| Interface | HeroUI, Tailwind CSS, Lucide icons, Manrope and Instrument Serif |
| API and real time | Node.js, Express, Socket.IO |
| Persistence | MongoDB with Mongoose models for users and messages |
| Identity and media | Clerk sessions and signed webhooks, ImageKit media storage and delivery |
| Hosting | Vercel frontend and Render backend |

## Run locally

Use Node.js 22.12 or newer, npm, a MongoDB instance, and a Clerk development application. Configure ImageKit to exercise photo and video uploads. Use development credentials for local work.

**1. Clone and install** from the repository root.

~~~sh
git clone https://github.com/AayushBhardwaj99/Chat-Application.git
cd Chat-Application
npm ci --prefix backend
npm ci --prefix frontend
~~~

**2. Configure the environment.** Copy [backend/.env.example](backend/.env.example) to backend/.env and [frontend/.env.example](frontend/.env.example) to frontend/.env.

| Location | Variables | Purpose |
| --- | --- | --- |
| Frontend | VITE_CLERK_PUBLISHABLE_KEY, VITE_API_URL | Clerk public key and API origin. Use http://localhost:3002 for local development. |
| Backend | CLERK_PUBLISHABLE_KEY, CLERK_SECRET_KEY, CLERK_WEBHOOK_SIGNING_SECRET | Clerk authentication and webhook verification. Use keys from the same Clerk application as the frontend. |
| Backend | MONGO_URI, FRONTEND_URL, PORT | Database connection, allowed frontend origin and listening port. Local defaults for the latter two are http://localhost:5173 and 3002. |
| Backend | IMAGEKIT_PRIVATE_KEY, IMAGEKIT_URL_ENDPOINT | Media upload and signed delivery. Set the delivery endpoint for your ImageKit account. |

Only publishable values belong in the frontend environment. To receive Clerk user events, configure the webhook destination at **/api/webhooks/clerk** on a backend URL reachable by Clerk.

**3. Start both services** in separate terminals from the repository root.

~~~sh
npm run dev --prefix backend
~~~

~~~sh
npm run dev --prefix frontend
~~~

Open [localhost:5173](http://localhost:5173). To try presence, typing and delivery, sign in with two test accounts in separate browser profiles and open a conversation between them.

## Checks and deployment

| Task | Command from repository root |
| --- | --- |
| Run backend security regression tests | `node --test backend/test/security.test.js` |
| Lint the frontend | `npm run lint --prefix frontend` |
| Build the production client | `npm run build --prefix frontend` |
| Preview the build locally | `npm run preview --prefix frontend` |

**Vercel** uses frontend as its project root, builds with npm run build, and serves dist. The [Vercel configuration](frontend/vercel.json) handles client-side routes and response headers. Set frontend environment values before building.

**Render** runs the backend as a Node web service with backend as its root, npm ci as the install command, and npm start as the start command. Set FRONTEND_URL to the deployed web origin and VITE_API_URL on Vercel to the HTTPS backend origin. GET /health checks that the HTTP process responds.

## Privacy and current limits

- Conversation history is participant-scoped. Global deletion checks sender ownership on the server. The server processes readable message text, so Veyra does **not** provide end-to-end encryption.
- New media uploads are private and use one-hour signed delivery links. Anyone holding a valid link can use it until expiry. Older assets depend on the ImageKit account’s delivery settings.
- Long conversations currently load their full history. Rate limits apply per backend process, and retried sends do not yet carry a durable idempotency key.

The [security review](SECURITY-REVIEW.md) documents the tested boundaries, remaining risks and staging checks.
## Architecture and API reference

Veyra has two independently deployed applications. The browser talks directly to Clerk for sign-in. Express and Socket.IO share an HTTP server and use the same MongoDB user identity. HTTP handles durable writes and history reads. Socket.IO carries live changes while a conversation is open.

~~~mermaid
sequenceDiagram
    participant A as Sender
    participant API as Express
    participant DB as MongoDB
    participant S as Socket.IO
    participant B as Recipient
    A->>API: POST message with Clerk session token
    API->>API: Resolve sender and validate recipient and content
    API->>DB: Save message
    DB-->>API: Saved record with message ID
    API->>S: Emit newMessage to recipient room
    S-->>B: Deliver saved record to connected tabs
    API-->>A: HTTP 201 with saved record
    B->>API: Fetch history when opening or reconnecting
~~~

### HTTP endpoints

Routes below use the backend origin. The message routes and session check require a Clerk session. The peer ID in a chat URL is the peer’s **MongoDB user ID**. The server obtains the sender’s identity from Clerk.

| Method | Path | Behaviour |
| --- | --- | --- |
| GET | `/health` | Returns `{"ok":true}` when the HTTP process can respond. Database and media availability require separate checks. |
| GET | `/api/auth/check` | Resolves the signed-in user’s application profile. |
| GET | `/api/messages/users` | Lists directory profiles other than the current user for the People view. |
| GET | `/api/messages/conversations` | Returns peers with visible history and a latest-message preview. Media previews identify photos and videos. |
| GET | `/api/messages/:id` | Returns the visible history between the requesting user and one peer in chronological order. |
| POST | `/api/messages/send/:id` | Accepts a JSON text message or a multipart attachment in the `media` field. Returns the saved message. |
| POST | `/api/messages/delete` | Accepts `messageIds` and a `scope` of `self` or `everyone`. A batch must belong to one conversation. |
| POST | `/api/webhooks/clerk` | Verifies Clerk’s signature over the raw webhook body and synchronizes account creation, updates and deletion. |

**Message and upload limits.** A message can contain up to 10,000 characters. An attachment can be sent without a caption. Each upload accepts one file up to 25 MiB. Supported images are JPEG, PNG, WebP, GIF and AVIF, with a 40-megapixel limit. Video formats are MP4, WebM and QuickTime. The server checks the detected file type before uploading. Bulk deletion accepts up to 500 message IDs.

### Real-time events

| Event | Direction | What the client sees |
| --- | --- | --- |
| `newMessage` | Server → recipient | The saved message enters the open thread or updates the unread state for another conversation. |
| `messagesDeleted` | Server → affected user rooms | The sender’s other tabs reflect a deletion. Deleting for everyone also updates the other participant’s connected clients. |
| `typing` | Client → server → peer | The sender supplies a recipient and a boolean typing state. The server supplies the verified sender ID and forwards the transient event to an online peer. |
| `getOnlineUsers` | Server → connected clients | A list of online user IDs updates the directory and chat header. An account stays online while another socket remains in its room. |

### Storage and performance

- **Users.** A MongoDB user record maps a unique Clerk ID to a display name, email and profile image. A verified user can be provisioned on first access if their webhook has not yet arrived.
- **Messages.** Direct messages reference sender and receiver IDs. Text, media URLs and timestamps live on the message record. A per-user visibility field supports *Delete for me*. *Delete for everyone* clears the stored content and hides the record from both participants.
- **Attachments.** ImageKit stores the file bytes. MongoDB keeps the delivery reference. The API generates signed presentation URLs when it returns authorized media. This lets the client display optimized images and video posters without storing file bytes in the history response.
- **Initial load.** The client loads the auth and chat routes on demand. Socket.IO loads after sign-in, the Backdrops gallery loads when opened, and thumbnails are separate from full-size wallpapers.
- **History updates.** Only the message list subscribes to the formatted history. The client checks incoming message IDs before inserting a repeat delivery or refreshing the sidebar. Indexed participant and timestamp fields support the history queries.

### Source map

| Start here | Responsibility |
| --- | --- |
| [Frontend pages](frontend/src/pages) | Authentication and the signed-in workspace |
| [Chat components](frontend/src/components/chat) | Conversation list, header, message selection, media and composer |
| [Client stores](frontend/src/store) | Session state, HTTP requests, socket subscriptions and chat updates |
| [Appearance providers](frontend/src/context) | Theme, accent, backdrop and conversation wallpaper preferences |
| [API routes](backend/src/routes) and [controllers](backend/src/controllers) | Authentication gates, request handling, ownership checks and persistence |
| [Database models](backend/src/models) | User and message schemas and indexes |
| [Socket server](backend/src/lib/socket.js) | Authenticated connections, user rooms, presence and typing |
| [Security regression tests](backend/test/security.test.js) | Local tests for request boundaries, identity, media and rate limits |

## Try the full experience

1. Open the app in two browser profiles and sign in with separate test accounts. From **People**, find the other account and open a direct conversation.
2. Send a text message from the first profile. Watch the second profile for typing, delivery and the sidebar preview. Try an image to see how media appears in the thread.
3. Select a test message and choose **Delete for me**. Check the other account’s view. Then send a fresh test message and use **Delete for everyone** from its sender’s account.
4. Open **Appearance Studio**. Choose a Veyra Originals backdrop, adjust dimming between 0–80% and blur between 0–20 px, then change the conversation wallpaper. Refresh to see which settings the browser remembers for that account.
5. Narrow the viewport to phone width. Open a conversation, compose a multiline message, then use the back control to return to the list.

## Troubleshooting

| Symptom | What to check |
| --- | --- |
| The frontend loads but the session check fails | Confirm the browser publishable key and backend credentials belong to the same Clerk instance. Verify the API origin used when building the frontend. |
| Requests work locally but fail from the deployed frontend | Set `FRONTEND_URL` to the exact frontend origin, including the scheme. Multiple approved origins can be comma-separated. Rebuild the frontend after changing a Vite environment variable. |
| A message appears after refresh but live updates are missing | Inspect the Socket.IO connection in the browser network panel. Verify the backend origin, session token and host support for persistent connections. |
| Text works but an attachment fails | Check file size, detected format and image dimensions. Verify ImageKit’s private key on the backend and the delivery endpoint configured for the account. |
| A media link from an old tab stops loading | Reopen the conversation to request fresh signed URLs. For legacy assets, also check the provider’s delivery policy. |
| The API responds with HTTP 429 | Allow the per-user rate window to reset. Sending, deletion and multipart uploads each have a narrower limit within the overall message-route quota. |

See [the security review](SECURITY-REVIEW.md) for open deployment checks, including real-session renewal, private CDN delivery and database permissions.
