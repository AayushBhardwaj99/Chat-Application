import express from "express";
import { checkAuth } from "../controllers/auth.controller.js";
import { protectRoute } from "../middleware/auth.middleware.js";

import { userLimit } from "../lib/security.js";

const router = express.Router();

router.get("/check", protectRoute, userLimit(60), checkAuth);

export default router;