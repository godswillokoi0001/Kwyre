import { POST as exportPdfPost } from "../export-pdf/route";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 90;

export const POST = exportPdfPost;

