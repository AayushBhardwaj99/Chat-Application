import mongoose from "mongoose";
import User from "../src/models/user.model.js";
import { fillMissingFields } from "../src/lib/provisionUser.js";
import { isVeyraId } from "../src/lib/veyraId.js";

const [mode, ...extra] = process.argv.slice(2);
const uri = process.env.VEYRA_MIGRATION_URI;
if (!uri || extra.length || !["--dry-run", "--apply"].includes(mode)) {
  console.error("Set VEYRA_MIGRATION_URI and specify --dry-run or --apply.");
  process.exitCode = 1;
} else {
  try {
    // Disable model startup writes even when the database is empty.
    await mongoose.connect(uri, { autoCreate: false, autoIndex: false, serverSelectionTimeoutMS: 10000 });
    const counts = { scanned: 0, missingIds: 0, missingPreferences: 0, invalidIds: 0, duplicateGroups: 0 };
    const projection = { _id: 1, veyraId: 1, allowConnectionRequests: 1 };
    const users = User.collection;
    for await (const user of users.find({}, { projection, batchSize: 250 })) {
      counts.scanned++;
      if (user.veyraId == null) counts.missingIds++;
      else if (!isVeyraId(user.veyraId)) counts.invalidIds++;
      if (user.allowConnectionRequests == null) counts.missingPreferences++;
    }
    const [duplicates] = await users.aggregate([
      { $match: { veyraId: { $type: "string" } } },
      { $group: { _id: "$veyraId", count: { $sum: 1 } } },
      { $match: { count: { $gt: 1 } } },
      { $count: "groups" },
    ], { allowDiskUse: true }).toArray();
    counts.duplicateGroups = duplicates?.groups ?? 0;
    console.log(JSON.stringify(counts));
    if (counts.invalidIds || counts.duplicateGroups) {
      console.error("Resolve invalid or duplicate IDs before migration.");
      process.exitCode = 1;
    } else if (mode === "--apply") {
      await User.createIndexes();
      const missing = { $or: [{ veyraId: null }, { allowConnectionRequests: null }] };
      for await (const user of users.find(missing, { projection, batchSize: 250 }).sort({ _id: 1 })) {
        await fillMissingFields(user);
      }
      const remaining = await users.countDocuments(missing);
      console.log(JSON.stringify({ remaining }));
      if (remaining) process.exitCode = 1;
    }
  } catch (error) {
    console.error(error.code === 11000 ? "Unique index conflict." : "Migration failed. Check database access and indexes.");
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
}
