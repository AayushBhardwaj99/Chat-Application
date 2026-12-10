# 💬 Chat App — Complete Technical Documentation

> Full-stack real-time chat application with Clerk authentication, Socket.IO messaging, ImageKit media uploads, and MongoDB persistence.

---

## Table of Contents

1. [What This App Does](#what-this-app-does)
2. [Tech Stack](#tech-stack)
3. [Libraries & Dependencies](#libraries--dependencies)
4. [Project Structure](#project-structure)
5. [Architecture & System Design](#architecture--system-design)
6. [Code Flow](#code-flow)
7. [API Reference & Postman Guide](#api-reference--postman-guide)
8. [WebSocket Events](#websocket-events)
9. [Clerk Webhook](#clerk-webhook)
10. [Environment Variables](#environment-variables)
11. [Database Models](#database-models)
12. [Docker & Deployment](#docker--deployment)
13. [Database Seed](#database-seed)

---

## What This App Does

| Feature | Description |
|---|---|
| 🔐 Authentication | Passwordless sign-in / sign-up via **Clerk** (Google OAuth, email magic links, etc.) |
| 👥 User Discovery | Browse all registered users in a sidebar |
| 💬 1-on-1 Messaging | Send and receive text messages between users |
| 🖼️ Media Sharing | Attach **images** or **videos** (up to 25 MB) to messages; stored on **ImageKit CDN** |
| ⚡ Real-time Delivery | Messages pushed instantly via **Socket.IO** to online recipients |
| 🟢 Online Presence | Server broadcasts the live list of online users on every connect/disconnect |
| 🗂️ Conversation Sidebar | Shows only users you've previously chatted with, ordered by most recent message |
| 🌐 Monolith Deploy | In production, Express serves both the API and the Vite-built SPA from the same port |
| 🩺 Health Endpoint | `GET /health` for uptime monitoring; a **cron job** pings it every 14 minutes in production |

---

## Tech Stack

```
┌──────────────────────────────────────────────────────────────┐
│                        FRONTEND                              │
│  React 19 · Vite 8 · @clerk/react · React Compiler (Babel)  │
└──────────────────────────────────────────────────────────────┘
                           │  HTTP REST + Socket.IO
┌──────────────────────────────────────────────────────────────┐
│                        BACKEND                               │
│  Node.js 22 · Express 5 · Socket.IO 4 · @clerk/express      │
│  Mongoose 9 · Multer 2 · @imagekit/nodejs · cron            │
└──────────────────────────────────────────────────────────────┘
                           │
┌──────────────────────────────────────────────────────────────┐
│                     EXTERNAL SERVICES                        │
│  MongoDB Atlas   ·   Clerk Auth   ·   ImageKit CDN          │
└──────────────────────────────────────────────────────────────┘
```

| Layer | Technology | Version |
|---|---|---|
| Runtime | Node.js | 22 |
| Frontend Framework | React | 19.3.x |
| Build Tool | Vite | 8.x |
| Backend Framework | Express | 5.x |
| Database | MongoDB (via Atlas) | — |
| ODM | Mongoose | 9.x |
| Auth | Clerk | Backend 3.x / React 6.x |
| Real-time | Socket.IO | 4.x |
| Media CDN | ImageKit | Node SDK 7.x |
| File Upload (server) | Multer | 2.x |
| Background Jobs | cron | 4.x |
| Containerization | Docker (multi-stage) | — |
| Linter | oxlint | 1.x |

---

## Libraries & Dependencies

### Backend (`backend/package.json`)

| Package | Purpose |
|---|---|
| `express` v5 | HTTP server and routing |
| `cors` | Cross-origin request handling between frontend and backend |
| `dotenv` | Loads environment variables from `.env` |
| `mongoose` | MongoDB ODM — schema definition, validation, queries |
| `@clerk/express` | Injects `clerkMiddleware()` and exposes `getAuth(req)` to verify sessions |
| `@clerk/backend` | Low-level Clerk SDK — `verifyWebhook()` for Svix signature verification |
| `socket.io` | WebSocket server for real-time bidirectional messaging |
| `multer` | Multipart/form-data parser; holds uploaded file in memory buffer |
| `@imagekit/nodejs` | Uploads the buffer to ImageKit CDN; returns a public CDN URL |
| `cron` | Scheduled `CronJob` — pings the health endpoint every 14 min in prod |

### Frontend (`frontend/package.json`)

| Package | Purpose |
|---|---|
| `react` v19 | UI library |
| `react-dom` | DOM renderer |
| `@clerk/react` | `<ClerkProvider>`, `<SignInButton>`, `<SignUpButton>`, `<UserButton>`, `<Show>` |
| `vite` v8 | Dev server + production bundler (uses Rolldown) |
| `@vitejs/plugin-react` | JSX transform + Fast Refresh |
| `@rolldown/plugin-babel` | Runs Babel for the React Compiler preset |
| `babel-plugin-react-compiler` | Automatically memoises React components at compile time |
| `oxlint` | Fast Rust-based linter (dev-only) |

---

## Project Structure

```
Chat-App/
├── Dockerfile                   # Multi-stage build (frontend → backend)
├── .dockerignore
├── .gitignore
│
├── backend/
│   ├── index.js                 # 🚀 Entry point — Express app + all middleware
│   ├── package.json
│   ├── .env                     # Secrets (not committed)
│   └── src/
│       ├── controllers/
│       │   ├── auth.controller.js       # checkAuth handler
│       │   └── message.controller.js    # CRUD + send message handlers
│       ├── lib/
│       │   ├── db.js                    # connectDb() — Mongoose connection
│       │   ├── socket.js                # Socket.IO server + userSocketMap + online presence
│       │   ├── imagekit.js              # ImageKit client + uploadChatMedia()
│       │   └── cron.js                  # Health-ping CronJob (every 14 min)
│       ├── middleware/
│       │   ├── auth.middleware.js        # protectRoute — verifies Clerk session
│       │   └── upload.middleware.js      # Multer config (image/video, 25 MB)
│       ├── models/
│       │   ├── user.model.js            # User schema
│       │   └── message.model.js         # Message schema
│       ├── routes/
│       │   ├── auth.route.js            # GET /api/auth/check
│       │   └── message.route.js         # GET/POST /api/messages/*
│       ├── seeds/
│       │   └── user.seed.js             # Inserts 20 dummy users into MongoDB
│       └── webhooks/
│           └── clerk.webhooks.js        # POST /api/webhooks/clerk
│
└── frontend/
    ├── index.html
    ├── vite.config.js
    ├── package.json
    ├── .env                     # VITE_CLERK_PUBLISHABLE_KEY
    └── src/
        ├── main.jsx             # Root render — wraps App in <ClerkProvider>
        ├── App.jsx              # Auth UI — SignInButton / UserButton
        ├── App.css
        └── index.css
```

---

## Architecture & System Design

```mermaid
flowchart TD
    Browser["🌐 Browser\n(React + Clerk)"]
    Express["⚙️ Express Server\n(index.js : PORT 3002)"]
    ClerkCloud["☁️ Clerk Auth Cloud"]
    MongoDB["🍃 MongoDB Atlas"]
    ImageKit["🖼️ ImageKit CDN"]

    Browser -->|"REST (HTTP)"| Express
    Browser <-->|"Socket.IO WSS"| Express
    Browser -->|"Sign-in / Sign-up"| ClerkCloud
    ClerkCloud -->|"Webhook (user.created/updated/deleted)"| Express
    Express -->|"mongoose"| MongoDB
    Express -->|"@imagekit/nodejs"| ImageKit
    ImageKit -->|"CDN URL"| Express
    Express -->|"stored URL"| MongoDB
```

### Request Lifecycle (Authenticated REST)

```mermaid
sequenceDiagram
    participant B as Browser
    participant E as Express
    participant CM as clerkMiddleware
    participant PR as protectRoute
    participant DB as MongoDB

    B->>E: HTTP Request + Clerk session cookie / Authorization header
    E->>CM: clerkMiddleware() decodes JWT, sets req.auth
    CM->>PR: protectRoute checks req.auth.userId
    PR->>DB: User.findOne({ clerkId })
    DB-->>PR: User document
    PR->>E: Sets req.user, calls next()
    E-->>B: JSON Response
```

---

## Code Flow

### 1. Server Bootstrap (`index.js`)

```
index.js starts
  │
  ├─ Imports { app, server } from socket.js  ← shared Express + HTTP server
  ├─ Mounts raw-body middleware for /api/webhooks/clerk (before express.json)
  ├─ express.json() — parses JSON bodies
  ├─ cors() — allows FRONTEND_URL origin with credentials
  ├─ clerkMiddleware() — decodes Clerk session on every request
  │
  ├─ GET /health → 200 { ok: true }
  ├─ /api/auth     → auth.route.js
  ├─ /api/messages → message.route.js
  │
  ├─ Static files (public/) — Vite build in Docker
  │
  └─ server.listen(PORT 3002)
       ├─ connectDb()           ← Mongoose connects to MongoDB Atlas
       └─ job.start() (prod)    ← cron health-ping starts (every 14 min)
```

### 2. Authentication Flow (Clerk)

```
User opens the app
  │
  ├─ <ClerkProvider> in main.jsx reads VITE_CLERK_PUBLISHABLE_KEY
  ├─ <Show when="signed-out"> renders <SignInButton> / <SignUpButton>
  │      └─ Opens Clerk hosted modal (OAuth / email)
  │
  ├─ Clerk issues a JWT session token stored in a cookie
  │
  ├─ Clerk fires a webhook → POST /api/webhooks/clerk
  │      └─ verifyWebhook() checks Svix signature
  │      └─ user.created / user.updated → User.findOneAndUpdate (upsert)
  │      └─ user.deleted → User.findOneAndDelete
  │
  └─ <Show when="signed-in"> renders <UserButton>
```

### 3. Protected Route Middleware (`auth.middleware.js`)

```
Request hits protectRoute
  │
  ├─ getAuth(req) → extracts userId from Clerk JWT (decoded by clerkMiddleware)
  ├─ If no userId → 401 Unauthorized
  ├─ User.findOne({ clerkId: userId }) in MongoDB
  ├─ If not found → 404 "User profile is not synced yet"
  └─ req.user = user document → next()
```

### 4. Sending a Message (`message.controller.js → sendMessage`)

```
POST /api/messages/send/:id
  │
  ├─ protectRoute sets req.user (sender)
  ├─ upload.single("media") — Multer buffers the file (if any)
  │
  ├─ If req.file exists:
  │     ├─ Check IMAGEKIT_PRIVATE_KEY
  │     ├─ uploadChatMedia(req.file)
  │     │     ├─ createFileName() → "chat-<timestamp>-<safeName>"
  │     │     └─ imagekit.files.upload → folder: "/chat" → returns CDN URL
  │     └─ Set imageUrl or videoUrl based on mimetype
  │
  ├─ new Message({ senderId, receiverId, text, image, video })
  ├─ message.save() → MongoDB
  │
  ├─ getReceiverSocketId(receiverId)
  │     └─ if online → io.to(socketId).emit("newMessage", message)
  │
  └─ res.status(201).json(newMessage)
```

### 5. Real-time Socket.IO (`lib/socket.js`)

```
Socket.IO Server is created from the same http.Server as Express
  │
  ├─ userSocketMap = {}   ← plain object { userId: socketId }
  │
  ├─ io.on("connection", socket => {
  │     ├─ Reads socket.handshake.query.userId
  │     ├─ userSocketMap[userId] = socket.id
  │     └─ io.emit("getOnlineUsers", Object.keys(userSocketMap))  ← broadcast to ALL
  │  })
  │
  ├─ socket.on("disconnect") →
  │     ├─ delete userSocketMap[userId]
  │     └─ io.emit("getOnlineUsers", Object.keys(userSocketMap))  ← update everyone
  │
  └─ getReceiverSocketId(userId) → userSocketMap[userId]
```

> **Note:** `app`, `server`, `io`, and `getReceiverSocketId` are all exported from `socket.js` and shared across the app. `index.js` imports `app` and `server` from here — no separate HTTP server is created.

### 6. Conversations Sidebar Aggregation

The `getConversationsForSidebar` function uses a MongoDB aggregation pipeline:

```
Message collection
  │
  ├─ $match   — keep only messages where I am sender OR receiver
  ├─ $group   — one document per chat partner; track lastMessageAt ($max createdAt)
  ├─ $sort    — most recent conversation first
  ├─ $lookup  — join users collection on partner's _id
  ├─ $replaceRoot — unwrap the user document
  └─ $project — hide clerkId
```

---

## API Reference & Postman Guide

### Base URL

```
Development:  http://localhost:3002
Production:   https://<your-domain>
```

### Authentication

All protected routes require a valid **Clerk session**. In Postman you need to send the session token.

> **How to get the token for Postman:**
> 1. Open your app in a browser and sign in with Clerk.
> 2. Open DevTools → Network tab → find any `/api/` request → copy the `Authorization: Bearer <token>` header value.
> 3. In Postman, add a header: `Authorization: Bearer <token>`

---

### 🔐 Auth Routes — `/api/auth`

#### `GET /api/auth/check`

Verifies the current user's session and returns their profile.

| | |
|---|---|
| **Method** | `GET` |
| **URL** | `http://localhost:3002/api/auth/check` |
| **Auth Required** | ✅ Yes |
| **Request Body** | None |

**Headers (Postman):**
```
Authorization: Bearer <clerk_session_token>
```

**Success Response `200`:**
```json
{
  "_id": "6650a1b2c3d4e5f6a7b8c9d0",
  "clerkId": "user_2abc...",
  "email": "aayush@example.com",
  "fullName": "Aayush Bhardwaj",
  "profilePic": "https://img.clerk.com/...",
  "createdAt": "2026-11-01T10:00:00.000Z",
  "updatedAt": "2026-11-15T08:30:00.000Z"
}
```

**Error Responses:**
| Status | Message |
|---|---|
| `401` | `{ "message": "Unauthorized" }` |
| `404` | `{ "message": "User profile is not synced yet" }` |

---

### 💬 Message Routes — `/api/messages`

> All routes under `/api/messages` require authentication. The `protectRoute` middleware is applied at the router level.

---

#### `GET /api/messages/users`

Returns all registered users (excluding the logged-in user). Used to populate the "New Chat" user list.

| | |
|---|---|
| **Method** | `GET` |
| **URL** | `http://localhost:3002/api/messages/users` |
| **Auth Required** | ✅ Yes |

**Headers (Postman):**
```
Authorization: Bearer <clerk_session_token>
```

**Success Response `200`:**
```json
[
  {
    "_id": "6650a1b2c3d4e5f6a7b8c9d1",
    "email": "alex.chen@example.com",
    "fullName": "Alex Chen",
    "profilePic": "https://i.pravatar.cc/150?img=1",
    "createdAt": "2026-11-01T10:00:00.000Z",
    "updatedAt": "2026-11-01T10:00:00.000Z"
  }
]
```

> `clerkId` is stripped from the response via `.select("-clerkId")` for privacy.

---

#### `GET /api/messages/conversations`

Returns the list of users you've had a conversation with, sorted by most recent message first.

| | |
|---|---|
| **Method** | `GET` |
| **URL** | `http://localhost:3002/api/messages/conversations` |
| **Auth Required** | ✅ Yes |

**Headers (Postman):**
```
Authorization: Bearer <clerk_session_token>
```

**Success Response `200`:**
```json
[
  {
    "_id": "6650a1b2c3d4e5f6a7b8c9d1",
    "email": "alex.chen@example.com",
    "fullName": "Alex Chen",
    "profilePic": "https://i.pravatar.cc/150?img=1",
    "createdAt": "2026-11-01T10:00:00.000Z",
    "updatedAt": "2026-11-01T10:00:00.000Z"
  }
]
```

---

#### `GET /api/messages/:id`

Fetches all messages in the conversation between the logged-in user and the user with the given `id`.

| | |
|---|---|
| **Method** | `GET` |
| **URL** | `http://localhost:3002/api/messages/6650a1b2c3d4e5f6a7b8c9d1` |
| **Auth Required** | ✅ Yes |
| **URL Param** | `:id` — MongoDB `_id` of the other user |

**Headers (Postman):**
```
Authorization: Bearer <clerk_session_token>
```

**Success Response `200`:**
```json
[
  {
    "_id": "6650b1c2d3e4f5a6b7c8d9e0",
    "senderId": "6650a1b2c3d4e5f6a7b8c9d0",
    "receiverId": "6650a1b2c3d4e5f6a7b8c9d1",
    "text": "Hey, how are you?",
    "image": null,
    "video": null,
    "createdAt": "2026-11-15T10:00:00.000Z",
    "updatedAt": "2026-11-15T10:00:00.000Z"
  },
  {
    "_id": "6650b1c2d3e4f5a6b7c8d9e1",
    "senderId": "6650a1b2c3d4e5f6a7b8c9d1",
    "receiverId": "6650a1b2c3d4e5f6a7b8c9d0",
    "text": null,
    "image": "https://ik.imagekit.io/your_id/chat/chat-1749300000000-photo.jpg",
    "video": null,
    "createdAt": "2026-11-15T10:01:30.000Z",
    "updatedAt": "2026-11-15T10:01:30.000Z"
  }
]
```

> Messages are sorted by `createdAt` ascending (oldest first).

---

#### `POST /api/messages/send/:id`

Sends a message (text and/or media) to the user with the given `id`.

| | |
|---|---|
| **Method** | `POST` |
| **URL** | `http://localhost:3002/api/messages/send/6650a1b2c3d4e5f6a7b8c9d1` |
| **Auth Required** | ✅ Yes |
| **URL Param** | `:id` — MongoDB `_id` of the recipient |
| **Body Type** | `multipart/form-data` |

**Headers (Postman):**
```
Authorization: Bearer <clerk_session_token>
```

**Body (form-data):**

| Key | Type | Required | Description |
|---|---|---|---|
| `text` | Text | Optional | Message text content |
| `media` | File | Optional | Image or video file (max 25 MB) |

> In Postman → Body → select **form-data** → add key `text` as Text and `media` as File. At least one of `text` or `media` should be provided.

**Success Response `201`:**
```json
{
  "_id": "6650b1c2d3e4f5a6b7c8d9e2",
  "senderId": "6650a1b2c3d4e5f6a7b8c9d0",
  "receiverId": "6650a1b2c3d4e5f6a7b8c9d1",
  "text": "Check out this photo!",
  "image": "https://ik.imagekit.io/your_id/chat/chat-1749300000000-photo.jpg",
  "video": null,
  "createdAt": "2026-11-16T12:00:00.000Z",
  "updatedAt": "2026-11-16T12:00:00.000Z"
}
```

**Error Responses:**
| Status | Message | Cause |
|---|---|---|
| `401` | `Unauthorized` | No/invalid Clerk token |
| `500` | `Media upload is not configured` | `IMAGEKIT_PRIVATE_KEY` not set |
| `500` | `Internal server error` | Unexpected server error |

---

### 🩺 Health Endpoint

#### `GET /health`

| | |
|---|---|
| **Method** | `GET` |
| **URL** | `http://localhost:3002/health` |
| **Auth Required** | ❌ No |

**Success Response `200`:**
```json
{ "ok": true }
```

---

### Clerk Webhook Endpoint

#### `POST /api/webhooks/clerk`

Receives user lifecycle events from Clerk (do not call this manually).

| | |
|---|---|
| **Method** | `POST` |
| **Auth Required** | Svix signature (`svix-id`, `svix-timestamp`, `svix-signature` headers) |
| **Events Handled** | `user.created`, `user.updated`, `user.deleted` |

---

## Postman Collection Setup

### Step 1 — Create a Collection

1. Open Postman → **New Collection** → name it `Chat App`

### Step 2 — Set Collection Variables

Add two collection variables:

| Variable | Value |
|---|---|
| `token` | Your Clerk session token |
| `userId` | A MongoDB `_id` of another user (from the users list) |

Use them in every request header:
```
Authorization: Bearer {{token}}
```

### Step 3 — Import All Requests

| Request Name | Method | URL |
|---|---|---|
| Check Auth | GET | `http://localhost:3002/api/auth/check` |
| Get All Users | GET | `http://localhost:3002/api/messages/users` |
| Get Conversations | GET | `http://localhost:3002/api/messages/conversations` |
| Get Messages | GET | `http://localhost:3002/api/messages/{{userId}}` |
| Send Message (text) | POST | `http://localhost:3002/api/messages/send/{{userId}}` |
| Send Message (media) | POST | `http://localhost:3002/api/messages/send/{{userId}}` |
| Health Check | GET | `http://localhost:3002/health` |

### Step 4 — Get a Token

Run the app locally, sign in through the browser, open DevTools → Network tab → find any `/api/` request → copy the `Authorization: Bearer ...` header value → paste as the `token` collection variable.

---

## WebSocket Events

The backend uses Socket.IO. The client connects by passing `userId` as a query param.

### Client → Server

| Event | Trigger |
|---|---|
| `connection` | `io("http://localhost:3002", { query: { userId: "<mongoId>" } })` |
| `disconnect` | Automatically fired on tab close / network drop |

### Server → Client

| Event | Payload | When |
|---|---|---|
| `newMessage` | Full message document (JSON) | A new message is sent to an online user |
| `getOnlineUsers` | `["userId1", "userId2", ...]` | Any user connects **or** disconnects |

**Example client-side Socket.IO (conceptual):**
```js
import { io } from "socket.io-client";

const socket = io("http://localhost:3002", {
  query: { userId: currentUser._id },
  withCredentials: true,
});

// Receive a new chat message
socket.on("newMessage", (message) => {
  console.log("New message:", message);
});

// Live online user list
socket.on("getOnlineUsers", (onlineUserIds) => {
  console.log("Online users:", onlineUserIds);
});
```

---

## Clerk Webhook

Clerk sends a **signed POST request** to `/api/webhooks/clerk` on every user lifecycle event.

### How it Works

1. Clerk signs the request using **Svix** (`svix-id`, `svix-timestamp`, `svix-signature` headers).
2. The backend wraps the raw buffer into a `Request` object and calls `verifyWebhook(request, { signingSecret })`.
3. If verification passes, the event type is inspected:

| Event | Action |
|---|---|
| `user.created` | `User.findOneAndUpdate({ clerkId }, {...}, { upsert: true })` |
| `user.updated` | Same upsert — updates email, fullName, profilePic |
| `user.deleted` | `User.findOneAndDelete({ clerkId: evt.data.id })` |

> **Important:** The `/api/webhooks/clerk` route is mounted **before** `express.json()` in `index.js` because Clerk's verifier requires the raw body buffer. `express.raw({ type: "application/json" })` is scoped to this route only.

### Configuring the Webhook in Clerk Dashboard

1. Go to **Clerk Dashboard → Webhooks → Add Endpoint**
2. URL: `https://your-domain.com/api/webhooks/clerk`
3. Subscribe to: `user.created`, `user.updated`, `user.deleted`
4. Copy the **Signing Secret** → paste into `.env` as `CLERK_WEBHOOK_SIGNING_SECRET`

---

## Environment Variables

### Backend (`.env`)

| Variable | Required | Description |
|---|---|---|
| `PORT` | No | Server port (default: `3002`) |
| `NODE_ENV` | No | `development` or `production` |
| `MONGO_URI` | ✅ Yes | MongoDB Atlas connection string |
| `CLERK_PUBLISHABLE_KEY` | ✅ Yes | Clerk publishable key (starts with `pk_`) |
| `CLERK_SECRET_KEY` | ✅ Yes | Clerk secret key (starts with `sk_`) |
| `CLERK_WEBHOOK_SIGNING_SECRET` | ✅ Yes | Svix signing secret from Clerk dashboard (starts with `whsec_`) |
| `IMAGEKIT_PRIVATE_KEY` | Optional | ImageKit private key; if absent, media upload is disabled |
| `FRONTEND_URL` | ✅ Yes | CORS origin & cron ping target (e.g. `http://localhost:5173`) |

### Frontend (`.env`)

| Variable | Required | Description |
|---|---|---|
| `VITE_CLERK_PUBLISHABLE_KEY` | ✅ Yes | Clerk publishable key embedded in client JS bundle |

---

## Database Models

### `User`

```
Collection: users
```

| Field | Type | Constraints | Description |
|---|---|---|---|
| `clerkId` | String | Required, Unique | Clerk user ID (`user_2abc...`) |
| `email` | String | Required, Unique | Primary email from Clerk |
| `fullName` | String | Required | First + Last name (or username/email fallback) |
| `profilePic` | String | Default: `""` | ImageKit or Clerk avatar URL |
| `createdAt` | Date | Auto | Mongoose timestamp |
| `updatedAt` | Date | Auto | Mongoose timestamp |

### `Message`

```
Collection: messages
```

| Field | Type | Constraints | Description |
|---|---|---|---|
| `senderId` | ObjectId | Required, ref: User | Sender's MongoDB `_id` |
| `receiverId` | ObjectId | Required, ref: User | Recipient's MongoDB `_id` |
| `text` | String | Optional | Message text |
| `image` | String | Optional | ImageKit CDN URL for image |
| `video` | String | Optional | ImageKit CDN URL for video |
| `createdAt` | Date | Auto | Mongoose timestamp |
| `updatedAt` | Date | Auto | Mongoose timestamp |

---

## Docker & Deployment

The app uses a **multi-stage Dockerfile** to build and run everything from a single container.

### Stage 1: Frontend Build

```dockerfile
FROM node:22-bookworm-slim AS frontend-build
# installs deps, copies source, runs `vite build`
# outputs static files to frontend/dist/
```

### Stage 2: Runtime

```dockerfile
FROM node:22-bookworm-slim AS runner
# installs only prod backend deps
# copies index.js and src/
# copies frontend/dist/ → public/
# Express serves both API and static files on PORT 3001
```

### Build & Run

```bash
# Build the image (pass the Clerk key at build time)
docker build \
  --build-arg VITE_CLERK_PUBLISHABLE_KEY=pk_test_... \
  -t chat-app .

# Run the container
docker run -p 3002:3002 \
  -e MONGO_URI="mongodb+srv://..." \
  -e CLERK_SECRET_KEY="sk_..." \
  -e CLERK_WEBHOOK_SIGNING_SECRET="whsec_..." \
  -e IMAGEKIT_PRIVATE_KEY="private_..." \
  -e FRONTEND_URL="https://your-domain.com" \
  chat-app
```

> In production the cron job (`cron.js`) automatically starts and pings `GET /health` every **14 minutes** to prevent the server from sleeping on free-tier hosting platforms.

---

## Database Seed

The seed script (`src/seeds/user.seed.js`) inserts 20 dummy users for testing using `bulkWrite` with upsert.

```bash
# Run from the backend directory
node src/seeds/user.seed.js
```

| Seeded User | Email |
|---|---|
| Alex Chen | alex.chen@example.com |
| Sam Taylor | sam.taylor@example.com |
| Jordan Lee | jordan.lee@example.com |
| Maya Patel | maya.patel@example.com |
| Casey Morgan | casey.morgan@example.com |
| Riley Kim | riley.kim@example.com |
| Taylor Brooks | taylor.brooks@example.com |
| Jamie Wilson | jamie.wilson@example.com |
| Morgan Reed | morgan.reed@example.com |
| Avery Scott | avery.scott@example.com |
| Quinn Parker | quinn.parker@example.com |
| Drew Hayes | drew.hayes@example.com |
| Skyler Evans | skyler.evans@example.com |
| Harper Lane | harper.lane@example.com |
| Charlie Bennett | charlie.bennett@example.com |
| Emerson Gray | emerson.gray@example.com |
| Finley Price | finley.price@example.com |
| Rowan Blake | rowan.blake@example.com |
| Sage Cooper | sage.cooper@example.com |
| Reese Carter | reese.carter@example.com |

> **Warning:** Seed users have fake `clerkId` values (e.g. `seed_alex_chen`) and **cannot log in**. They are display-only contacts for testing the sidebar and message queries.

---

*Last updated: 2026-11-16 · Chat App v1.0*
