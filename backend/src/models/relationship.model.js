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

const Relationship = mongoose.model("Relationship", relationshipSchema);

export async function canMessage(first, second) {
  return Boolean(await Relationship.exists({
    ...canonicalPair(first, second),
    status: "accepted",
    blockedBy: { $size: 0 },
  }));
}

export default Relationship;
