import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from "node:crypto";

const PREFIX = "v1";
const SALT = "dps.provider-keys.v1";
const MIN_SECRET_LENGTH = 16;
/** Only ever used for a local, credential-free development workspace. */
const LOCAL_DEV_SECRET = "digital-product-suite-local-dev-secret-change-me";

function isProduction(): boolean {
  return process.env.NODE_ENV === "production";
}

/**
 * Derives the AES key. Production fails closed: without a strong
 * ENCRYPTION_SECRET nothing is encrypted or decrypted with a known key.
 */
function encryptionKey(): Buffer {
  const secret = (process.env.ENCRYPTION_SECRET ?? "").trim();

  if (!secret) {
    if (isProduction()) {
      throw new Error(
        "ENCRYPTION_SECRET is not configured. Provider keys cannot be encrypted or decrypted safely.",
      );
    }
    return scryptSync(LOCAL_DEV_SECRET, SALT, 32);
  }

  if (secret.length < MIN_SECRET_LENGTH) {
    if (isProduction()) {
      throw new Error(
        `ENCRYPTION_SECRET is too short (minimum ${MIN_SECRET_LENGTH} characters). Generate a random 32+ character secret.`,
      );
    }
  }

  return scryptSync(secret, SALT, 32);
}

/** AES-256-GCM encryption. Output: v1:<iv>:<tag>:<ciphertext> (base64). */
export function encryptSecret(plaintext: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [PREFIX, iv.toString("base64"), tag.toString("base64"), encrypted.toString("base64")].join(
    ":",
  );
}

export function decryptSecret(payload: string): string {
  const parts = (payload ?? "").split(":");
  if (parts.length !== 4 || parts[0] !== PREFIX) {
    throw new Error("Stored credential is not in the expected encrypted format.");
  }
  const [, ivB64, tagB64, dataB64] = parts;
  const decipher = createDecipheriv("aes-256-gcm", encryptionKey(), Buffer.from(ivB64, "base64"));
  decipher.setAuthTag(Buffer.from(tagB64, "base64"));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(dataB64, "base64")),
    decipher.final(),
  ]);
  return decrypted.toString("utf8");
}

/** Never log or render a full key. */
export function maskSecret(secret: string): string {
  const clean = (secret ?? "").trim();
  if (!clean) return "Not configured";
  if (clean.length <= 8) return "••••";
  return `${clean.slice(0, 3)}••••••${clean.slice(-4)}`;
}

export function hasEncryptionSecret(): boolean {
  return Boolean((process.env.ENCRYPTION_SECRET ?? "").trim());
}

/** True when the configured secret is long enough for production use. */
export function hasStrongEncryptionSecret(): boolean {
  const secret = (process.env.ENCRYPTION_SECRET ?? "").trim();
  return secret.length >= MIN_SECRET_LENGTH;
}
