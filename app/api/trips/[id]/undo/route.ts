import { NextResponse } from "next/server";
import { parseExpectedVersion, repoErrorResponse, requireEditor } from "@/lib/api";
import { defaultTripsRepo } from "@/lib/db/trips";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const denied = await requireEditor();
  if (denied) return denied;

  const { id } = await params;
  let parsed: unknown;
  try {
    const raw = await request.text();
    parsed = raw.trim() ? JSON.parse(raw) : {};
  } catch {
    parsed = null;
  }
  const body = parsed && typeof parsed === "object" && !Array.isArray(parsed)
    ? parsed as Record<string, unknown>
    : null;
  const expectedVersion = parseExpectedVersion(body);
  const invalidVersion = expectedVersion === null || expectedVersion < 1 || expectedVersion > 2_147_483_647;
  if (!body || ("expectedVersion" in body && invalidVersion)) {
    return NextResponse.json({ error: "expectedVersion이 올바르지 않습니다." }, { status: 400 });
  }

  try {
    const result = await defaultTripsRepo().undoTrip(id, expectedVersion ?? undefined);
    return NextResponse.json(result);
  } catch (error) {
    return repoErrorResponse(error, "되돌리기에 실패했습니다.");
  }
}
