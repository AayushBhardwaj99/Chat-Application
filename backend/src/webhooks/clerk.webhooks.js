import express from "express";
import User from "../models/user.model.js";
import { provisionUser } from "../lib/provisionUser.js";
import { connectionsChanged, io } from "../lib/socket.js";
import Relationship, { membership, peerOf } from "../models/relationship.model.js";
import { verifyWebhook } from "@clerk/backend/webhooks";

const router = express.Router();

router.post("/", async (req, res) => {
  try {
    const signingSecret = process.env.CLERK_WEBHOOK_SIGNING_SECRET;
    if (!signingSecret) {
      res.status(503).json({ message: "Webhook secret is not provided" });
      return;
    }

    // clerk's verifier expects a Web Request with the raw body; express.raw gives a Buffer.
    const payload = Buffer.isBuffer(req.body) ? req.body.toString("utf8") : String(req.body);
    const request = new Request("http://internal/webhooks/clerk", {
      method: "POST",
      headers: new Headers(req.headers),
      body: payload,
    });

    // throws if the signature is wrong or the body was tampered with; only then do we trust evt.
    const evt = await verifyWebhook(request, { signingSecret });

    if (evt.type === "user.created" || evt.type === "user.updated") {
      const u = evt.data;

      const email =
        u.email_addresses?.find((e) => e.id === u.primary_email_address_id)?.email_address ??
        u.email_addresses?.[0]?.email_address;

      const fullName =
        [u.first_name, u.last_name].filter(Boolean).join(" ") || u.username || email?.split("@")[0];

      await provisionUser(u.id, { profile: { email, fullName, profilePic: u.image_url } });
    }

    if (evt.type === "user.deleted") {
      if (evt.data.id) {
        const removed = await User.findOneAndDelete({ clerkId: evt.data.id }).select("_id");
        if (removed) {
          io.in(String(removed._id)).disconnectSockets(true);
          const rows = Relationship.find({
            ...membership(removed._id), status: { $in: ["pending", "accepted"] }, blockedBy: { $size: 0 },
          }).select("memberA memberB").lean();
          for await (const row of rows) {
            const result = await Relationship.updateOne({
              _id: row._id, status: { $in: ["pending", "accepted"] }, blockedBy: { $size: 0 },
            }, { $set: { status: "removed", respondedAt: new Date() }, $inc: { __v: 1 } });
            if (result.modifiedCount) connectionsChanged(peerOf(row, removed._id));
          }
        }
      }
    }

    res.status(200).json({ received: true });
  } catch (error) {
    console.error(JSON.stringify({ event: "Error in Clerk webhook" }));
    res.status(400).json({ message: "Webhook verification failed" });
  }
});

export default router;
