# Troubleshooting: Seeded Users Not Visible in Users List

## Symptom
- The **Users** tab in the sidebar showed `"No people match your search."` even though `test.users` in MongoDB had 20 seeded documents.
- `GET http://localhost:3002/api/messages/users` was failing on the frontend.

---

## Root Causes

### 1. Clerk JWT Verification Failure (`401 Unauthorized` / `X-Clerk-Auth-Reason: unexpected-error`)
- **Cause**: `@clerk/express` (`clerkMiddleware()`) was timing out / failing when trying to fetch Clerk's JWKS from `api.clerk.com` over the network.
- **Fix**:
  1. Copied the **JWT Public Key** (PEM format) from **Clerk Dashboard → API Keys → Show JWT public key**.
  2. Added it to `backend/.env` as `CLERK_JWT_KEY` wrapped in double quotes so `dotenv` reads all lines:
     ```env
     CLERK_JWT_KEY="-----BEGIN PUBLIC KEY-----
     ...
     -----END PUBLIC KEY-----"
     ```
  3. Restarted the backend server (`npm run dev`). This lets `@clerk/express` verify session JWTs locally without a network call.

### 2. Signed-In Clerk User Not Synced to MongoDB (`404 Not Found`)
- **Cause**: `protectRoute` in `backend/src/middleware/auth.middleware.js` queried:
  ```js
  const user = await User.findOne({ clerkId: userId });
  if (!user) {
    return res.status(404).json({ message: "User profile is not synced yet" });
  }
  ```
  Because the Clerk webhook (`POST /api/webhooks/clerk`) cannot reach `localhost:3002` in local development without a tunnel, new Clerk users (including Google sign-ins) did not exist in `test.users`.
- **Fix in `backend/src/middleware/auth.middleware.js`**:
  - Imported `clerkClient` from `@clerk/express`.
  - When `User.findOne({ clerkId: userId })` returns `null`, `protectRoute` now fetches the user's profile via `clerkClient.users.getUser(userId)` and upserts them into MongoDB (`User.findOneAndUpdate` with `{ upsert: true, new: true }`), so any new sign-in is automatically synced to `test.users` and appears in the **Users** list.
- **Note on `CLERK_SECRET_KEY`**: `clerkClient.users.getUser(userId)` requires a valid ASCII `CLERK_SECRET_KEY` in `backend/.env` (a non-ASCII character like `€` causes `Cannot convert argument to a ByteString`).

---

## Making New Google Sign-Ins Appear Automatically
New users are currently only synced to MongoDB via `POST /api/webhooks/clerk` (`backend/src/webhooks/clerk.webhooks.js`). To ensure any new Google sign-in appears in the **Users** list:
1. **Webhook + Tunnel (local/prod)**: Expose the backend with `ngrok http 3002`, point **Clerk Dashboard → Webhooks** to `<ngrok-url>/api/webhooks/clerk` (`user.created`, `user.updated`), and set `CLERK_WEBHOOK_SIGNING_SECRET` in `backend/.env`.
2. **Auto-sync fallback in `protectRoute`**: If `User.findOne({ clerkId: userId })` returns `null`, fetch the profile via `clerkClient.users.getUser(userId)` and upsert it into `User` so any signed-in user is immediately stored in `test.users`.
