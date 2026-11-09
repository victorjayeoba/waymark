import { ShieldAlert } from "lucide-react";
import type { PendingConfirm } from "@/hooks/useChat";

type ConfirmDialogProps = {
  pending: PendingConfirm;
};

export function ConfirmDialog({ pending }: ConfirmDialogProps) {
  return (
    <div className="confirm" role="alertdialog" aria-labelledby="confirm-title">
      <p id="confirm-title" className="confirm-title">
        <ShieldAlert className="confirm-icon" size={16} strokeWidth={1.5} />
        <span>Allow {pending.request.description}?</span>
      </p>
      <p className="confirm-reason">{pending.request.reason}</p>
      <div className="confirm-actions">
        <button type="button" className="secondary-button" onClick={() => pending.answer(false)}>
          Not now
        </button>
        <button type="button" className="primary-button" onClick={() => pending.answer(true)}>
          Allow
        </button>
      </div>
    </div>
  );
}
