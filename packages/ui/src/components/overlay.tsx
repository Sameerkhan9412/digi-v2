'use client';

import { X } from 'lucide-react';
import { type ReactNode, type MouseEvent, useEffect, useId, useRef } from 'react';
import { cn } from '../cn';
import { IconButton } from './icon-button';

interface DialogBaseProps {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: ReactNode;
  children?: ReactNode;
  footer?: ReactNode;
  className?: string;
}

/**
 * Native <dialog> with showModal(): focus trap, Esc, inert background and focus return
 * are handled by the browser. Clicking the backdrop closes it.
 */
function useDialog(open: boolean, onClose: () => void) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    const onCancel = (event: Event) => {
      event.preventDefault();
      onClose();
    };
    dialog.addEventListener('cancel', onCancel);
    return () => dialog.removeEventListener('cancel', onCancel);
  }, [onClose]);

  const onBackdropClick = (event: MouseEvent<HTMLDialogElement>) => {
    if (event.target === event.currentTarget) onClose();
  };
  return { ref, onBackdropClick };
}

function DialogHeader({
  titleId,
  descriptionId,
  title,
  description,
  onClose,
}: {
  titleId: string;
  descriptionId: string;
  title: string;
  description?: ReactNode;
  onClose: () => void;
}) {
  return (
    <div className="flex items-start justify-between gap-4 px-6 pt-6">
      <div className="flex flex-col gap-1">
        <h2 id={titleId} className="text-xl font-semibold text-navy">
          {title}
        </h2>
        {description ? (
          <p id={descriptionId} className="text-sm text-muted">
            {description}
          </p>
        ) : null}
      </div>
      <IconButton label="Close" icon={<X />} variant="ghost" size="sm" onClick={onClose} />
    </div>
  );
}

export interface ModalProps extends DialogBaseProps {
  size?: 'sm' | 'md' | 'lg';
}

const modalSizes = { sm: 'max-w-sm', md: 'max-w-lg', lg: 'max-w-2xl' } as const;

export function Modal({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  size = 'md',
  className,
}: ModalProps) {
  const { ref, onBackdropClick } = useDialog(open, onClose);
  const titleId = useId();
  const descriptionId = useId();
  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      aria-describedby={description ? descriptionId : undefined}
      onClick={onBackdropClick}
      className={cn(
        'w-[calc(100%-2rem)] rounded-card bg-surface p-0 text-navy shadow-neu-raised',
        'backdrop:bg-navy/40 backdrop:backdrop-blur-[2px]',
        modalSizes[size],
        className,
      )}
    >
      {open ? (
        <div className="flex max-h-[85dvh] flex-col">
          <DialogHeader {...{ titleId, descriptionId, title, description, onClose }} />
          <div className="overflow-y-auto px-6 py-5">{children}</div>
          {footer ? (
            <div className="flex flex-wrap justify-end gap-3 px-6 pb-6">{footer}</div>
          ) : null}
        </div>
      ) : null}
    </dialog>
  );
}

export interface DrawerProps extends DialogBaseProps {
  side?: 'left' | 'right' | 'bottom';
}

const drawerSides = {
  left: 'my-0 ml-0 mr-auto h-dvh max-h-none w-[min(85vw,22rem)] rounded-r-card',
  right: 'my-0 ml-auto mr-0 h-dvh max-h-none w-[min(85vw,22rem)] rounded-l-card',
  bottom: 'mx-0 mb-0 mt-auto w-full max-w-none max-h-[85dvh] rounded-t-card',
} as const;

export function Drawer({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  side = 'left',
  className,
}: DrawerProps) {
  const { ref, onBackdropClick } = useDialog(open, onClose);
  const titleId = useId();
  const descriptionId = useId();
  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      aria-describedby={description ? descriptionId : undefined}
      onClick={onBackdropClick}
      className={cn(
        'bg-surface p-0 text-navy shadow-neu-raised backdrop:bg-navy/40',
        drawerSides[side],
        className,
      )}
    >
      {open ? (
        <div className="flex h-full flex-col">
          <DialogHeader {...{ titleId, descriptionId, title, description, onClose }} />
          <div className="flex-1 overflow-y-auto px-6 py-5">{children}</div>
          {footer ? <div className="border-t border-shadow-dark px-6 py-4">{footer}</div> : null}
        </div>
      ) : null}
    </dialog>
  );
}
