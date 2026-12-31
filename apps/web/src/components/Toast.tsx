"use client";

import { IconUndo, IconX } from "./Icons";

export interface ToastItem {
  id: number;
  text: string;
  kind?: "info" | "ok" | "error";
  actionLabel?: string;
  onAction?: () => void;
}

export function ToastStack({
  toasts,
  onDismiss,
}: {
  toasts: ToastItem[];
  onDismiss: (id: number) => void;
}) {
  if (toasts.length === 0) return null;
  return (
    <div className="toast-stack" role="status" aria-live="polite">
      {toasts.map((toast) => (
        <div key={toast.id} className={`toast toast-${toast.kind ?? "info"}`}>
          <span className="toast-dot" aria-hidden="true" />
          <span className="toast-text">{toast.text}</span>
          {toast.actionLabel && toast.onAction && (
            <button
              type="button"
              className="toast-action"
              onClick={() => {
                toast.onAction?.();
                onDismiss(toast.id);
              }}
            >
              <IconUndo size={13} />
              <span>{toast.actionLabel}</span>
            </button>
          )}
          <button
            type="button"
            className="toast-close"
            aria-label="Закрыть уведомление"
            onClick={() => onDismiss(toast.id)}
          >
            <IconX size={13} />
          </button>
        </div>
      ))}
    </div>
  );
}
