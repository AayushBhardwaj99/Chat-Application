import express from "express";
import {
  deleteMessages,
  getConversationsForSidebar,
  getMessages,
  getUsersForSidebar,
  sendMessage,
  authorizeSend,
} from "../controllers/message.controller.js";
import { protectRoute } from "../middleware/auth.middleware.js";
import { upload } from "../middleware/upload.middleware.js";

import { userLimit } from "../lib/security.js";

const router = express.Router();

router.use(protectRoute, userLimit(240));
router.param("id", (req, res, next, id) => /^[a-f0-9]{24}$/i.test(id) ? next() : res.status(400).json({ message: "Invalid user ID." }));
const uploads = userLimit(12);

router.get("/users", getUsersForSidebar);
router.get("/conversations", getConversationsForSidebar);
router.get("/:id", getMessages);
router.post("/delete", userLimit(40), deleteMessages);
router.post("/send/:id", userLimit(90), authorizeSend,
  (req, res, next) => req.is("multipart/form-data") ? uploads(req, res, next) : next(),
  upload.single("media"), sendMessage);

export default router;
