import User from "../models/user.model.js";
import { withUniqueVeyraId } from "./veyraId.js";

// Conditional writes also protect a concurrent migration, ID rotation or opt-out.
export async function fillMissingFields(user) {
  if (user.veyraId == null) {
    await withUniqueVeyraId(veyraId => User.collection.updateOne(
      { _id: user._id, veyraId: null }, { $set: { veyraId } },
    ));
  }
  if (user.allowConnectionRequests == null) {
    await User.collection.updateOne(
      { _id: user._id, allowConnectionRequests: null }, { $set: { allowConnectionRequests: true } },
    );
  }
}

// Webhooks supply authoritative updates. The sign-in fallback fetches a profile
// only when the webhook hasn't provisioned the account yet.
export async function provisionUser(clerkId, { profile, loadProfile }) {
  if (typeof clerkId !== "string" || !clerkId) throw new Error("Missing Clerk identity");
  const existing = () => profile
    ? User.findOneAndUpdate({ clerkId }, { $set: profile }, { returnDocument: "after" })
    : User.findOne({ clerkId });
  let user = await existing().select("+veyraId +allowConnectionRequests").lean();
  if (!user) {
    const fields = profile ?? await loadProfile();
    try {
      return await withUniqueVeyraId(veyraId => User.findOneAndUpdate(
        { clerkId },
        {
          $setOnInsert: { clerkId, veyraId, allowConnectionRequests: true, ...(profile ? {} : fields) },
          ...(profile && { $set: profile }),
        },
        { upsert: true, returnDocument: "after" },
      ).lean());
    } catch (error) {
      // Either unique profile index can win a race between signup and webhook.
      if (error.code !== 11000 || !(error.keyPattern?.clerkId || error.keyPattern?.email)) throw error;
      user = await existing().select("+veyraId +allowConnectionRequests").lean();
      if (!user) throw error;
    }
  }
  await fillMissingFields(user);
  delete user.veyraId;
  delete user.allowConnectionRequests;
  return user;
}
