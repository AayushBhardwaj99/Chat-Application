import mongoose from "mongoose";

const messageSchema = new mongoose.Schema(
  {
    requestKey: { type: String, select: false },
    deletedFor: { type: [mongoose.Schema.Types.ObjectId], default: undefined, select: false },
    senderId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    receiverId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    text: {
      type: String,
    },
    image: {
      type: String,
    },
    video: {
      type: String,
    },
  },
  { timestamps: true },
);

messageSchema.index({ senderId: 1, receiverId: 1, createdAt: 1, _id: 1 });
messageSchema.index({ receiverId: 1 });

messageSchema.index({ senderId: 1, receiverId: 1, requestKey: 1 }, { unique: true, partialFilterExpression: { requestKey: { $type: "string" } } });

const Message = mongoose.model("Message", messageSchema);

export default Message;
