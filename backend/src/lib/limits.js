import mongoose from "mongoose";

export const Window = mongoose.model("ConnectionWindow", new mongoose.Schema({
  _id: String,
  count: Number,
  expiresAt: { type: Date, expires: 0 },
}));

export async function consume(key, max, seconds, session) {
  const period = seconds * 1000;
  const bucket = Math.floor(Date.now() / period);
  const record = await Window.findOneAndUpdate(
    { _id: key + ":" + bucket },
    { $inc: { count: 1 }, $setOnInsert: { expiresAt: new Date((bucket + 1) * period) } },
    { upsert: true, returnDocument: "after", session },
  );
  return record.count <= max;
}

export function limit(action, max, seconds = 60) {
  return async (req, res, next) => {
    const allowed = await consume(action + ":" + req.user._id, max, seconds);
    if (!allowed) return res.status(429).json({ message: "Please try again later." });
    next();
  };
}

export function transactionsAvailable() {
  const type = mongoose.connection.client?.topology?.description.type;
  return type === "ReplicaSetWithPrimary" || type === "Sharded";
}
