import mongoose from "mongoose";
import User from "../models/user.model.js";
import Message from "../models/message.model.js";
import Relationship, { approved, canonicalPair, membership, peerOf } from "../models/relationship.model.js";
import { normalizeVeyraId, withUniqueVeyraId } from "../lib/veyraId.js";
import { consume, transactionsAvailable } from "../lib/limits.js";
import { connectionsChanged, identityChanged, refreshPair } from "../lib/socket.js";

const unavailable = () => Object.assign(new Error("Unavailable"), { status: 404 });
const conflict = () => Object.assign(new Error("State changed"), { status: 409 });
const invalid = () => Object.assign(new Error("Invalid input"), { status: 400 });
const validId = value => typeof value === "string" && /^[a-f0-9]{24}$/i.test(value);

function only(body, field) {
  if (!body || Object.keys(body).length !== 1 || !Object.hasOwn(body, field)) throw invalid();
  return body[field];
}

export function connectionError(error, req, res, next) {
  if (res.headersSent) return next(error);
  const status = error.code === 11000 || error.name === "VersionError" ? 409 : error.status;
  const messages = {
    400: "Invalid input.", 404: "Connection unavailable.", 409: "State changed. Refresh and try again.",
  };
  res.status(messages[status] ? status : 503).json({ message: messages[status] ?? "Service unavailable." });
}

export async function ownCode(req, res) {
  const owner = await User.findById(req.user._id).select("veyraId allowConnectionRequests -_id").lean();
  if (!owner?.veyraId) throw unavailable();
  res.json(owner);
}

export async function rotate(req, res) {
  if (Object.keys(req.body ?? {}).length) throw invalid();
  const current = await User.findById(req.user._id).select("+veyraId").lean();
  if (!current) throw unavailable();
  const updated = await withUniqueVeyraId(async veyraId => {
    if (veyraId === current.veyraId) throw conflict();
    return User.findOneAndUpdate({ _id: current._id, veyraId: current.veyraId },
      { $set: { veyraId } }, { returnDocument: "after" }).select("veyraId allowConnectionRequests -_id").lean();
  });
  if (!updated) throw conflict();
  identityChanged(current._id);
  res.json(updated);
}

export async function preferences(req, res) {
  const allowConnectionRequests = only(req.body, "allowConnectionRequests");
  if (typeof allowConnectionRequests !== "boolean") throw invalid();
  const previous = await User.findOneAndUpdate({ _id: req.user._id }, { $set: { allowConnectionRequests } },
    { returnDocument: "before" }).select("allowConnectionRequests").lean();
  if (!previous) throw unavailable();
  if (previous.allowConnectionRequests !== allowConnectionRequests) identityChanged(req.user._id);
  res.json({ allowConnectionRequests });
}

function pendingDto(row) {
  return { id: row._id, revision: row.__v, requestedAt: row.requestedAt };
}

export const list = kind => async (req, res) => {
  const actor = req.user._id;
  const { after, direction } = req.query;
  const filter = membership(actor);
  if (after !== undefined) {
    if (!validId(after)) throw invalid();
    filter._id = { $gt: after };
  }
  if (kind === "requests") {
    if (!["incoming", "outgoing"].includes(direction)) throw invalid();
    filter.status = "pending";
    filter.blockedBy = { $size: 0 };
    filter.requestedBy = direction === "incoming" ? { $ne: actor } : actor;
  } else if (kind === "blocked") {
    filter.blockedBy = actor;
  } else {
    Object.assign(filter, approved);
  }
  const rows = await Relationship.find(filter).sort({ _id: 1 }).limit(51).lean();
  const next = rows.length > 50 ? rows[49]._id : null;
  const page = rows.slice(0, 50);
  if (kind === "blocked") {
    return res.json({ items: page.map(row => ({ id: row._id })), next });
  }
  if (kind === "requests" && direction === "outgoing") {
    return res.json({ items: page.map(pendingDto), next });
  }
  const users = await User.find({ _id: { $in: page.map(row => peerOf(row, actor)) } })
    .select("fullName profilePic").lean();
  const profiles = new Map(users.map(user => [String(user._id), user]));
  const items = [];
  for (const row of page) {
    const user = profiles.get(String(peerOf(row, actor)));
    const display = { fullName: user?.fullName ?? "Former user", profilePic: user?.profilePic ?? "" };
    if (kind === "accepted") {
      if (user) items.push({ id: row._id, revision: row.__v, user, canSend: true });
    } else {
      items.push({ ...pendingDto(row), user: display });
    }
  }
  res.json({ items, next });
};

async function createRequest(actor, veyraId, session) {
  // A real write serializes this decision with rotation and preference updates.
  const target = await User.findOneAndUpdate(
    { veyraId, allowConnectionRequests: true, _id: { $ne: actor } },
    { $inc: { __v: 1 } }, { session, timestamps: false },
  ).select("_id");
  if (!target) throw unavailable();
  // Serialize a new outgoing row with deletion of the requesting account too.
  const owner = await User.updateOne({ _id: actor }, { $inc: { __v: 1 } }, { session, timestamps: false });
  if (!owner.matchedCount) throw unavailable();
  const pair = canonicalPair(actor, target._id);
  const row = await Relationship.findOne(pair).session(session) ?? new Relationship(pair);
  if (row.blockedBy.length || row.status === "accepted" || row.retryAfter > new Date()) throw unavailable();
  if (row.status === "pending") {
    if (!row.requestedBy.equals(actor)) throw unavailable();
    return { status: 200, data: pendingDto(row) };
  }
  if (!await consume("inbox:" + target._id, 30, 3600, session)) throw unavailable();
  row.set({ status: "pending", requestedBy: actor, requestedAt: new Date(), respondedAt: null, retryAfter: null });
  await row.save({ session });
  return { status: 201, data: pendingDto(row), recipient: target._id };
}

export async function requestConnection(req, res) {
  const code = normalizeVeyraId(only(req.body, "veyraId"));
  if (!code) throw invalid();
  if (!transactionsAvailable()) return res.status(503).json({ message: "Service unavailable." });
  const run = () => mongoose.connection.transaction(session => createRequest(req.user._id, code, session));
  // Opposite requests can insert the same canonical pair concurrently.
  const result = await run().catch(error => {
    if (error.code === 11000 && error.keyPattern?.memberA) return run();
    throw error;
  });
  if (result.status === 201) connectionsChanged(req.user._id, result.recipient);
  res.status(result.status).json(result.data);
}

function transition(row, actor, action, revision) {
  const now = new Date();
  if (action === "block") {
    row.blockedBy.addToSet(actor);
    row.status = row.requestedBy ? "removed" : "none";
  } else if (action === "unblock") {
    if (!row.blockedBy.includes(actor)) throw unavailable();
    row.blockedBy.pull(actor);
  } else {
    if (row.blockedBy.length) throw unavailable();
    if (row.__v !== revision) throw conflict();
    if (action === "remove") {
      if (row.status !== "accepted") throw conflict();
      row.status = "removed";
    } else {
      if (row.status !== "pending") throw conflict();
      if (row.requestedBy.equals(actor) !== (action === "cancel")) throw unavailable();
      row.status = { accept: "accepted", decline: "declined", cancel: "cancelled" }[action];
      if (action === "decline") row.retryAfter = new Date(now.getTime() + 86400000);
      if (action === "cancel") row.retryAfter = new Date(now.getTime() + 60000);
    }
  }
  row.respondedAt = now;
}

export const mutate = action => async (req, res) => {
  const actor = req.user._id;
  const { id } = req.params;
  if (!validId(id)) throw invalid();
  let revision;
  if (["block", "unblock", "history"].includes(action)) {
    if (Object.keys(req.body ?? {}).length) throw invalid();
  } else {
    revision = only(req.body, "revision");
    if (!Number.isSafeInteger(revision) || revision < 0) throw invalid();
  }
  if (!transactionsAvailable()) return res.status(503).json({ message: "Service unavailable." });
  const change = await mongoose.connection.transaction(async session => {
    let row;
    if (action === "history") {
      if (actor.equals(id)) throw unavailable();
      const visible = await Message.exists({ deletedFor: { $ne: actor }, $or: [
        { senderId: actor, receiverId: id }, { senderId: id, receiverId: actor },
      ] }).session(session);
      if (!visible) throw unavailable();
      const pair = canonicalPair(actor, id);
      row = await Relationship.findOne(pair).session(session) ?? new Relationship(pair);
    } else {
      row = await Relationship.findOne({ _id: id, ...membership(actor) }).session(session);
      if (!row) throw unavailable();
    }
    const other = peerOf(row, actor);
    const pair = canonicalPair(actor, other);
    if (!row.memberA.equals(pair.memberA)) throw unavailable();
    const wasAccepted = row.status === "accepted";
    const wasVisible = wasAccepted || row.status === "pending";
    if (["history", "block"].includes(action) && row.blockedBy.includes(actor)) return null;
    transition(row, actor, action === "history" ? "block" : action, revision);
    await row.save({ session });
    return { other, wasVisible, permissionChanged: wasAccepted !== (row.status === "accepted") };
  });
  // Only publish the committed attempt. A neutral block is private to its owner.
  if (change) {
    if (change.permissionChanged) refreshPair(actor, change.other);
    if (change.wasVisible) connectionsChanged(actor, change.other);
    else connectionsChanged(actor);
  }
  res.sendStatus(204);
};
