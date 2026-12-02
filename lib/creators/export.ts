import type { CreatorLead } from "@/lib/types";

export const CREATOR_EXPORT_COLUMNS = [
  "name",
  "handle",
  "platform",
  "email",
  "mx_verified",
  "website",
  "niche",
  "profile_url",
  "pitch_subject",
  "pitch_body",
] as const;

export type CreatorExportColumn = (typeof CREATOR_EXPORT_COLUMNS)[number];
export type CreatorExportRow = Record<CreatorExportColumn, string>;

/** One outreach-ready row, shaped for a Knowrevo CSV import. */
export function creatorExportRow(lead: CreatorLead): CreatorExportRow {
  return {
    name: lead.name,
    handle: lead.handle,
    platform: lead.platform,
    email: lead.email ?? "",
    mx_verified: lead.mxVerified ? "true" : "false",
    website: lead.website ?? "",
    niche: lead.niche,
    profile_url: lead.profileUrl,
    pitch_subject: lead.pitch?.emailSubject ?? "",
    pitch_body: lead.pitch?.emailBody ?? "",
  };
}

function escapeCsv(value: string): string {
  const clean = value ?? "";
  if (/[",\n\r]/.test(clean)) return `"${clean.replace(/"/g, '""')}"`;
  return clean;
}

/** RFC 4180 CSV with a stable header order; newlines inside pitches are quoted. */
export function creatorsToCsv(leads: CreatorLead[]): string {
  const header = CREATOR_EXPORT_COLUMNS.join(",");
  const rows = leads.map((lead) => {
    const row = creatorExportRow(lead);
    return CREATOR_EXPORT_COLUMNS.map((column) => escapeCsv(row[column])).join(",");
  });
  return `${[header, ...rows].join("\r\n")}\r\n`;
}

export function creatorsToExportJson(leads: CreatorLead[]): CreatorExportRow[] {
  return leads.map(creatorExportRow);
}

export function creatorExportFilename(prefix = "knowrevo-creators"): string {
  return `${prefix}-${new Date().toISOString().slice(0, 10)}.csv`;
}
