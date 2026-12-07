export class UnauthorizedError extends Error {
  override name = "UnauthorizedError";
}

export function createEditorAccess(initiallyUnlocked: boolean) {
  let controller = initiallyUnlocked ? new AbortController() : null;

  return {
    get signal(): AbortSignal | null {
      return controller?.signal ?? null;
    },
    grant(): AbortSignal {
      const previous = controller;
      const next = new AbortController();
      controller = next;
      previous?.abort();
      return next.signal;
    },
    revoke(expected?: AbortSignal): boolean {
      if (!controller || (expected !== undefined && expected !== controller.signal)) return false;
      const previous = controller;
      controller = null;
      previous.abort();
      return true;
    },
  };
}
