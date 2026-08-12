import { useNavigate } from 'react-router-dom';
import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';
import { IconButton } from './primitives';

/** Standard content column — comfortable on a phone, capped on desktop. */
export function Page({
  children,
  className,
  wide,
}: {
  children: ReactNode;
  className?: string;
  wide?: boolean;
}) {
  return (
    <div className={cn('mx-auto w-full px-4 pb-8 pt-4 sm:px-6', wide ? 'max-w-6xl' : 'max-w-3xl', className)}>
      {children}
    </div>
  );
}

export function PageHeader({
  title,
  subtitle,
  back,
  actions,
  className,
  eyebrow,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  /** `true` uses browser history; a string navigates to that path. */
  back?: boolean | string;
  actions?: ReactNode;
  className?: string;
  eyebrow?: ReactNode;
}) {
  const navigate = useNavigate();
  return (
    <header className={cn('mb-5 flex items-start gap-3', className)}>
      {back ? (
        <IconButton
          icon="chevronLeft"
          label="Back"
          size="sm"
          className="-ml-2 mt-0.5"
          onClick={() => (typeof back === 'string' ? navigate(back) : navigate(-1))}
        />
      ) : null}
      <div className="min-w-0 flex-1">
        {eyebrow ? (
          <div className="mb-1 text-[0.7rem] font-semibold uppercase tracking-[0.09em] text-ink-3">
            {eyebrow}
          </div>
        ) : null}
        <h1 className="text-[1.4rem] font-semibold leading-tight tracking-[-0.02em] sm:text-[1.6rem]">
          {title}
        </h1>
        {subtitle ? <p className="mt-1.5 text-[0.9rem] leading-snug text-ink-2">{subtitle}</p> : null}
      </div>
      {actions ? <div className="flex shrink-0 items-center gap-1.5">{actions}</div> : null}
    </header>
  );
}

/** A responsive grid that stays single-column on phones. */
export function Grid({
  children,
  cols = 2,
  className,
}: {
  children: ReactNode;
  cols?: 2 | 3 | 4;
  className?: string;
}) {
  const map = {
    2: 'sm:grid-cols-2',
    3: 'sm:grid-cols-2 lg:grid-cols-3',
    4: 'grid-cols-2 lg:grid-cols-4',
  };
  return <div className={cn('grid gap-3', map[cols], className)}>{children}</div>;
}

/** A tappable list row — the main navigation idiom on mobile. */
export function Row({
  onClick,
  to,
  children,
  className,
  trailing,
}: {
  onClick?: () => void;
  to?: string;
  children: ReactNode;
  className?: string;
  trailing?: ReactNode;
}) {
  const navigate = useNavigate();
  const handle = () => {
    if (to) navigate(to);
    else onClick?.();
  };
  return (
    <button
      type="button"
      onClick={handle}
      className={cn(
        'flex w-full items-center gap-3 rounded-md px-3 py-3 text-left transition-colors',
        'min-h-[3.25rem] hover:bg-surface-2 active:bg-surface-3',
        className,
      )}
    >
      <span className="min-w-0 flex-1">{children}</span>
      {trailing}
    </button>
  );
}
