import { NextResponse } from "next/server";
import { isEditorRequest } from "./auth";
import { ConflictError, NotFoundError, ReadOnlyTripError, ValidationError } from "./db/trips";

/** Returns a 401 NextResponse when the request lacks a valid editor session, or null if authorized. */
export async function requireEditor(): Promise<NextResponse | null> {
  if (await isEditorRequest()) return null;
  return NextResponse.json({ error: "편집 모드를 먼저 잠금 해제해 주세요." }, { status: 401 });
}

export class PayloadTooLargeError extends Error {
  constructor(message = "요청 크기가 제한을 초과했습니다.") {
    super(message);
  }
}

async function readBodyWithLimit(request: Request, maxBytes: number): Promise<string> {
  const reader = request.body?.getReader();
  if (!reader) return "";

  const decoder = new TextDecoder();
  let text = "";
  let bytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) return text + decoder.decode();
      bytes += value.byteLength;
      if (bytes > maxBytes) {
        void reader.cancel().catch(() => {});
        throw new PayloadTooLargeError(
          `요청 크기가 ${Math.round(maxBytes / 1024)}KB 제한을 초과했습니다.`,
        );
      }
      text += decoder.decode(value, { stream: true });
    }
  } finally {
    reader.releaseLock();
  }
}

/** Parses a JSON request body and guarantees a plain non-array object, or returns null. */
export async function readJsonObject(
  request: Request,
  options?: { maxBytes?: number },
): Promise<Record<string, unknown> | null> {
  let body: unknown;
  try {
    const maxBytes = options?.maxBytes;
    body =
      maxBytes === undefined
        ? await request.json()
        : JSON.parse(await readBodyWithLimit(request, maxBytes));
  } catch (error) {
    if (error instanceof PayloadTooLargeError) throw error;
    return null;
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return null;
  }
  return body as Record<string, unknown>;
}

/** Parses a strict integer expectedVersion from a JSON body, or returns null. */
export function parseExpectedVersion(body: Record<string, unknown> | null): number | null {
  if (!body || typeof body.expectedVersion !== "number" || !Number.isInteger(body.expectedVersion)) {
    return null;
  }
  return body.expectedVersion;
}

/** Maps repository domain errors to HTTP status responses. */
export function repoErrorResponse(error: unknown, fallbackMessage: string): NextResponse {
  if (error instanceof ValidationError) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }
  if (error instanceof ReadOnlyTripError) {
    return NextResponse.json({ error: error.message }, { status: 403 });
  }
  if (error instanceof ConflictError) {
    return NextResponse.json({ error: error.message }, { status: 409 });
  }
  if (error instanceof NotFoundError) {
    return NextResponse.json({ error: error.message }, { status: 404 });
  }
  if (error instanceof PayloadTooLargeError) {
    return NextResponse.json({ error: error.message }, { status: 413 });
  }
  return NextResponse.json({ error: fallbackMessage }, { status: 500 });
}
