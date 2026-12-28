import mongoose from "mongoose";

const { ObjectId } = mongoose.Types;

export function canonicalPair(first, second) {
  if (!mongoose.isObjectIdOrHexString(first) || !mongoose.isObjectIdOrHexString(second)) {
    throw new TypeError("Invalid relationship member");
  }
  const a = new ObjectId(first);
  const b = new ObjectId(second);
  if (a.equals(b)) throw new Error("Relationship requires distinct members");
  return a.toHexString() < b.toHexString() ? { memberA: a, memberB: b } : { memberA: b, memberB: a };
}

const userRef = { type: mongoose.Schema.Types.ObjectId, ref: "User" };
const member = { ...userRef, required: true, immutable: true };
const relationshipSchema = new mongoose.Schema({
  memberA: member,
  memberB: member,
  requestedBy: { ...userRef, required() { return this.status !== "none"; } },
  status: {
    type: String,
    required: true,
    default: "none",
    enum: ["none", "pending", "accepted", "declined", "cancelled", "removed"],
  },
  blockedBy: { type: [userRef], default: [], required: true },
  respondedAt: Date,
  requestedAt: Date,
  retryAfter: Date,
  sendFence: { type: Number, select: false },
}, { timestamps: true, optimisticConcurrency: true });

relationshipSchema.pre("validate", function () {
  if (!this.memberA || !this.memberB) return;
  if (this.isNew) Object.assign(this, canonicalPair(this.memberA, this.memberB));
  const isMember = id => this.memberA.equals(id) || this.memberB.equals(id);
  if (this.requestedBy && !isMember(this.requestedBy)) this.invalidate("requestedBy", "Invalid requester");
  const blocks = this.blockedBy ?? [];
  if (!blocks.every(isMember) || new Set(blocks.map(String)).size !== blocks.length) {
    this.invalidate("blockedBy", "Blocks must be distinct members");
  }
  if (blocks.length && ["accepted", "pending"].includes(this.status)) {
    this.invalidate("status", "Blocking requires closing the active relationship");
  }
});

relationshipSchema.index({ memberA: 1, memberB: 1 }, { unique: true });
// Both sides of the membership $or support accepted and incoming lists.
relationshipSchema.index({ memberA: 1, status: 1 });
relationshipSchema.index({ memberB: 1, status: 1 });
relationshipSchema.index({ requestedBy: 1, status: 1 });
relationshipSchema.index({ blockedBy: 1 });

const Relationship = mongoose.model("Relationship", relationshipSchema);

export function membership(actor) {
  return { $or: [{ memberA: actor }, { memberB: actor }] };
}

export function peerOf(row, actor) {
  return row.memberA.equals(actor) ? row.memberB : row.memberA;
}

export const approved = { status: "accepted", blockedBy: { $size: 0 } };

export async function approvedIds(actor) {
  const rows = await Relationship.find({ ...membership(actor), ...approved }).select("memberA memberB").lean();
  return rows.map(row => peerOf(row, actor));
}

export async function approvedRevision(first, second) {
  if (String(first) === String(second).toLowerCase()) return null;
  const row = await Relationship.findOne({ ...canonicalPair(first, second), ...approved }).select("__v").lean();
  return row?.__v ?? null;
}

export async function canMessage(first, second, session, revision) {
  if (String(first) === String(second).toLowerCase()) return false;
  const filter = { ...canonicalPair(first, second), ...approved };
  if (revision !== undefined) filter.__v = revision;
  if (!session) return Boolean(await Relationship.exists(filter));
  // Force write contention with revocation without changing the request revision.
  const result = await Relationship.updateOne(filter, { $inc: { sendFence: 1 } }, { session, timestamps: false });
  return result.modifiedCount === 1;
}

export default Relationship;
