import { createElement, useCallback, useState, type ReactNode } from 'react';
import ConfirmDialog, { type ConfirmDialogProps } from '../components/ui/ConfirmDialog';

export type ConfirmOptions = Pick<ConfirmDialogProps, 'title' | 'message' | 'confirmLabel' | 'cancelLabel' | 'tone'>;

/**
 * Promise-based replacement for window.confirm(): `if (!(await confirm({...}))) return;`.
 * Renders the app's own ConfirmDialog, so destructive actions get the same styled, accessible
 * dialog everywhere instead of the browser's unstyled "localhost says…" prompt. Render the returned
 * element once anywhere in the component.
 */
export const useConfirm = (): [(options: ConfirmOptions) => Promise<boolean>, ReactNode] => {
  const [pending, setPending] = useState<{ options: ConfirmOptions; resolve: (confirmed: boolean) => void } | null>(null);

  const confirm = useCallback((options: ConfirmOptions) => new Promise<boolean>((resolve) => {
    // A newer request replaces one still on screen; the older caller gets a "no".
    pending?.resolve(false);
    setPending({ options, resolve });
  }), [pending]);

  const settle = (confirmed: boolean) => {
    pending?.resolve(confirmed);
    setPending(null);
  };

  const dialog = createElement(ConfirmDialog, {
    open: pending !== null,
    title: pending?.options.title ?? '',
    message: pending?.options.message ?? '',
    confirmLabel: pending?.options.confirmLabel,
    cancelLabel: pending?.options.cancelLabel,
    tone: pending?.options.tone,
    onConfirm: () => settle(true),
    onCancel: () => settle(false),
  });

  return [confirm, dialog];
};
