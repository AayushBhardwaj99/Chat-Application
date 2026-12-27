import mongoose from "mongoose";

export async function connectDb() {
  try {
    const mongoURI = process.env.MONGO_URI;
    if (!mongoURI) {
      throw new Error("Mongo URI is required");
    }

    await mongoose.connect(mongoURI, { serverSelectionTimeoutMS: 10000 });

  } catch (error) {

    console.error(JSON.stringify({ event: "MongoDb connection error" }));

    process.exit(1);
  }
}
//1 means failed and 0 means success
