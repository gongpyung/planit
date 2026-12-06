import { NextResponse } from "next/server";
import { parseExpectedVersion, readJsonObject, repoErrorResponse, requireEditor } from "@/lib/api";
import { defaultChatRepo } from "@/lib/db/chat";
import { defaultTripsRepo } from "@/lib/db/trips";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const denied = await requireEditor();
  if (denied) return denied;

  const { id } = await params;
  const body = await readJsonObject(request);
  const expectedVersion = parseExpectedVersion(body);
  if (!body || expectedVersion === null) {
    return NextResponse.json({ error: "expectedVersion과 ops가 필요합니다." }, { status: 400 });
  }

  try {
    const label = typeof body.label === "string" && body.label.trim() ? body.label.trim() : "일정 변경";
    const result = await defaultTripsRepo().applyTripOps(id, expectedVersion, body.ops, label);
    const warnings = [...result.warnings];
    if (typeof body.proposalMessageId === "string" && body.proposalMessageId) {
      try {
        await defaultChatRepo().updateProposalStatus(id, body.proposalMessageId, "applied");
      } catch {
        warnings.push("제안 카드 상태를 업데이트하지 못했습니다.");
      }
    }
    return NextResponse.json({
      trip: result.trip,
      applied: result.applied,
      warnings,
    });
  } catch (error) {
    return repoErrorResponse(error, "일정을 반영하지 못했습니다.");
  }
}
