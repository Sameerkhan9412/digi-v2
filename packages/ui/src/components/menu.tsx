'use client';

import {
  type ElementType,
  type KeyboardEvent,
  type ReactElement,
  type ReactNode,
  cloneElement,
  useEffect,
  useId,
  useRef,
  useState,
} from 'react';
import { cn } from '../cn';

/* ───────────── Tooltip ───────────── */

export interface TooltipProps {
  content: string;
  /** A single focusable element (button, link). It gets aria-describedby. */
  children: ReactElement<{ 'aria-describedby'?: string }>;
  side?: 'top' | 'bottom';
}

/** Shows on hover and keyboard focus, dismissable with Esc (WCAG 1.4.13). */
export function Tooltip({ content, children, side = 'top' }: TooltipProps) {
  const id = useId();
  const [visible, setVisible] = useState(false);
  return (
    <span
      className="relative inline-flex"
      onMouseEnter={() => setVisible(true)}
      onMouseLeave={() => setVisible(false)}
      onFocus={() => setVisible(true)}
      onBlur={() => setVisible(false)}
      onKeyDown={(event) => {
        if (event.key === 'Escape') setVisible(false);
      }}
    >
      {cloneElement(children, { 'aria-describedby': id })}
      <span
        id={id}
        role="tooltip"
        className={cn(
          'pointer-events-none absolute left-1/2 z-40 w-max max-w-xs -translate-x-1/2 rounded-control bg-navy px-3 py-1.5 text-xs text-white shadow-neu-raised-sm transition-opacity duration-150',
          side === 'top' ? 'bottom-full mb-2' : 'top-full mt-2',
          visible ? 'opacity-100' : 'invisible opacity-0',
        )}
      >
        {content}
      </span>
    </span>
  );
}

/* ───────────── Dropdown menu ───────────── */

export type MenuItem =
  | {
      label: string;
      icon?: ReactNode;
      href?: string;
      onSelect?: () => void;
      danger?: boolean;
    }
  | 'separator';

export interface DropdownMenuProps {
  /** Content of the trigger button (text and/or icon). */
  trigger: ReactNode;
  /** Accessible name for the trigger when its content is not descriptive. */
  triggerLabel?: string;
  triggerClassName?: string;
  items: MenuItem[];
  align?: 'start' | 'end';
  /** Link component for `href` items, e.g. Next.js `Link`. Defaults to <a>. */
  linkComponent?: ElementType;
  header?: ReactNode;
}

/**
 * Menu button pattern (WAI-ARIA APG): Enter/Space/ArrowDown open and focus the first item,
 * arrows/Home/End move, Esc closes and returns focus, Tab and outside clicks close.
 */
export function DropdownMenu({
  trigger,
  triggerLabel,
  triggerClassName,
  items,
  align = 'end',
  linkComponent: LinkComponent = 'a',
  header,
}: DropdownMenuProps) {
  const [open, setOpen] = useState(false);
  const menuId = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  const itemElements = () =>
    Array.from(menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? []);

  const focusItem = (index: number) => {
    const elements = itemElements();
    if (elements.length === 0) return;
    elements[(index + elements.length) % elements.length]?.focus();
  };

  const close = (returnFocus = true) => {
    setOpen(false);
    if (returnFocus) triggerRef.current?.focus();
  };

  useEffect(() => {
    if (!open) return;
    menuRef.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [open]);

  const onMenuKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const elements = itemElements();
    const index = elements.indexOf(document.activeElement as HTMLElement);
    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault();
        focusItem(index + 1);
        break;
      case 'ArrowUp':
        event.preventDefault();
        focusItem(index - 1);
        break;
      case 'Home':
        event.preventDefault();
        focusItem(0);
        break;
      case 'End':
        event.preventDefault();
        focusItem(elements.length - 1);
        break;
      case 'Escape':
        event.preventDefault();
        close();
        break;
      case 'Tab':
        close(false);
        break;
      default:
    }
  };

  const itemClass = (danger?: boolean) =>
    cn(
      'flex w-full items-center gap-3 rounded-control px-3 py-2.5 text-left text-[15px] outline-none',
      'hover:bg-shadow-dark/40 focus-visible:bg-shadow-dark/40',
      danger ? 'text-danger-strong' : 'text-navy',
    );

  return (
    <div ref={rootRef} className="relative inline-flex">
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-label={triggerLabel}
        onClick={() => setOpen((value) => !value)}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown') {
            event.preventDefault();
            setOpen(true);
          }
        }}
        className={triggerClassName}
      >
        {trigger}
      </button>
      {open ? (
        <div
          ref={menuRef}
          id={menuId}
          role="menu"
          onKeyDown={onMenuKeyDown}
          className={cn(
            'absolute top-full z-50 mt-2 min-w-56 rounded-card bg-surface p-2 shadow-neu-raised',
            align === 'end' ? 'right-0' : 'left-0',
          )}
        >
          {header ? (
            <div className="border-b border-shadow-dark px-3 pb-2 pt-1">{header}</div>
          ) : null}
          {items.map((item, index) =>
            item === 'separator' ? (
              <div key={`sep-${index}`} role="separator" className="my-1 h-px bg-shadow-dark" />
            ) : item.href ? (
              <LinkComponent
                key={item.label}
                href={item.href}
                role="menuitem"
                tabIndex={-1}
                className={itemClass(item.danger)}
                onClick={() => close(false)}
              >
                {item.icon ? (
                  <span aria-hidden="true" className="text-teal [&>svg]:size-4.5">
                    {item.icon}
                  </span>
                ) : null}
                {item.label}
              </LinkComponent>
            ) : (
              <button
                key={item.label}
                type="button"
                role="menuitem"
                tabIndex={-1}
                className={itemClass(item.danger)}
                onClick={() => {
                  close();
                  item.onSelect?.();
                }}
              >
                {item.icon ? (
                  <span aria-hidden="true" className="[&>svg]:size-4.5">
                    {item.icon}
                  </span>
                ) : null}
                {item.label}
              </button>
            ),
          )}
        </div>
      ) : null}
    </div>
  );
}
