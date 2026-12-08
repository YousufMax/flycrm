'use client';

import React, {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ButtonHTMLAttributes,
  type CSSProperties,
  type ReactNode,
  type RefObject,
} from 'react';
import { cn } from '@/lib/utils';

export type AppBlockTheme = 'auto' | 'light' | 'dark';

export const blockRoot =
  'relative flex w-full overflow-hidden bg-[var(--bjork-bg)] text-[color:var(--bjork-text)] font-sans antialiased';

export const focusRing =
  'outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--bjork-accent)] focus-visible:ring-offset-1 focus-visible:ring-offset-[color:var(--bjork-ring-offset)]';

export function useAppBlockTheme(theme: AppBlockTheme = 'light'): {
  style: CSSProperties;
} {
  const style = useMemo<CSSProperties>(
    () =>
      ({
        colorScheme: theme === 'dark' ? 'dark' : 'light',
      }) as CSSProperties,
    [theme],
  );
  return { style };
}

export function useBlockReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReduced(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setReduced(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);
  return reduced;
}

export function useElementWidth(ref: RefObject<HTMLElement | null>): number {
  const [width, setWidth] = useState(1280);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    setWidth(el.getBoundingClientRect().width);
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        setWidth(entry.contentRect.width);
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  return width;
}

export function useAnnouncer() {
  const [message, setMessage] = useState('');
  const announce = useCallback((msg: string) => {
    setMessage('');
    requestAnimationFrame(() => setMessage(msg));
  }, []);
  const region = (
    <span className="sr-only" aria-live="polite" aria-atomic="true">
      {message}
    </span>
  );
  return { announce, region };
}

export function BlockButton({
  variant = 'primary',
  size = 'md',
  className,
  children,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'ghost';
  size?: 'sm' | 'md';
}) {
  return (
    <button
      type="button"
      className={cn(
        'btn-zoom inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-[10px] font-medium transition-colors disabled:pointer-events-none disabled:opacity-50',
        size === 'sm' ? 'h-8 px-3 text-[12.5px]' : 'h-9 px-4 text-[13px]',
        variant === 'primary' &&
          'bg-[var(--bjork-accent)] text-white shadow-sm hover:bg-[var(--bjork-accent-hover)]',
        variant === 'secondary' &&
          'border border-[color:var(--bjork-border)] bg-[var(--bjork-surface)] text-[color:var(--bjork-text)] shadow-[var(--bjork-shadow-soft)] hover:bg-[var(--bjork-surface-hover)]',
        variant === 'ghost' &&
          'text-[color:var(--bjork-text-muted)] hover:bg-[var(--bjork-surface-hover)] hover:text-[color:var(--bjork-text)]',
        focusRing,
        className,
      )}
      {...props}
    >
      {children}
    </button>
  );
}

export function IconButton({
  label,
  size = 'md',
  pressed,
  className,
  children,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  label: string;
  size?: 'sm' | 'md';
  pressed?: boolean;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={pressed}
      title={label}
      className={cn(
        'inline-flex shrink-0 cursor-pointer items-center justify-center rounded-[9px] text-[color:var(--bjork-text-muted)] transition-colors hover:bg-[var(--bjork-surface-hover)] hover:text-[color:var(--bjork-text)] disabled:pointer-events-none disabled:opacity-40 [&_svg]:size-4',
        size === 'sm' ? 'size-7' : 'size-8',
        focusRing,
        className,
      )}
      {...props}
    >
      {children}
    </button>
  );
}

export function InitialsAvatar({
  name,
  size = 28,
}: {
  name: string;
  size?: number;
}) {
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('');

  return (
    <span
      aria-hidden="true"
      style={{ width: size, height: size }}
      className="inline-flex shrink-0 items-center justify-center rounded-full bg-[var(--bjork-accent-soft)] text-[11px] font-bold text-[color:var(--blk-accent-ink)] ring-1 ring-[color:var(--bjork-accent-muted)]"
    >
      {initials || 'FF'}
    </span>
  );
}

export function Kbd({
  className,
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  return (
    <kbd
      className={cn(
        'inline-flex h-5 min-w-5 items-center justify-center rounded-[5px] border border-[color:var(--bjork-border)] bg-[var(--bjork-panel)] px-1 font-mono text-[10.5px] font-medium text-[color:var(--bjork-text-soft)]',
        className,
      )}
    >
      {children}
    </kbd>
  );
}

export function BlockDrawer({
  open,
  onClose,
  label,
  children,
}: {
  open: boolean;
  onClose: () => void;
  label: string;
  children: ReactNode;
}) {
  if (!open) return null;
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={label}
      className="fixed inset-0 z-50 flex"
    >
      <div
        className="fixed inset-0 bg-black/30 backdrop-blur-xs"
        onClick={onClose}
      />
      <div className="relative z-10 flex h-full w-[264px] flex-col border-r border-[color:var(--bjork-border)] bg-[var(--bjork-panel)] shadow-2xl">
        {children}
      </div>
    </div>
  );
}
