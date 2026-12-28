import { validContent, mediaFormat } from "../lib/security.js";
import { approvedIds, approvedRevision, canMessage } from "../models/relationship.model.js";
import { Window, transactionsAvailable } from "../lib/limits.js";
import User from "../models/user.model.js";
import Message from "../models/message.model.js";
import { hasImageKitConfig, chatMedia, presentMedia } from "../lib/imagekit.js";
import { io } from "../lib/socket.js";
import mongoose from "mongoose";

export async function getUsersForSidebar(req, res) {
  try {
    const loggedInUserId = req.user._id;

    const filteredUsers = await User.find({ _id: { $in: await approvedIds(loggedInUserId) } }).select("fullName profilePic").lean();

    res.status(200).json(filteredUsers);
  } catch (error) {
    console.error(JSON.stringify({ event: "Error in getUsersForSidebar" }));
    res.status(500).json({ message: "Internal server error" });
  }
}

export async function getConversationsForSidebar(req, res) {
  try {
    const loggedInUserId = req.user._id;

    const connected = await approvedIds(loggedInUserId);
    const conversations = await Message.aggregate([
      // 1. Keep only the messages I sent or received.
      { $match: { deletedFor: { $ne: loggedInUserId }, $or: [{ senderId: loggedInUserId }, { receiverId: loggedInUserId }] } },
      // Keep one bounded preview per partner, even when sent timestamps tie.
      {
        $group: {
          // The partner is the other person on the message (not me).
          _id: { $cond: [{ $eq: ["$senderId", loggedInUserId] }, "$receiverId", "$senderId"] },
          preview: {
            $top: {
              sortBy: { createdAt: -1, _id: -1 },
              output: {
                createdAt: "$createdAt",
                text: {
                  $substrCP: [
                    {
                      $switch: {
                        branches: [
                          { case: "$video", then: "Video" },
                          { case: "$image", then: "Photo" },
                        ],
                        default: "$text",
                      },
                    },
                    0,
                    120,
                  ],
                },
              },
            },
          },
        },
      },
      { $sort: { "preview.createdAt": -1 } },
      { $set: { canSend: { $in: ["$_id", connected] } } },
      { $lookup: {
        from: "users", localField: "_id", foreignField: "_id", as: "user",
        pipeline: [{ $project: { fullName: 1, profilePic: 1 } }],
      } },
      { $unwind: { path: "$user", preserveNullAndEmptyArrays: true } },
      { $set: { canSend: { $and: ["$canSend", { $ne: [{ $type: "$user" }, "missing"] }] } } },
      { $project: {
        preview: 1, canSend: 1,
        fullName: { $cond: ["$canSend", "$user.fullName", "Previous conversation"] },
        profilePic: { $cond: ["$canSend", "$user.profilePic", ""] },
      } },
    ]);

    res.status(200).json(conversations);
  } catch (error) {
    console.error(JSON.stringify({ event: "Error in getConversationsForSidebar" }));
    res.status(500).json({ message: "Internal server error" });
  }
}

export async function getMessages(req, res) {
  try {
    const { id: userToChatId } = req.params;
    const myId = req.user._id;

    const messages = await Message.find({
      deletedFor: { $ne: myId },
      $or: [
        { senderId: myId, receiverId: userToChatId },
        { senderId: userToChatId, receiverId: myId },
      ],
    }).select("senderId receiverId text image video createdAt").sort({ createdAt: 1, _id: 1 }).lean();

    res.status(200).json(messages.map(presentMedia));
  } catch (error) {
    console.error(JSON.stringify({ event: "Error in getMessages" }));
    res.status(500).json({ message: "Internal server error" });
  }
}

function denied(res) {
  return res.status(403).json({ message: "An approved connection is required." });
}

export async function authorizeSend(req, res, next) {
  req.approvalRevision = await approvedRevision(req.user._id, req.params.id);
  if (req.approvalRevision === null || !await User.exists({ _id: req.params.id })) return denied(res);
  if (!transactionsAvailable()) return res.status(503).json({ message: "Messaging unavailable." });
  next();
}

export async function sendMessage(req, res) {
  let upload;
  let lease;
  let committed = false;
  let uncertain = false;
  try {
    const senderId = req.user._id;
    const receiverId = req.params.id;
    const revision = req.approvalRevision ?? await approvedRevision(senderId, receiverId);
    if (revision === null || !await canMessage(senderId, receiverId, null, revision)) return denied(res);
    const { text } = req.body ?? {};
    if (!validContent(text, req.file)) return res.status(400).json({ message: "Provide an attachment or up to 10,000 characters." });
    const requestKey = req.headers?.["idempotency-key"];
    if (requestKey !== undefined && !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(requestKey)) {
      return res.status(400).json({ message: "Invalid message request key." });
    }
    const replay = async () => {
      const prior = await Message.findOne({ senderId, receiverId, requestKey }).select("+deletedFor").lean();
      if (!prior) return false;
      if (prior.deletedFor?.some(id => String(id) === String(senderId))) {
        res.status(409).json({ message: "This message was already deleted." });
      } else {
        delete prior.deletedFor;
        res.status(200).json(presentMedia(prior));
      }
      return true;
    };
    if (requestKey && await replay()) return;
    const fields = { senderId, receiverId, text, requestKey };
    if (req.file) {
      if (!hasImageKitConfig()) return res.status(503).json({ message: "Media unavailable." });
      const extension = await mediaFormat(req.file);
      if (!extension) return res.status(415).json({ message: "Unsupported or invalid attachment." });
      if (requestKey) {
        // Keep concurrent retries from uploading the same file twice.
        try {
          lease = await Window.create({
            _id: ["upload", senderId, receiverId.toLowerCase(), requestKey].join(":"),
            expiresAt: new Date(Date.now() + 15 * 60000),
          });
        } catch (error) {
          if (error.code !== 11000) throw error;
          return res.status(409).json({ message: "Upload already in progress." });
        }
        if (await replay()) return;
      }
      if (!await canMessage(senderId, receiverId, null, revision)) return denied(res);
      upload = await chatMedia.upload(req.file, extension);
      fields[req.file.mimetype.startsWith("video/") ? "video" : "image"] = upload.url;
    }

    let saved;
    try {
      saved = await mongoose.connection.transaction(async session => {
        if (!await canMessage(senderId, receiverId, session, revision)) return null;
        if (!await User.exists({ _id: receiverId }).session(session)) return null;
        return new Message(fields).save({ session });
      });
    } catch (error) {
      uncertain = Boolean(error.hasErrorLabel?.("UnknownTransactionCommitResult"));
      if (requestKey && error.code === 11000 && await replay()) return;
      throw error;
    }
    if (!saved) return denied(res);
    committed = true;
    const response = presentMedia(saved.toObject());
    delete response.requestKey;
    io.to(String(saved.receiverId)).emit("newMessage", response);
    res.status(201).json(response);
  } catch {
    res.status(503).json({ message: "Could not send message." });
  } finally {
    if (upload?.fileId && !committed && !uncertain) {
      await chatMedia.discard(upload.fileId).catch(() => console.warn("Private upload cleanup failed"));
    }
    if (lease && !uncertain) {
      await Window.deleteOne({ _id: lease._id, expiresAt: lease.expiresAt }).catch(() => console.warn("Upload lease cleanup deferred"));
    }
  }
}

export async function deleteMessages(req, res) {
  const { messageIds, scope } = req.body ?? {};
  if (!["self", "everyone"].includes(scope) || !Array.isArray(messageIds) ||
      !messageIds.length || messageIds.length > 500 ||
      !messageIds.every((id) => typeof id === "string" && /^[a-f0-9]{24}$/i.test(id))) {
    return res.status(400).json({ message: "Choose between 1 and 500 valid messages." });
  }

  const ids = [...new Set(messageIds.map((id) => id.toLowerCase()))];
  const me = req.user._id;
  const everyone = scope === "everyone";
  const filter = { _id: { $in: ids } };
  if (everyone) filter.senderId = me;
  else filter.$or = [{ senderId: me }, { receiverId: me }];

  async function applyDeletion(session) {
    const rows = await Message.find(filter).select("senderId receiverId").session(session);
    if (rows.length !== ids.length) return null;

    const peers = new Set(rows.map((row) =>
      String(row.senderId.equals(me) ? row.receiverId : row.senderId)
    ));
    if (peers.size !== 1) return null;
    const [peer] = peers;
    const update = everyone
      ? { $addToSet: { deletedFor: { $each: [me, peer] } }, $unset: { text: 1, image: 1, video: 1 } }
      : { $addToSet: { deletedFor: me } };
    const result = await Message.updateMany(filter, update, { session, timestamps: false });
    if (result.matchedCount !== ids.length) throw new Error("Message set changed");
    return peer;
  }

  try {
    // Standalone MongoDB supports atomic document updates but no multi-document transactions.
    const topology = mongoose.connection.client.topology.description.type;
    const transactional = topology.startsWith("ReplicaSet") || topology === "Sharded";
    const peer = transactional && ids.length > 1
      ? await mongoose.connection.transaction(applyDeletion)
      : await applyDeletion(null);
    if (!peer) {
      return res.status(403).json({ message: "These messages cannot be deleted together or with this option." });
    }
    const result = { messageIds: ids, scope, conversationId: peer };
    io.to(String(me)).emit("messagesDeleted", result);
    if (everyone && peer !== String(me)) {
      io.to(peer).emit("messagesDeleted", { ...result, conversationId: String(me) });
    }
    return res.json(result);
  } catch (error) {
    console.error(JSON.stringify({ event: "Error deleting messages" }));
    return res.status(500).json({ message: "Could not delete messages. Please try again." });
  }
}
