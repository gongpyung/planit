"use client";

import { useRef } from "react";
import { AlertDialog } from "radix-ui";
import { Icon } from "./Icon";
import { useRestoreFocus } from "./Modal";

export type ConfirmDialogProps = {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  busy?: boolean;
  onClose: () => void;
  onConfirm: () => Promise<void> | void;
};

/** Destructive confirmation dialog backed by radix-ui AlertDialog. */
export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = "확인",
  cancelLabel = "취소",
  busy = false,
  onClose,
  onConfirm,
}: ConfirmDialogProps) {
  const cancelRef = useRef<HTMLButtonElement>(null);
  const handleCloseAutoFocus = useRestoreFocus(open);

  return (
    <AlertDialog.Root
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen && !busy) onClose();
      }}
    >
      <AlertDialog.Portal>
        <AlertDialog.Overlay className="modal-overlay" />
        <AlertDialog.Content
          className="modal-panel modal-panel--sm"
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            cancelRef.current?.focus();
          }}
          onEscapeKeyDown={(event) => {
            if (busy) event.preventDefault();
          }}
          onCloseAutoFocus={handleCloseAutoFocus}
        >
          <div className="modal-header">
            <AlertDialog.Title asChild>
              <h2>{title}</h2>
            </AlertDialog.Title>
            <AlertDialog.Cancel asChild>
              <button
                type="button"
                className="modal-close"
                disabled={busy}
                aria-label="닫기"
              >
                <Icon name="close" size={18} />
              </button>
            </AlertDialog.Cancel>
          </div>
          <div className="modal-body">
            <AlertDialog.Description className="modal-confirm-desc">
              {message}
            </AlertDialog.Description>
          </div>
          <div className="modal-footer">
            <div className="modal-footer__end">
              <AlertDialog.Cancel asChild>
                <button
                  ref={cancelRef}
                  type="button"
                  className="btn btn--ghost"
                  disabled={busy}
                >
                  {cancelLabel}
                </button>
              </AlertDialog.Cancel>
              <button
                type="button"
                className="btn btn--danger"
                disabled={busy}
                onClick={() => void onConfirm()}
              >
                {busy ? "처리 중..." : confirmLabel}
              </button>
            </div>
          </div>
        </AlertDialog.Content>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}
