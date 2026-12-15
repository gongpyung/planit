"use client";

import { useLayoutEffect, useRef, type ReactNode } from "react";
import { Dialog } from "radix-ui";
import { Icon } from "./Icon";

/** Captures the active element on open and restores focus when a controlled Radix modal closes. */
export function useRestoreFocus(open: boolean): (event: Event) => void {
  const previousFocusRef = useRef<HTMLElement | null>(null);

  useLayoutEffect(() => {
    if (open) {
      previousFocusRef.current =
        document.activeElement instanceof HTMLElement ? document.activeElement : null;
    }
  }, [open]);

  return (event: Event) => {
    event.preventDefault();
    const prev = previousFocusRef.current;
    previousFocusRef.current = null;
    if (prev?.isConnected) {
      prev.focus();
    }
  };
}

export type ModalProps = {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  size?: "sm" | "md" | "lg";
  className?: string;
};

/** Accessible dialog modal backed by radix-ui Dialog with coarse-pointer autofocus guard. */
export function Modal({
  open,
  title,
  onClose,
  children,
  footer,
  size = "md",
  className,
}: ModalProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const handleCloseAutoFocus = useRestoreFocus(open);
  const sizeClass = size === "sm" ? " modal-panel--sm" : size === "lg" ? " modal-panel--lg" : "";

  function handleOpenAutoFocus(event: Event) {
    event.preventDefault();
    const panel = panelRef.current;
    if (!panel) return;
    const isCoarse = Boolean(window.matchMedia?.("(pointer: coarse)").matches);
    if (isCoarse) {
      panel.focus();
      return;
    }
    const target = panel.querySelector<HTMLElement>(
      "[data-autofocus], input:not([type='hidden']), textarea, select, button:not(.modal-close)",
    );
    (target ?? panel).focus();
  }

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) onClose();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="modal-overlay" />
        <Dialog.Content
          ref={panelRef}
          className={`modal-panel${sizeClass}${className ? ` ${className}` : ""}`}
          aria-describedby={undefined}
          onOpenAutoFocus={handleOpenAutoFocus}
          onCloseAutoFocus={handleCloseAutoFocus}
        >
          <div className="modal-header">
            <Dialog.Title asChild>
              <h2>{title}</h2>
            </Dialog.Title>
            <Dialog.Close asChild>
              <button type="button" className="modal-close" aria-label="닫기">
                <Icon name="close" size={16} />
              </button>
            </Dialog.Close>
          </div>
          <div className="modal-body">{children}</div>
          {footer ? <div className="modal-footer">{footer}</div> : null}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
