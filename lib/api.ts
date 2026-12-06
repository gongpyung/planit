import { NextResponse } from "next/server";
import { isEditorRequest } from "./auth";
import { ConflictError, NotFoundError, ReadOnlyTripError, ValidationError } from "./db/trips";

/** Returns a 401 NextResponse when the request lacks a valid editor session, or null if authorized. */
export async function requireEditor(): Promise<NextResponse | null> {
  if (await isEditorRequest()) return null;
  return NextResponse.json({ error: "편집 모드를 먼저 잠금 해제해 주세요." }, { status: 401 });
}

/** Parses a JSON request body and guarantees a plain non-array object, or returns null. */
export async function readJsonObject(request: Request): Promise<Record<string, unknown> | null> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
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
  return NextResponse.json({ error: fallbackMessage }, { status: 500 });
}
