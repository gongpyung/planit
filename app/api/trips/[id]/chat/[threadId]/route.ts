import { NextResponse } from "next/server";
import { readJsonObject, repoErrorResponse, requireEditor } from "@/lib/api";
import { normalizeManualThreadTitle } from "@/lib/chat-threads";
import { defaultChatRepo } from "@/lib/db/chat";
import { NotFoundError } from "@/lib/db/trips";

type ThreadRouteContext = { params: Promise<{ id: string; threadId: string }> };

export async function GET(_request: Request, { params }: ThreadRouteContext) {
  const denied = await requireEditor();
  if (denied) return denied;

  const { id, threadId } = await params;
  try {
    const repo = defaultChatRepo();
    const thread = await repo.getThread(id, threadId);
    if (!thread) throw new NotFoundError("대화 기록을 찾을 수 없습니다.");
    const messages = await repo.listMessages(id, threadId);
    return NextResponse.json({ thread, messages });
  } catch (error) {
    return repoErrorResponse(error, "대화 내역을 불러오지 못했습니다.");
  }
}

export async function PATCH(request: Request, { params }: ThreadRouteContext) {
  const denied = await requireEditor();
  if (denied) return denied;

  const { id, threadId } = await params;
  const body = await readJsonObject(request);
  const title = normalizeManualThreadTitle(body?.title);
  if (!title) {
    return NextResponse.json({ error: "대화 이름을 입력해 주세요." }, { status: 400 });
  }

  try {
    const thread = await defaultChatRepo().renameThread(id, threadId, title);
    return NextResponse.json({ thread });
  } catch (error) {
    return repoErrorResponse(error, "대화 이름을 변경하지 못했습니다.");
  }
}

export async function DELETE(_request: Request, { params }: ThreadRouteContext) {
  const denied = await requireEditor();
  if (denied) return denied;

  const { id, threadId } = await params;
  try {
    await defaultChatRepo().deleteThread(id, threadId);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return repoErrorResponse(error, "대화 기록을 삭제하지 못했습니다.");
  }
}
