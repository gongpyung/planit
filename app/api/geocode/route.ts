import { NextResponse } from "next/server";
import { PayloadTooLargeError, readJsonObject, repoErrorResponse, requireEditor } from "@/lib/api";
import { geocodeBatch, type GeocodeItem } from "@/lib/geocode";

const MAX_GEOCODE_ITEMS = 20;

export async function POST(request: Request) {
  const denied = await requireEditor();
  if (denied) return denied;

  let body: Record<string, unknown> | null;
  try {
    body = await readJsonObject(request, { maxBytes: 16_384 });
  } catch (error) {
    if (error instanceof PayloadTooLargeError) {
      return repoErrorResponse(error, "요청 크기가 제한을 초과했습니다.");
    }
    return NextResponse.json({ error: "잘못된 요청 본문입니다." }, { status: 400 });
  }

  if (!body || !Array.isArray(body.items)) {
    return NextResponse.json({ error: "items 배열이 필요합니다." }, { status: 400 });
  }

  const items: GeocodeItem[] = [];
  for (const raw of body.items.slice(0, MAX_GEOCODE_ITEMS)) {
    if (!raw || typeof raw !== "object") continue;
    const entry = raw as Record<string, unknown>;
    const id = typeof entry.id === "string" ? entry.id.trim().slice(0, 80) : "";
    const query = typeof entry.query === "string" ? entry.query.trim().slice(0, 200) : "";
    const destination =
      typeof entry.destination === "string" ? entry.destination.trim().slice(0, 120) || undefined : undefined;
    if (id && query) {
      items.push({ id, query, destination });
    }
  }

  const results = await geocodeBatch(items, { signal: request.signal });
  return NextResponse.json({ results });
}
