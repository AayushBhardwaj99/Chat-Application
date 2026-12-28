import { randomUUID } from "node:crypto";
import ImageKit, { toFile } from "@imagekit/nodejs";

const imagekit = new ImageKit({ privateKey: process.env.IMAGEKIT_PRIVATE_KEY });

function hasImageKitConfig() {
  return Boolean(process.env.IMAGEKIT_PRIVATE_KEY);
}

function presentMedia(message) {
  const result = { ...message };
  for (const field of ["image", "video"]) {
    if (!result[field] || !hasImageKitConfig()) continue;
    const src = result[field];
    const parsed = new URL(src);
    const endpoint = process.env.IMAGEKIT_URL_ENDPOINT || (parsed.hostname === "ik.imagekit.io"
      ? parsed.origin + "/" + parsed.pathname.split("/")[1]
      : parsed.origin);
    const sign = (url, transform) => imagekit.helper.buildSrc({
      src: url, urlEndpoint: endpoint, signed: true, expiresIn: 3600, transformation: [{ raw: transform }],
    });
    result[field] = sign(src, field === "video" ? "q-80,w-640" : "q-auto,w-640,f-auto");
    if (field === "video") result.poster = sign(src.split("?")[0] + "/ik-thumbnail.jpg", "q-80,w-640");
  }
  return result;
}

/**
 * Upload image or video to ImageKit
 * @see https://imagekit.io/docs/api-reference/upload-file/upload-file
 */
async function uploadChatMedia(file, extension) {
  const fileName = randomUUID() + "." + extension;

  const result = await imagekit.files.upload({
    file: await toFile(file.buffer, fileName, { type: file.mimetype }),
    fileName,
    isPrivateFile: true,
    folder: "/chat",
  });

  return { url: result.url, fileId: result.fileId };
}

export const chatMedia = {
  upload: uploadChatMedia,
  discard: fileId => imagekit.files.delete(fileId),
};

export { presentMedia, hasImageKitConfig };
