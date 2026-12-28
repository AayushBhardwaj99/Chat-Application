import express from "express";
import { protectRoute } from "../middleware/auth.middleware.js";
import { userLimit } from "../lib/security.js";
import { limit } from "../lib/limits.js";
import { connectionError, list, mutate, ownCode, preferences, requestConnection, rotate } from "../controllers/connection.controller.js";

const router = express.Router();
router.use(protectRoute, userLimit(180));
router.get("/me", ownCode);
router.post("/me/rotate", limit("rotate", 3, 3600), rotate);
router.patch("/me/preferences", limit("preferences", 10), preferences);
router.get("/", list("accepted"));
router.get("/blocked", list("blocked"));
router.get("/requests", list("requests"));
router.post("/requests", limit("submit", 10), limit("hourly", 40, 3600), requestConnection);

const write = limit("mutation", 40);
for (const action of ["accept", "decline", "cancel"]) {
  router.post("/requests/:id/" + action, write, mutate(action));
}
for (const action of ["remove", "block", "unblock"]) {
  router.post("/:id/" + action, write, mutate(action));
}
router.post("/history/:id/block", write, mutate("history"));
router.use(connectionError);

export default router;
