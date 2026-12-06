"use client";

import { useCallback, useEffect, useState } from "react";

export function useDialogSubmit({
  open,
  busy = false,
  onClose,
}: {
  open: boolean;
  busy?: boolean;
  onClose: () => void;
}) {
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (open) {
      setError("");
    }
  }, [open]);

  const run = useCallback(
    async (
      action: (() => Promise<void> | void) | undefined,
      fallbackError: string,
      closeAfter = true,
    ) => {
      if (!action) return;
      setError("");
      setSubmitting(true);
      try {
        await action();
        if (closeAfter) onClose();
      } catch (err) {
        setError(err instanceof Error ? err.message : fallbackError);
      } finally {
        setSubmitting(false);
      }
    },
    [onClose],
  );

  return {
    error,
    setError,
    submitting,
    isWorking: busy || submitting,
    run,
  };
}
