import { randomBytes } from "node:crypto";

const alphabet = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const pattern = new RegExp(`^VY(?:-[${alphabet}]{4}){3}$`);

export function generateVeyraId() {
  // Each byte has exactly eight possible values for each five-bit suffix.
  const code = Array.from(randomBytes(12), byte => alphabet[byte & 31]).join("");
  return `VY-${code.slice(0, 4)}-${code.slice(4, 8)}-${code.slice(8)}`;
}

export function isVeyraId(value) {
  return typeof value === "string" && pattern.test(value);
}

export function normalizeVeyraId(value) {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (/[^a-zA-Z0-9-]/.test(trimmed)) return null;
  const code = trimmed.toUpperCase();
  return isVeyraId(code) ? code : null;
}

export async function withUniqueVeyraId(write) {
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      return await write(generateVeyraId());
    } catch (error) {
      if (error.code !== 11000 || error.keyPattern?.veyraId !== 1) throw error;
    }
  }
  throw new Error("Veyra ID collision retry limit reached");
}
