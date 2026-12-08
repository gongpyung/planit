import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { UnauthorizedError } from "@/lib/chat-transport";
import type { Trip } from "@/lib/types";
import { useTrips } from "@/lib/useTrips";

const trip: Trip = {
  id: "trip",
  title: "삿포로",
  destination: "삿포로",
  eyebrow: "",
  heroImage: "",
  theme: "airbnb",
  visited: [],
  version: 1,
  createdAt: "2026-11-01T00:00:00.000Z",
  updatedAt: "2026-11-01T00:00:00.000Z",
  hotel: { name: "Hotel", displayName: "호텔", query: "Hotel" },
  days: [],
};

const proposal = { ops: [], summary: "제안" };

function applyProposal(api: ReturnType<typeof useTrips>) {
  return api.applyProposal(trip.id, "assistant", proposal);
}
const applied = { trip: { ...trip, version: 2 }, applied: 1, warnings: [] };

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => { resolve = done; });
  return { promise, resolve };
}

function setup(
  apply: (body: Record<string, unknown>) => Promise<Response> | Response,
  isEditor = true,
  auth: Partial<Record<"lock" | "unlock", () => Promise<Response> | Response>> = {},
  undo?: () => Promise<Response>,
) {
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    if (url === "/api/trips/trip/undo" && undo) return undo();
    if (url === "/api/trips/trip/apply") return apply(JSON.parse(String(init?.body)));
    if (url === "/api/auth/lock") return auth.lock?.() ?? Response.json({ isEditor: false });
    if (url === "/api/auth/unlock") return auth.unlock?.() ?? Response.json({ isEditor: true });
    if (url === "/api/trips") return Response.json({ trips: [trip] });
    throw new Error(`Unexpected request: ${url}`);
  });

  let api!: ReturnType<typeof useTrips>;
  function Fixture() {
    api = useTrips({ trips: [trip], isEditor, authConfigured: true });
    return null;
  }
  renderToStaticMarkup(createElement(Fixture));
  return api;
}

afterEach(() => vi.unstubAllGlobals());

describe("editor access in useTrips", () => {
  it("rejects a manual edit that starts in the same tick as proposal apply", async () => {
    const pending = deferred<Response>();
    const apply = vi.fn(() => pending.promise);
    const api = setup(apply);
    const applying = applyProposal(api);
    try {
      await expect(api.applyOps(trip.id, [])).rejects.toThrow("일정 변경을 처리 중입니다.");
    } finally {
      pending.resolve(Response.json(applied));
      await applying;
    }
    expect(apply).toHaveBeenCalledTimes(1);
  });

  it("revokes access when lock is confirmed and blocks proposals still queued under that access", async () => {
    const pending = deferred<Response>();
    const pendingLock = deferred<Response>();
    const requests: Record<string, unknown>[] = [];
    const api = setup((body) => {
      requests.push(body);
      return requests.length === 1 ? pending.promise : Response.json(applied);
    }, true, { lock: () => pendingLock.promise });
    const oldAccess = api.editorAccess;
    const first = api.applyOps(trip.id, []);
    const queued = applyProposal(api);
    const result = queued.catch((error: unknown) => error);
    const lock = api.lock();

    expect(oldAccess?.aborted).toBe(false);
    pendingLock.resolve(Response.json({ isEditor: false }));
    await lock;
    expect(oldAccess?.aborted).toBe(true);
    await api.unlock("passcode");
    pending.resolve(Response.json(applied));
    await first;

    expect(await result).toMatchObject({ name: "AbortError" });
    expect(requests).toHaveLength(1);
  });

  it("defers unlock until pending lock completes even if a separate 401 already revoked access", async () => {
    const pendingLock = deferred<Response>();
    const requests: string[] = [];
    const api = setup(({ proposalMessageId }) => proposalMessageId
      ? Response.json(applied)
      : Response.json({ error: "편집 권한이 필요합니다." }, { status: 401 }), true, {
      lock: () => {
        requests.push("lock");
        return pendingLock.promise;
      },
      unlock: () => {
        requests.push("unlock");
        return Response.json({ isEditor: true });
      },
    });
    const lock = api.lock();
    await expect(api.applyOps(trip.id, [])).rejects.toThrow("편집 권한이 필요합니다.");
    expect(api.editorAccess?.aborted).toBe(true);
    const unlock = api.unlock("passcode");
    await Promise.resolve();

    expect(requests).toEqual(["lock"]);
    pendingLock.resolve(Response.json({ isEditor: false }));
    await lock;
    await expect(unlock).resolves.toEqual({ ok: true });
    expect(requests).toEqual(["lock", "unlock"]);
    await expect(applyProposal(api)).resolves.toMatchObject({ applied: 1 });
  });

  it("keeps a prior editor grant after an HTTP lock failure", async () => {
    const api = setup(() => Response.json(applied), true, {
      lock: () => Response.json({ error: "잠금을 완료하지 못했습니다." }, { status: 503 }),
    });

    await expect(api.lock()).rejects.toThrow("잠금을 완료하지 못했습니다.");
    expect(api.editorAccess?.aborted).toBe(false);
    await expect(applyProposal(api)).resolves.toMatchObject({ applied: 1 });
  });

  it("reports a network lock failure and releases a waiting unlock", async () => {
    const pendingLock = Promise.withResolvers<Response>();
    const requests: string[] = [];
    const api = setup(() => Response.json(applied), true, {
      lock: () => pendingLock.promise,
      unlock: () => {
        requests.push("unlock");
        return Response.json({ isEditor: true });
      },
    });
    const lock = api.lock().catch((error: unknown) => error);
    const unlock = api.unlock("passcode");
    await Promise.resolve();

    expect(requests).toEqual([]);
    pendingLock.reject(new TypeError("Failed to fetch"));
    expect(await lock).toMatchObject({ message: "읽기 전용 모드로 잠그지 못했습니다." });
    await expect(unlock).resolves.toEqual({ ok: true });
    expect(requests).toEqual(["unlock"]);
  });

  it("starts just one lock request for repeated same-tick calls", async () => {
    const pendingLock = deferred<Response>();
    const requestLock = vi.fn(() => pendingLock.promise);
    const api = setup(() => Response.json(applied), true, { lock: requestLock });
    const first = api.lock();
    const second = api.lock();

    expect(requestLock).toHaveBeenCalledTimes(1);
    pendingLock.resolve(Response.json({ isEditor: false }));
    await expect(first).resolves.toBe(true);
    await expect(second).resolves.toBe(false);
  });

  it("discards a delayed 401 after lock and unlock", async () => {
    const pending = deferred<Response>();
    const requested = deferred<void>();
    const api = setup((body) => {
      if (body.proposalMessageId === "assistant") {
        requested.resolve();
        return pending.promise;
      }
      return Response.json(applied);
    });
    const oldAccess = api.editorAccess!;
    const result = applyProposal(api).catch((error: unknown) => error);
    await requested.promise;
    await api.lock();
    await api.unlock("passcode");

    pending.resolve(Response.json({ error: "편집 권한이 필요합니다." }, { status: 401 }));

    expect(await result).toMatchObject({ name: "AbortError" });
    expect(api.markUnauthorized(oldAccess)).toBe(false);
    expect(await api.applyProposal(trip.id, "new", proposal))
      .toMatchObject({ applied: 1 });
  });

  it.each([true, false])(
    "preserves newly unlocked access when an ordinary request gets a late 401 (initial editor: %s)",
    async (isEditor) => {
      const pending = deferred<Response>();
      const requested = deferred<void>();
      const api = setup((body) => {
        if (!body.proposalMessageId) {
          requested.resolve();
          return pending.promise;
        }
        return Response.json(applied);
      }, isEditor);
      const previous = api.applyOps(trip.id, []).catch((error: unknown) => error);
      await requested.promise;
      await api.lock();
      await api.unlock("passcode");

      pending.resolve(Response.json({ error: "편집 권한이 필요합니다." }, { status: 401 }));

      expect(await previous).toMatchObject({ name: "Error", message: "편집 권한이 필요합니다." });
      await expect(applyProposal(api)).resolves.toMatchObject({ applied: 1 });
    },
  );

  it("revokes current editor access when its ordinary request returns 401", async () => {
    const api = setup(() => Response.json({ error: "편집 권한이 필요합니다." }, { status: 401 }));

    await expect(api.applyOps(trip.id, [])).rejects.toMatchObject({
      name: "Error",
      message: "편집 권한이 필요합니다.",
    });
    expect(api.editorAccess?.aborted).toBe(true);
  });

  it("tracks the editor access of an ordinary mutation before it enters the queue", async () => {
    const pending = deferred<Response>();
    const api = setup((body) => {
      if (body.label === "blocker") return pending.promise;
      if (body.label === "queued") {
        return Response.json({ error: "편집 권한이 필요합니다." }, { status: 401 });
      }
      return Response.json(applied);
    });
    const blocker = api.applyOps(trip.id, [], { label: "blocker" });
    const queued = api.applyOps(trip.id, [], { label: "queued" }).catch((error: unknown) => error);
    await api.lock();
    await api.unlock("passcode");
    pending.resolve(Response.json(applied));
    await blocker;

    expect(await queued).toMatchObject({ name: "Error", message: "편집 권한이 필요합니다." });
    await expect(applyProposal(api)).resolves.toMatchObject({ applied: 1 });
  });

  it("delivers a current proposal 401 through the shared auth error path once", async () => {
    const api = setup(() => Response.json({ error: "편집 권한이 필요합니다." }, { status: 401 }));
    const currentAccess = api.editorAccess!;
    const error = await applyProposal(api).catch((reason: unknown) => reason);

    expect(error).toBeInstanceOf(UnauthorizedError);
    expect(error).toMatchObject({ message: "편집 권한이 필요합니다." });
    expect(currentAccess.aborted).toBe(false);
    expect(api.markUnauthorized(currentAccess)).toBe(true);
    expect(currentAccess.aborted).toBe(true);
    expect(api.markUnauthorized(currentAccess)).toBe(false);
  });

  it("discards an old proposal Undo response after lock and re-unlock", async () => {
    const started = deferred<void>();
    const pending = deferred<Response>();
    const api = setup(() => Response.json(applied), true, {}, () => {
      started.resolve();
      return pending.promise;
    });
    const undo = api.undo(trip.id, 1).catch((error: unknown) => error);
    await started.promise;
    await api.lock();
    await api.unlock("passcode");
    pending.resolve(Response.json({ trip: applied.trip, label: "제안" }));

    expect(await undo).toMatchObject({ name: "AbortError" });
  });

  it("discards a successful proposal whose body finishes after the editor access changes", async () => {
    const bodyStarted = deferred<void>();
    let body!: ReadableStreamDefaultController<Uint8Array>;
    const api = setup((data) => {
      if (data.proposalMessageId !== "assistant") {
        expect(data.expectedVersion).toBe(1);
        return Response.json(applied);
      }
      const response = new Response(new ReadableStream<Uint8Array>({
        start(controller) { body = controller; },
      }));
      const readBody = response.json.bind(response);
      response.json = () => {
        bodyStarted.resolve();
        return readBody();
      };
      return response;
    });
    const result = applyProposal(api).catch((error: unknown) => error);
    await bodyStarted.promise;
    await api.lock();
    await api.unlock("passcode");
    body.enqueue(new TextEncoder().encode(JSON.stringify(applied)));
    body.close();

    expect(await result).toMatchObject({ name: "AbortError" });
    expect(await api.applyProposal(trip.id, "new", proposal))
      .toMatchObject({ applied: 1 });
  });
});
