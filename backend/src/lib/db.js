import mongoose from "mongoose";
import User from "../models/user.model.js";
import Relationship from "../models/relationship.model.js";
import Message from "../models/message.model.js";
import { Window } from "./limits.js";

export async function connectDb() {
  try {
    const mongoURI = process.env.MONGO_URI;
    if (!mongoURI) {
      throw new Error("Mongo URI is required");
    }

    await mongoose.connect(mongoURI, { serverSelectionTimeoutMS: 10000 });
    await Promise.all([User.init(), Relationship.init(), Message.init(), Window.init()]);

  } catch (error) {

    console.error(JSON.stringify({ event: "MongoDb connection error" }));

    process.exit(1);
  }
}
//1 means failed and 0 means success
