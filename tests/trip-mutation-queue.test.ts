import { describe, expect, it } from "vitest";
import { createTripMutationCoordinator } from "@/lib/tripMutationQueue";

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe("tripMutationQueue", () => {
  it("serializes mutations for the same tripId while allowing distinct trips in parallel", async () => {
    const coord = createTripMutationCoordinator();
    const order: string[] = [];
    const d1 = deferred<void>();
    const d2 = deferred<void>();
    const dOther = deferred<void>();

    const p1 = coord.enqueueMutation("trip-a", async () => {
      order.push("a1:start");
      await d1.promise;
      order.push("a1:end");
      return 1;
    });
    const p2 = coord.enqueueMutation("trip-a", async () => {
      order.push("a2:start");
      await d2.promise;
      order.push("a2:end");
      return 2;
    });
    const pOther = coord.enqueueMutation("trip-b", async () => {
      order.push("b1:start");
      await dOther.promise;
      order.push("b1:end");
      return 3;
    });

    await Promise.resolve();
    expect(order).toEqual(["a1:start", "b1:start"]);

    dOther.resolve();
    await pOther;
    expect(order).toEqual(["a1:start", "b1:start", "b1:end"]);

    d1.resolve();
    await p1;
    await Promise.resolve();
    expect(order).toEqual(["a1:start", "b1:start", "b1:end", "a1:end", "a2:start"]);

    d2.resolve();
    expect(await p2).toBe(2);
    expect(order).toEqual(["a1:start", "b1:start", "b1:end", "a1:end", "a2:start", "a2:end"]);
  });

  it("recovers the per-trip queue after a failed mutation", async () => {
    const coord = createTripMutationCoordinator();
    await expect(
      coord.enqueueMutation("trip-a", async () => {
        throw new Error("boom");
      }),
    ).rejects.toThrow("boom");

    const ok = await coord.enqueueMutation("trip-a", async () => "recovered");
    expect(ok).toBe("recovered");
  });

  it("coalesces overlapping visited toggles into a trailing request without clobbering newer state", async () => {
    const coord = createTripMutationCoordinator();
    const sent: string[][] = [];
    const confirmed: string[][] = [];
    const rollbacks: string[][] = [];
    const gates = [deferred<string[]>(), deferred<string[]>()];

    const send = async (visited: string[]) => {
      const idx = sent.length;
      sent.push(visited);
      return gates[idx].promise;
    };

    const p1 = coord.syncVisited({
      tripId: "trip-a",
      optimisticVisited: ["s1"],
      confirmedBaseline: [],
      send,
      onConfirmed: (v) => confirmed.push(v),
      onRollback: (v) => rollbacks.push(v),
    });
    const p2 = coord.syncVisited({
      tripId: "trip-a",
      optimisticVisited: ["s1", "s2"],
      confirmedBaseline: [],
      send,
      onConfirmed: (v) => confirmed.push(v),
      onRollback: (v) => rollbacks.push(v),
    });
    const p3 = coord.syncVisited({
      tripId: "trip-a",
      optimisticVisited: ["s1", "s2", "s3"],
      confirmedBaseline: [],
      send,
      onConfirmed: (v) => confirmed.push(v),
      onRollback: (v) => rollbacks.push(v),
    });

    await Promise.resolve();
    expect(sent).toEqual([["s1"]]);

    // Resolving request 1 must NOT apply ["s1"] over local ["s1","s2","s3"]; it must flush ["s1","s2","s3"].
    gates[0].resolve(["s1"]);
    await Promise.resolve();
    await Promise.resolve();
    expect(confirmed).toEqual([]);
    expect(sent).toEqual([["s1"], ["s1", "s2", "s3"]]);

    gates[1].resolve(["s1", "s2", "s3"]);
    await Promise.all([p1, p2, p3]);
    expect(confirmed).toEqual([["s1", "s2", "s3"]]);
    expect(rollbacks).toEqual([]);
  });

  it("rolls back to the last confirmed visited baseline on server failure", async () => {
    const coord = createTripMutationCoordinator();
    const rollbacks: string[][] = [];

    await expect(
      coord.syncVisited({
        tripId: "trip-a",
        optimisticVisited: ["s1", "s2"],
        confirmedBaseline: ["s1"],
        send: async () => {
          throw new Error("save failed");
        },
        onConfirmed: () => undefined,
        onRollback: (v) => rollbacks.push(v),
      }),
    ).rejects.toThrow("save failed");

    expect(rollbacks).toEqual([["s1"]]);
  });

  it("flushes and confirms trailing visited state when an earlier in-flight request fails", async () => {
    const coord = createTripMutationCoordinator();
    const sent: string[][] = [];
    const confirmed: string[][] = [];
    const rollbacks: string[][] = [];
    const gates = [deferred<string[]>(), deferred<string[]>()];

    const send = async (visited: string[]) => {
      const idx = sent.length;
      sent.push(visited);
      return gates[idx].promise;
    };

    const p1 = coord.syncVisited({
      tripId: "trip-a",
      optimisticVisited: ["s1"],
      confirmedBaseline: [],
      send,
      onConfirmed: (v) => confirmed.push(v),
      onRollback: (v) => rollbacks.push(v),
    });
    const p2 = coord.syncVisited({
      tripId: "trip-a",
      optimisticVisited: ["s1", "s2"],
      confirmedBaseline: [],
      send,
      onConfirmed: (v) => confirmed.push(v),
      onRollback: (v) => rollbacks.push(v),
    });

    await Promise.resolve();
    expect(sent).toEqual([["s1"]]);

    gates[0].reject(new Error("transient failure"));
    await Promise.resolve();
    await Promise.resolve();
    expect(sent).toEqual([["s1"], ["s1", "s2"]]);
    expect(rollbacks).toEqual([]);
    expect(confirmed).toEqual([]);

    gates[1].resolve(["s1", "s2"]);
    await Promise.all([p1, p2]);
    expect(confirmed).toEqual([["s1", "s2"]]);
    expect(rollbacks).toEqual([]);
  });

  it("rolls back to the updated confirmed baseline when a trailing request fails after an earlier request succeeded", async () => {
    const coord = createTripMutationCoordinator();
    const sent: string[][] = [];
    const confirmed: string[][] = [];
    const rollbacks: string[][] = [];
    const gates = [deferred<string[]>(), deferred<string[]>()];

    const send = async (visited: string[]) => {
      const idx = sent.length;
      sent.push(visited);
      return gates[idx].promise;
    };

    const p1 = coord.syncVisited({
      tripId: "trip-a",
      optimisticVisited: ["s1"],
      confirmedBaseline: [],
      send,
      onConfirmed: (v) => confirmed.push(v),
      onRollback: (v) => rollbacks.push(v),
    });
    const p2 = coord.syncVisited({
      tripId: "trip-a",
      optimisticVisited: ["s1", "s2"],
      confirmedBaseline: [],
      send,
      onConfirmed: (v) => confirmed.push(v),
      onRollback: (v) => rollbacks.push(v),
    });

    await Promise.resolve();
    expect(sent).toEqual([["s1"]]);

    gates[0].resolve(["s1"]);
    await Promise.resolve();
    await Promise.resolve();
    expect(sent).toEqual([["s1"], ["s1", "s2"]]);

    gates[1].reject(new Error("trailing failure"));
    await expect(Promise.all([p1, p2])).rejects.toThrow("trailing failure");
    expect(confirmed).toEqual([]);
    expect(rollbacks).toEqual([["s1"]]);
  });

  it("rolls back to confirmedBaseline when all coalesced requests fail and leaves state clean for subsequent syncs", async () => {
    const coord = createTripMutationCoordinator();
    const sent: string[][] = [];
    const confirmed: string[][] = [];
    const rollbacks: string[][] = [];
    const gates = [deferred<string[]>(), deferred<string[]>(), deferred<string[]>()];

    const send = async (visited: string[]) => {
      const idx = sent.length;
      sent.push(visited);
      return gates[idx].promise;
    };

    const p1 = coord.syncVisited({
      tripId: "trip-a",
      optimisticVisited: ["s1"],
      confirmedBaseline: ["s0"],
      send,
      onConfirmed: (v) => confirmed.push(v),
      onRollback: (v) => rollbacks.push(v),
    });
    const p2 = coord.syncVisited({
      tripId: "trip-a",
      optimisticVisited: ["s1", "s2"],
      confirmedBaseline: ["s0"],
      send,
      onConfirmed: (v) => confirmed.push(v),
      onRollback: (v) => rollbacks.push(v),
    });

    await Promise.resolve();
    expect(sent).toEqual([["s1"]]);

    gates[0].reject(new Error("err 1"));
    await Promise.resolve();
    await Promise.resolve();
    expect(sent).toEqual([["s1"], ["s1", "s2"]]);

    gates[1].reject(new Error("err 2"));
    await expect(Promise.all([p1, p2])).rejects.toThrow("err 2");
    expect(rollbacks).toEqual([["s0"]]);
    expect(confirmed).toEqual([]);

    const p3 = coord.syncVisited({
      tripId: "trip-a",
      optimisticVisited: ["s0", "s3"],
      confirmedBaseline: ["s0"],
      send,
      onConfirmed: (v) => confirmed.push(v),
      onRollback: (v) => rollbacks.push(v),
    });
    gates[2].resolve(["s0", "s3"]);
    await p3;

    expect(sent).toEqual([["s1"], ["s1", "s2"], ["s0", "s3"]]);
    expect(confirmed).toEqual([["s0", "s3"]]);
    expect(rollbacks).toEqual([["s0"]]);
  });

  it("clears per-trip or all state on reset and ignores stale in-flight visited callbacks after reset", async () => {
    const coord = createTripMutationCoordinator();
    const d1 = deferred<void>();
    const d2 = deferred<void>();
    const order: string[] = [];

    const p1 = coord.enqueueMutation("trip-a", async () => {
      order.push("a1:start");
      await d1.promise;
      order.push("a1:end");
    });

    coord.reset("trip-a");
    const p2 = coord.enqueueMutation("trip-a", async () => {
      order.push("a2:start");
      await d2.promise;
      order.push("a2:end");
    });

    await Promise.resolve();
    expect(order).toEqual(["a1:start", "a2:start"]);
    d1.resolve();
    d2.resolve();
    await Promise.all([p1, p2]);

    const staleGate = deferred<string[]>();
    const freshGate = deferred<string[]>();
    const confirmed: string[][] = [];
    const rollbacks: string[][] = [];

    const pStale = coord.syncVisited({
      tripId: "trip-a",
      optimisticVisited: ["s1"],
      confirmedBaseline: [],
      send: () => staleGate.promise,
      onConfirmed: (v) => confirmed.push(v),
      onRollback: (v) => rollbacks.push(v),
    });

    coord.reset("trip-a");

    const pFresh = coord.syncVisited({
      tripId: "trip-a",
      optimisticVisited: ["s2"],
      confirmedBaseline: [],
      send: () => freshGate.promise,
      onConfirmed: (v) => confirmed.push(v),
      onRollback: (v) => rollbacks.push(v),
    });

    staleGate.resolve(["s1"]);
    await pStale;
    expect(confirmed).toEqual([]);

    freshGate.resolve(["s2"]);
    await pFresh;
    expect(confirmed).toEqual([["s2"]]);

    const gateB = deferred<string[]>();
    const pB = coord.syncVisited({
      tripId: "trip-b",
      optimisticVisited: ["b1"],
      confirmedBaseline: [],
      send: () => gateB.promise,
      onConfirmed: (v) => confirmed.push(v),
      onRollback: (v) => rollbacks.push(v),
    });
    coord.reset();
    gateB.reject(new Error("stale b failure"));
    await expect(pB).rejects.toThrow("stale b failure");
    expect(rollbacks).toEqual([]);
  });

  it("reports pending visited state while in flight or coalesced and returns null after settling, failing, or reset", async () => {
    const coord = createTripMutationCoordinator();
    expect(coord.getPendingVisited("trip-a")).toBeNull();

    const gates = [deferred<string[]>(), deferred<string[]>(), deferred<string[]>()];
    let sendIdx = 0;
    const send = async () => gates[sendIdx++].promise;

    // 1. In flight + coalesced second toggle + settling
    const p1 = coord.syncVisited({
      tripId: "trip-a",
      optimisticVisited: ["s1"],
      confirmedBaseline: [],
      send,
      onConfirmed: () => undefined,
      onRollback: () => undefined,
    });
    expect(coord.getPendingVisited("trip-a")).toEqual(["s1"]);
    expect(coord.getPendingVisited("trip-other")).toBeNull();

    const p2 = coord.syncVisited({
      tripId: "trip-a",
      optimisticVisited: ["s1", "s2"],
      confirmedBaseline: [],
      send,
      onConfirmed: () => undefined,
      onRollback: () => undefined,
    });
    expect(coord.getPendingVisited("trip-a")).toEqual(["s1", "s2"]);

    gates[0].resolve(["s1"]);
    await Promise.resolve();
    await Promise.resolve();
    // Trailing sync is now in flight; pending visited still reflects latest optimistic array
    expect(coord.getPendingVisited("trip-a")).toEqual(["s1", "s2"]);

    gates[1].resolve(["s1", "s2"]);
    await Promise.all([p1, p2]);
    expect(coord.getPendingVisited("trip-a")).toBeNull();

    // 2. Failing sync settles to null
    const pFail = coord.syncVisited({
      tripId: "trip-a",
      optimisticVisited: ["s1", "s2", "s3"],
      confirmedBaseline: ["s1", "s2"],
      send,
      onConfirmed: () => undefined,
      onRollback: () => undefined,
    });
    expect(coord.getPendingVisited("trip-a")).toEqual(["s1", "s2", "s3"]);
    gates[2].reject(new Error("fail"));
    await expect(pFail).rejects.toThrow("fail");
    expect(coord.getPendingVisited("trip-a")).toBeNull();

    // 3. Reset clears pending visited immediately
    const resetGate = deferred<string[]>();
    const pReset = coord.syncVisited({
      tripId: "trip-a",
      optimisticVisited: ["s4"],
      confirmedBaseline: [],
      send: () => resetGate.promise,
      onConfirmed: () => undefined,
      onRollback: () => undefined,
    });
    expect(coord.getPendingVisited("trip-a")).toEqual(["s4"]);
    coord.reset("trip-a");
    expect(coord.getPendingVisited("trip-a")).toBeNull();
    resetGate.resolve(["s4"]);
    await pReset;
    expect(coord.getPendingVisited("trip-a")).toBeNull();
  });
});
