import { NextResponse } from "next/server";
import { parseExpectedVersion, readJsonObject, repoErrorResponse, requireEditor } from "@/lib/api";
import { defaultTripsRepo } from "@/lib/db/trips";
import { isIsoDate } from "@/lib/format";
import { isThemeId } from "@/lib/themes";

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const denied = await requireEditor();
  if (denied) return denied;

  const { id } = await params;
  const body = await readJsonObject(request);
  const expectedVersion = parseExpectedVersion(body);
  if (!body || expectedVersion === null) {
    return NextResponse.json({ error: "expectedVersion이 필요합니다." }, { status: 400 });
  }

  try {
    const trip = await defaultTripsRepo().updateTripMeta(id, expectedVersion, {
      title: typeof body.title === "string" ? body.title : undefined,
      destination: typeof body.destination === "string" ? body.destination : undefined,
      startDate: isIsoDate(body.startDate) ? body.startDate : undefined,
      endDate: isIsoDate(body.endDate) ? body.endDate : undefined,
      heroImage: typeof body.heroImage === "string" ? body.heroImage : undefined,
      theme: isThemeId(body.theme) ? body.theme : undefined,
      hotelName: typeof body.hotelName === "string" ? body.hotelName : undefined,
    });
    return NextResponse.json({ trip });
  } catch (error) {
    return repoErrorResponse(error, "여행 정보를 저장하지 못했습니다.");
  }
}

export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const denied = await requireEditor();
  if (denied) return denied;

  const { id } = await params;
  try {
    await defaultTripsRepo().deleteTrip(id);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return repoErrorResponse(error, "여행을 삭제하지 못했습니다.");
  }
}
