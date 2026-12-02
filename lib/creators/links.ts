/** Gmail web compose, with the pitch prefilled. Opens in a new tab, no sending API. */
export function gmailComposeUrl(input: {
  to?: string | null;
  subject: string;
  body: string;
}): string {
  const params = new URLSearchParams({ view: "cm", fs: "1", su: input.subject, body: input.body });
  if (input.to) params.set("to", input.to);
  return `https://mail.google.com/mail/?${params.toString()}`;
}

/** Desktop mail client fallback. */
export function mailtoUrl(input: {
  to?: string | null;
  subject: string;
  body: string;
}): string {
  const params = new URLSearchParams({ subject: input.subject, body: input.body });
  return `mailto:${encodeURIComponent(input.to ?? "")}?${params.toString()}`;
}

/** Truncates a pitch for a platform DM without cutting mid-word when possible. */
export function clampDm(value: string, max = 320): string {
  const clean = (value ?? "").replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max - 1);
  const space = cut.lastIndexOf(" ");
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).trimEnd()}…`;
}
