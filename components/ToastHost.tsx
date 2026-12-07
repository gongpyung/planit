"use client";

import { Toast } from "radix-ui";

export type ToastHostProps = {
  toast: { id: number; message: string } | null;
  showUndo: boolean;
  undoDisabled: boolean;
  onUndo: () => void;
  onDismiss: () => void;
};

/** Accessible toast host backed by radix-ui Toast with hover/focus pause and swipe dismissal. */
export function ToastHost({
  toast,
  showUndo,
  undoDisabled,
  onUndo,
  onDismiss,
}: ToastHostProps) {
  return (
    <Toast.Provider duration={4500} swipeDirection="down" label="알림">
      {toast ? (
        <Toast.Root
          key={toast.id}
          open
          onOpenChange={(open) => {
            if (!open) onDismiss();
          }}
          className="toast"
          duration={4500}
        >
          <Toast.Description className="toast__message">
            {toast.message}
          </Toast.Description>
          {showUndo ? (
            <Toast.Action asChild altText="방금 변경 사항 되돌리기">
              <button
                type="button"
                className="toast__action"
                disabled={undoDisabled}
                onClick={() => {
                  onDismiss();
                  onUndo();
                }}
              >
                되돌리기
              </button>
            </Toast.Action>
          ) : null}
        </Toast.Root>
      ) : null}
      <Toast.Viewport className="toast-viewport" label="알림" />
    </Toast.Provider>
  );
}
