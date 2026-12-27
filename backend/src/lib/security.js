import { rateLimit } from "express-rate-limit";
import { fileTypeFromBuffer } from "file-type";
import { imageSize } from "image-size";

const formats = new Set(["image/jpeg", "image/png", "image/webp", "image/gif", "image/avif", "video/mp4", "video/webm", "video/quicktime"]);

export function userLimit(limit) {
  return rateLimit({
    windowMs: 60_000, limit, keyGenerator: req => String(req.user._id),
    standardHeaders: "draft-7", legacyHeaders: false,
    message: { message: "Please wait a moment before trying again." },
  });
}

export function validContent(text, hasFile) {
  if (text === undefined) return Boolean(hasFile);
  return typeof text === "string" && text.length <= 10000 && (Boolean(hasFile) || text.trim().length > 0);
}

export async function mediaFormat(file) {
  try {
    const type = await fileTypeFromBuffer(file.buffer);
    if (!type || type.mime !== file.mimetype || !formats.has(type.mime)) return null;
    if (type.mime.startsWith("image/")) {
      const { width, height } = imageSize(file.buffer);
      if (!width || !height || width * height > 40_000_000) return null;
    }
    return type.ext;
  } catch {
    return null;
  }
}
