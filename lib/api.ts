import { NextResponse } from "next/server";
import { getViewer, type Viewer } from "@/lib/auth";

export const ROUTE_RUNTIME = "nodejs";

export function errorResponse(
  message: string,
  status = 400,
  extra: Record<string, unknown> = {},
): NextResponse {
  return NextResponse.json(
    { ok: false, error: message, ...extra },
    {
      status,
      headers: { "Cache-Control": "no-store", "Content-Type": "application/json; charset=utf-8" },
    },
  );
}

export function okResponse(data: Record<string, unknown>, status = 200): NextResponse {
  return NextResponse.json(
    { ok: true, ...data },
    {
      status,
      headers: { "Cache-Control": "no-store" },
    },
  );
}

export async function readJsonBody<T>(request: Request): Promise<T | null> {
  try {
    return (await request.json()) as T;
  } catch {
    return null;
  }
}

export async function apiViewer(): Promise<{ viewer: Viewer } | { response: NextResponse }> {
  const viewer = await getViewer();
  if (!viewer) {
    return { response: errorResponse("Sign in to use the workspace.", 401) };
  }
  return { viewer };
}

export function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
