import React, { useEffect } from 'react';
import { AlertTriangle, HelpCircle } from 'lucide-react';

export interface ConfirmDialogProps {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  /** 'danger' styles the confirm button and icon for a destructive action (delete, archive). */
  tone?: 'default' | 'danger';
  onConfirm: () => void;
  onCancel: () => void;
}

/**
 * Reusable replacement for native window.confirm()/alert() dialogs.
 * Backed by the pre-existing .modal-overlay/.modal-content CSS system (previously defined
 * in index.css but never actually wired to a component).
 *
 * For an imperative "ask, then continue" flow, use the useConfirm() hook (hooks/useConfirm.ts),
 * which renders this dialog and resolves a promise with the user's answer.
 */
const ConfirmDialog: React.FC<ConfirmDialogProps> = ({
  open,
  title,
  message,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  tone = 'default',
  onConfirm,
  onCancel,
}) => {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onCancel]);

  if (!open) return null;

  const Icon = tone === 'danger' ? AlertTriangle : HelpCircle;

  return (
    <div
      className="modal-overlay"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
    >
      <div className="modal-content modal-sm" role="alertdialog" aria-modal="true" aria-labelledby="confirm-dialog-title">
        <div className="modal-body text-center">
          <div className={`confirm-dialog-icon ${tone === 'danger' ? 'confirm-dialog-icon-danger' : ''}`}>
            <Icon size={22} />
          </div>
          <h3 id="confirm-dialog-title" className="font-bold text-lg mb-2">{title}</h3>
          <p className="text-sm text-muted" style={{ lineHeight: 1.6 }}>{message}</p>
        </div>
        <div className="modal-footer" style={{ justifyContent: 'center' }}>
          <button type="button" className="btn btn-outline" onClick={onCancel}>{cancelLabel}</button>
          <button type="button" className={`btn ${tone === 'danger' ? 'btn-danger' : 'btn-primary'}`} onClick={onConfirm}>
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
};

export default ConfirmDialog;
