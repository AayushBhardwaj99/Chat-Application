import express from "express";
import mongoose from "mongoose";
import User from "../models/user.model.js";
import { provisionUser } from "../lib/provisionUser.js";
import { connectionsChanged, io, refreshPair } from "../lib/socket.js";
import Relationship, { membership, peerOf } from "../models/relationship.model.js";
import { verifyWebhook } from "@clerk/backend/webhooks";

const router = express.Router();

router.post("/", async (req, res) => {
  let verified = false;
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
    verified = true;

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
        const closed = await mongoose.connection.transaction(async session => {
          const removed = await User.findOneAndDelete({ clerkId: evt.data.id }, { session }).select("_id");
          if (!removed) return null;
          const filter = { ...membership(removed._id), status: { $in: ["pending", "accepted"] } };
          const rows = await Relationship.find(filter).session(session).select("memberA memberB").lean();
          await Relationship.updateMany(filter,
            { $set: { status: "removed", respondedAt: new Date() }, $inc: { __v: 1 } }, { session });
          return { id: removed._id, peers: rows.map(row => peerOf(row, removed._id)) };
        });
        if (closed) {
          io.in(String(closed.id)).disconnectSockets(true);
          for (const peer of closed.peers) {
            refreshPair(peer, closed.id);
            connectionsChanged(peer);
          }
        }
      }
    }

    res.status(200).json({ received: true });
  } catch (error) {
    console.error(JSON.stringify({ event: "Error in Clerk webhook" }));
    if (verified) return res.status(503).json({ message: "Webhook processing unavailable" });
    res.status(400).json({ message: "Webhook verification failed" });
  }
});

export default router;
