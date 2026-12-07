import { NextResponse } from "next/server";
import { readJsonObject, repoErrorResponse, requireEditor } from "@/lib/api";
import { defaultChatRepo } from "@/lib/db/chat";
import { NotFoundError } from "@/lib/db/trips";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const denied = await requireEditor();
  if (denied) return denied;

  const { id } = await params;
  const requestedThreadId = new URL(request.url).searchParams.get("threadId")?.trim() || null;

  try {
    const repo = defaultChatRepo();
    const threads = await repo.listThreads(id);

    let activeThreadId: string | null = null;
    if (requestedThreadId) {
      const target =
        threads.find((t) => t.id === requestedThreadId) ?? (await repo.getThread(id, requestedThreadId));
      if (!target) throw new NotFoundError("대화 기록을 찾을 수 없습니다.");
      activeThreadId = target.id;
    } else {
      activeThreadId = threads[0]?.id ?? null;
    }

    const messages = activeThreadId ? await repo.listMessages(id, activeThreadId) : [];
    return NextResponse.json({ threads, activeThreadId, messages });
  } catch (error) {
    return repoErrorResponse(error, "대화 내역을 불러오지 못했습니다.");
  }
}

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const denied = await requireEditor();
  if (denied) return denied;

  const { id } = await params;
  const body = await readJsonObject(request);
  if (!body || typeof body.messageId !== "string" || !body.messageId.trim() || body.status !== "dismissed") {
    return NextResponse.json({ error: "messageId와 status가 필요합니다." }, { status: 400 });
  }

  try {
    await defaultChatRepo().updateProposalStatus(id, body.messageId, "dismissed");
    return NextResponse.json({ ok: true });
  } catch (error) {
    return repoErrorResponse(error, "제안 상태를 변경하지 못했습니다.");
  }
}
