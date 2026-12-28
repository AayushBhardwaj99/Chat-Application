import { clerkClient, getAuth } from "@clerk/express";
import { provisionUser } from "../lib/provisionUser.js";

export async function protectRoute(req, res, next) {
  try {
    const { userId } = getAuth(req);

    if (!userId) {
      res.status(401).json({ message: "Unauthorized" });
      return;
    }

    const loadProfile = async () => {
      const clerkUser = await clerkClient.users.getUser(userId);
      const email = clerkUser.emailAddresses?.[0]?.emailAddress || "";
      const fullName =
        [clerkUser.firstName, clerkUser.lastName].filter(Boolean).join(" ") ||
        email.split("@")[0] ||
        "User";

      return { fullName, email, profilePic: clerkUser.imageUrl || "" };
    };

    req.user = await provisionUser(userId, { loadProfile });

    next();
  } catch (error) {
    console.error(JSON.stringify({ event: "Error in protectRoute middleware" }));
    res.status(500).json({ message: "Internal server error" });
  }
}
