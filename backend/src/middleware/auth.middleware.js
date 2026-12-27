import { clerkClient, getAuth } from "@clerk/express";
import User from "../models/user.model.js";

export async function protectRoute(req, res, next) {
  try {
    const { userId } = getAuth(req);

    if (!userId) {
      res.status(401).json({ message: "Unauthorized" });
      return;
    }

    let user = await User.findOne({ clerkId: userId });

    if (!user) {
      const clerkUser = await clerkClient.users.getUser(userId);
      const email = clerkUser.emailAddresses?.[0]?.emailAddress || "";
      const fullName =
        [clerkUser.firstName, clerkUser.lastName].filter(Boolean).join(" ") ||
        email.split("@")[0] ||
        "User";

      user = await User.findOneAndUpdate(
        { clerkId: userId },
        {
          $setOnInsert: {
            clerkId: userId,
            fullName,
            email,
            profilePic: clerkUser.imageUrl || "",
          },
        },
        { upsert: true, returnDocument: "after" },
      );
    }

    req.user = user;

    next();
  } catch (error) {
    console.error(JSON.stringify({ event: "Error in protectRoute middleware" }));
    res.status(500).json({ message: "Internal server error" });
  }
}