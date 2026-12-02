export interface DecodedDataUrl {
  mime: string;
  buffer: Buffer;
}

const DATA_URL = /^data:([a-z0-9/+.-]+);base64,([a-z0-9+/=\s]+)$/i;

/** Decodes an inline image and rejects anything that is not a real data URL. */
export function decodeDataUrl(value: unknown): DecodedDataUrl | null {
  if (typeof value !== "string") return null;
  const match = DATA_URL.exec(value.trim());
  if (!match) return null;
  try {
    const buffer = Buffer.from(match[2], "base64");
    if (buffer.length === 0) return null;
    return { mime: match[1].toLowerCase(), buffer };
  } catch {
    return null;
  }
}

export function bufferToDataUrl(buffer: Buffer, mime = "image/jpeg"): string {
  return `data:${mime};base64,${buffer.toString("base64")}`;
}

export function isImageDataUrl(value: unknown, maxChars = 6_000_000): boolean {
  return typeof value === "string" && value.length <= maxChars && DATA_URL.test(value.trim());
}

export function escapeXml(value: string): string {
  return (value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

export function escapeHtml(value: string): string {
  return escapeXml(value);
}

/** Formatted SRT timestamp: 00:00:03,500 */
export function srtTime(seconds: number): string {
  const total = Math.max(0, Math.round(seconds * 1000));
  const hours = Math.floor(total / 3_600_000);
  const minutes = Math.floor((total % 3_600_000) / 60_000);
  const secs = Math.floor((total % 60_000) / 1000);
  const millis = total % 1000;
  const pad = (num: number, size = 2) => String(num).padStart(size, "0");
  return `${pad(hours)}:${pad(minutes)}:${pad(secs)},${pad(millis, 3)}`;
}
