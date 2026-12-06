import { apiViewer, errorResponse, apiStore } from "@/lib/api";
import {
  creatorExportFilename,
  creatorsToCsv,
  creatorsToExportJson,
} from "@/lib/creators/export";
import { isCreatorOutreachStatus } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const auth = await apiViewer();
  if ("response" in auth) return auth.response;

  const url = new URL(request.url);
  const format = (url.searchParams.get("format") ?? "csv").toLowerCase();
  const status = url.searchParams.get("status");
  const contact = url.searchParams.get("contact");

  const storeLookup = apiStore();

  if ("response" in storeLookup) return storeLookup.response;

  const store = storeLookup.store;
  let creators = await store.listCreators(auth.viewer.userId);
  if (status && isCreatorOutreachStatus(status)) {
    creators = creators.filter((lead) => lead.outreachStatus === status);
  }
  if (contact === "email") creators = creators.filter((lead) => Boolean(lead.email));
  if (contact === "dm") creators = creators.filter((lead) => !lead.email);

  if (format !== "csv" && format !== "json") {
    return errorResponse("Use format=csv or format=json.", 400);
  }

  if (format === "json") {
    const payload = {
      exported_at: new Date().toISOString(),
      creators: creatorsToExportJson(creators),
    };
    return new Response(JSON.stringify(payload, null, 2), {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="${creatorExportFilename().replace(
          /\.csv$/,
          ".json",
        )}"`,
        "Cache-Control": "no-store",
      },
    });
  }

  const csv = creatorsToCsv(creators);
  return new Response(csv, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${creatorExportFilename()}"`,
      "Cache-Control": "no-store",
    },
  });
}
