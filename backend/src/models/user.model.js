import mongoose from "mongoose";
import { isVeyraId } from "../lib/veyraId.js";

const userSchema = new mongoose.Schema(
  {
    veyraId: { type: String, select: false, validate: isVeyraId },
    allowConnectionRequests: { type: Boolean, default: true, select: false },
    clerkId: {
      type: String,
      required: true,
      unique: true,
    },
    email: {
      type: String,
      required: true,
      unique: true,
    },
    fullName: {
      type: String,
      required: true,
    },
    profilePic: {
      type: String,
      default: "",
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, data) {
        delete data.veyraId;
        delete data.allowConnectionRequests;
        return data;
      },
    },
  },
);

userSchema.index({ veyraId: 1 }, {
  unique: true,
  partialFilterExpression: { veyraId: { $type: "string" } },
});

const User = mongoose.model("User", userSchema);

export default User;
