import { validContent, mediaFormat } from "../lib/security.js";
import User from "../models/user.model.js";
import Message from "../models/message.model.js";
import { hasImageKitConfig, uploadChatMedia, presentMedia } from "../lib/imagekit.js";
import { io } from "../lib/socket.js";
import mongoose from "mongoose";

export async function getUsersForSidebar(req, res) {
  try {
    const loggedInUserId = req.user._id;

    const filteredUsers = await User.find({ _id: { $ne: loggedInUserId } }).select("fullName email profilePic").lean();

    res.status(200).json(filteredUsers);
  } catch (error) {
    console.error(JSON.stringify({ event: "Error in getUsersForSidebar" }));
    res.status(500).json({ message: "Internal server error" });
  }
}

export async function getConversationsForSidebar(req, res) {
  try {
    const loggedInUserId = req.user._id;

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
      { $lookup: { from: "users", localField: "_id", foreignField: "_id", as: "user" } },
      { $unwind: "$user" },
      { $replaceRoot: { newRoot: { $mergeObjects: ["$user", { preview: "$preview" }] } } },
      { $project: { fullName: 1, email: 1, profilePic: 1, preview: 1 } },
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

export async function sendMessage(req, res) {
  try {
    const { text } = req.body ?? {};
    if (!validContent(text, req.file)) return res.status(400).json({ message: "Provide an attachment or up to 10,000 characters." });
    const { id: receiverId } = req.params;
    const senderId = req.user._id;

    if (!await User.exists({ _id: receiverId })) return res.status(404).json({ message: "Recipient unavailable." });

    const requestKey = req.headers?.["idempotency-key"];
    if (requestKey !== undefined && !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(requestKey)) {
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

    let imageUrl;
    let videoUrl;

    if (req.file) {
      if (!hasImageKitConfig()) {
        return res.status(500).json({ message: "Media upload is not configured" });
      }

      const extension = await mediaFormat(req.file);
      if (!extension) return res.status(415).json({ message: "Unsupported or invalid attachment." });
      const url = await uploadChatMedia(req.file, extension);
      if (req.file.mimetype.startsWith("video/")) videoUrl = url;
      else imageUrl = url;
    }

    const newMessage = new Message({
      senderId,
      receiverId,
      text,
      requestKey,
      image: imageUrl,
      video: videoUrl,
    });

    try {
      await newMessage.save();
    } catch (error) {
      if (requestKey && error.code === 11000 && await replay()) return;
      throw error;
    }

    const response = presentMedia(newMessage.toObject());
    delete response.requestKey;
    io.to(String(newMessage.receiverId)).emit("newMessage", response);

    res.status(201).json(response);
  } catch (error) {
    console.error(JSON.stringify({ event: "Error in sendMessage" }));
    res.status(500).json({ message: "Internal server error" });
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
