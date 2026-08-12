import {
  createContext,
  forwardRef,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react';
import { cn } from '@/lib/cn';
import { clamp01, type Tone } from '@/lib/format';
import { Icon, type IconName } from './Icon';

/* ========================================================================== *
 * Tone mapping — one place decides what "warn" looks like
 * ========================================================================== */

export const TONE_TEXT: Record<Tone, string> = {
  ok: 'text-ok',
  warn: 'text-warn',
  danger: 'text-danger',
  info: 'text-info',
  accent: 'text-accent',
  neutral: 'text-ink-2',
};

export const TONE_BG: Record<Tone, string> = {
  ok: 'bg-ok/12 text-ok',
  warn: 'bg-warn/14 text-warn',
  danger: 'bg-danger/12 text-danger',
  info: 'bg-info/12 text-info',
  accent: 'bg-accent/12 text-accent',
  neutral: 'bg-surface-3 text-ink-2',
};

export const TONE_FILL: Record<Tone, string> = {
  ok: 'bg-ok',
  warn: 'bg-warn',
  danger: 'bg-danger',
  info: 'bg-info',
  accent: 'bg-accent',
  neutral: 'bg-ink-3',
};

/* ========================================================================== *
 * Button
 * ========================================================================== */

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'quiet';
type ButtonSize = 'sm' | 'md' | 'lg';

const BUTTON_VARIANTS: Record<ButtonVariant, string> = {
  primary:
    'bg-accent text-accent-ink hover:brightness-[1.07] active:brightness-95 shadow-card disabled:bg-ink-3',
  secondary:
    'bg-surface text-ink border border-line hover:bg-surface-2 active:bg-surface-3 shadow-card',
  ghost: 'bg-transparent text-ink-2 hover:bg-surface-2 hover:text-ink',
  danger: 'bg-danger text-white hover:brightness-110 active:brightness-95',
  quiet: 'bg-surface-2 text-ink hover:bg-surface-3',
};

const BUTTON_SIZES: Record<ButtonSize, string> = {
  // 44px minimum height on every touch target.
  sm: 'h-9 px-3 text-[0.82rem] gap-1.5 rounded-sm',
  md: 'h-11 px-4 text-[0.9rem] gap-2 rounded-md',
  lg: 'h-13 px-5 text-[0.98rem] gap-2.5 rounded-lg min-h-[3.25rem]',
};

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  icon?: IconName | string;
  iconRight?: IconName | string;
  block?: boolean;
  loading?: boolean;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'secondary', size = 'md', icon, iconRight, block, loading, className, children, disabled, ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      type="button"
      disabled={disabled || loading}
      className={cn(
        'inline-flex select-none items-center justify-center font-medium tracking-[-0.01em]',
        'transition-[background-color,transform,filter] duration-150 ease-smooth active:scale-[0.985]',
        'disabled:cursor-not-allowed disabled:opacity-55 disabled:active:scale-100',
        BUTTON_VARIANTS[variant],
        BUTTON_SIZES[size],
        block && 'w-full',
        className,
      )}
      {...rest}
    >
      {loading ? <Spinner /> : icon ? <Icon name={icon} size={size === 'sm' ? 16 : 18} /> : null}
      {children}
      {iconRight ? <Icon name={iconRight} size={size === 'sm' ? 16 : 18} /> : null}
    </button>
  );
});

export function Spinner({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        'inline-block h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent',
        className,
      )}
      aria-hidden="true"
    />
  );
}

export function IconButton({
  icon,
  label,
  className,
  size = 'md',
  ...rest
}: Omit<ButtonProps, 'children' | 'icon'> & { icon: IconName | string; label: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={cn(
        'inline-flex items-center justify-center rounded-md text-ink-2 transition-colors',
        'hover:bg-surface-2 hover:text-ink active:bg-surface-3 disabled:opacity-50',
        size === 'sm' ? 'h-9 w-9' : 'h-11 w-11',
        className,
      )}
      {...rest}
    >
      <Icon name={icon} size={size === 'sm' ? 17 : 20} />
    </button>
  );
}

/* ========================================================================== *
 * Card & layout
 * ========================================================================== */

export function Card({
  className,
  children,
  padded = true,
  interactive,
  ...rest
}: React.HTMLAttributes<HTMLDivElement> & { padded?: boolean; interactive?: boolean }) {
  return (
    <div
      className={cn(
        'rounded-lg border border-line bg-surface shadow-card',
        padded && 'p-4',
        interactive && 'transition-colors hover:border-line-strong hover:bg-surface-2',
        className,
      )}
      {...rest}
    >
      {children}
    </div>
  );
}

export function SectionHeader({
  title,
  action,
  hint,
  className,
}: {
  title: string;
  hint?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('mb-3 flex items-end justify-between gap-3', className)}>
      <div className="min-w-0">
        <h2 className="text-[0.72rem] font-semibold uppercase tracking-[0.09em] text-ink-3">{title}</h2>
        {hint ? <p className="mt-1 text-sm text-ink-2">{hint}</p> : null}
      </div>
      {action}
    </div>
  );
}

export function Stat({
  label,
  value,
  sub,
  tone = 'neutral',
  className,
}: {
  label: string;
  value: ReactNode;
  sub?: ReactNode;
  tone?: Tone;
  className?: string;
}) {
  return (
    <div className={cn('min-w-0', className)}>
      <div className="text-[0.68rem] font-medium uppercase tracking-[0.08em] text-ink-3">{label}</div>
      <div className={cn('tnum mt-1 text-[1.35rem] font-semibold leading-none', TONE_TEXT[tone])}>
        {value}
      </div>
      {sub ? <div className="mt-1 truncate text-[0.78rem] text-ink-3">{sub}</div> : null}
    </div>
  );
}

/* ========================================================================== *
 * Badge & pill
 * ========================================================================== */

export function Badge({
  children,
  tone = 'neutral',
  className,
  icon,
}: {
  children: ReactNode;
  tone?: Tone;
  className?: string;
  icon?: IconName | string;
}) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[0.72rem] font-medium',
        TONE_BG[tone],
        className,
      )}
    >
      {icon ? <Icon name={icon} size={12} /> : null}
      {children}
    </span>
  );
}

export function Dot({ tone = 'neutral', className }: { tone?: Tone; className?: string }) {
  return <span className={cn('inline-block h-2 w-2 rounded-full', TONE_FILL[tone], className)} />;
}

/* ========================================================================== *
 * Progress
 * ========================================================================== */

export function ProgressBar({
  value,
  tone = 'accent',
  className,
  height = 'h-2',
  /** Renders a subtle tick where the expected pace sits. */
  marker,
}: {
  value: number;
  tone?: Tone;
  className?: string;
  height?: string;
  marker?: number;
}) {
  const pct = clamp01(value) * 100;
  return (
    <div
      className={cn('relative w-full overflow-hidden rounded-full bg-surface-3', height, className)}
      role="progressbar"
      aria-valuenow={Math.round(pct)}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <div
        className={cn('h-full rounded-full transition-[width] duration-500 ease-smooth', TONE_FILL[tone])}
        style={{ width: `${pct}%` }}
      />
      {marker !== undefined && marker > 0 && marker < 1 ? (
        <span
          className="absolute top-0 h-full w-px bg-ink/35"
          style={{ left: `${clamp01(marker) * 100}%` }}
          aria-hidden="true"
        />
      ) : null}
    </div>
  );
}

export function Ring({
  value,
  size = 72,
  stroke = 7,
  tone = 'accent',
  children,
  className,
}: {
  value: number;
  size?: number;
  stroke?: number;
  tone?: Tone;
  children?: ReactNode;
  className?: string;
}) {
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference * (1 - clamp01(value));
  const colors: Record<Tone, string> = {
    ok: 'rgb(var(--c-ok))',
    warn: 'rgb(var(--c-warn))',
    danger: 'rgb(var(--c-danger))',
    info: 'rgb(var(--c-info))',
    accent: 'rgb(var(--c-accent))',
    neutral: 'rgb(var(--c-ink-3))',
  };
  return (
    <div className={cn('relative inline-flex items-center justify-center', className)} style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="rgb(var(--c-surface-3))"
          strokeWidth={stroke}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={colors[tone]}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          style={{ transition: 'stroke-dashoffset 600ms cubic-bezier(0.22,1,0.36,1)' }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">{children}</div>
    </div>
  );
}

/* ========================================================================== *
 * Form fields
 * ========================================================================== */

export function Field({
  label,
  hint,
  error,
  children,
  className,
  required,
}: {
  label?: string;
  hint?: ReactNode;
  error?: string;
  children: ReactNode;
  className?: string;
  required?: boolean;
}) {
  return (
    <label className={cn('block', className)}>
      {label ? (
        <span className="mb-1.5 flex items-center gap-1 text-[0.8rem] font-medium text-ink-2">
          {label}
          {required ? <span className="text-danger">*</span> : null}
        </span>
      ) : null}
      {children}
      {error ? (
        <span className="mt-1 block text-[0.78rem] text-danger">{error}</span>
      ) : hint ? (
        <span className="mt-1 block text-[0.78rem] text-ink-3">{hint}</span>
      ) : null}
    </label>
  );
}

const CONTROL =
  'w-full rounded-md border border-line bg-surface px-3 py-2.5 text-[0.92rem] text-ink placeholder:text-ink-3 ' +
  'transition-colors focus:border-accent focus:outline-none disabled:opacity-60';

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(
  function Input({ className, ...rest }, ref) {
    return <input ref={ref} className={cn(CONTROL, 'h-11', className)} {...rest} />;
  },
);

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(
  function Textarea({ className, ...rest }, ref) {
    return <textarea ref={ref} className={cn(CONTROL, 'min-h-[5.5rem] resize-y', className)} {...rest} />;
  },
);

export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement>>(
  function Select({ className, children, ...rest }, ref) {
    return (
      <div className="relative">
        <select ref={ref} className={cn(CONTROL, 'h-11 appearance-none pr-9', className)} {...rest}>
          {children}
        </select>
        <Icon
          name="chevronDown"
          size={16}
          className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-ink-3"
        />
      </div>
    );
  },
);

export function Switch({
  checked,
  onChange,
  label,
  hint,
  disabled,
}: {
  checked: boolean;
  onChange: (value: boolean) => void;
  label: string;
  hint?: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className="flex w-full items-center justify-between gap-4 py-2 text-left disabled:opacity-60"
    >
      <span className="min-w-0">
        <span className="block text-[0.92rem] font-medium text-ink">{label}</span>
        {hint ? <span className="mt-0.5 block text-[0.8rem] text-ink-3">{hint}</span> : null}
      </span>
      <span
        className={cn(
          'relative h-6 w-11 shrink-0 rounded-full transition-colors duration-200',
          checked ? 'bg-accent' : 'bg-surface-3',
        )}
      >
        <span
          className={cn(
            'absolute top-0.5 h-5 w-5 rounded-full bg-white shadow-sm transition-transform duration-200 ease-smooth',
            checked ? 'translate-x-[1.375rem]' : 'translate-x-0.5',
          )}
        />
      </span>
    </button>
  );
}

export function Checkbox({
  checked,
  onChange,
  label,
  className,
  disabled,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label?: ReactNode;
  className?: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn('flex min-h-[2.25rem] w-full items-start gap-2.5 text-left disabled:opacity-60', className)}
    >
      <span
        className={cn(
          'mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-xs border transition-colors',
          checked ? 'border-accent bg-accent text-accent-ink' : 'border-line-strong bg-surface',
        )}
      >
        {checked ? <Icon name="check" size={13} strokeWidth={2.4} /> : null}
      </span>
      {label ? (
        <span className={cn('text-[0.9rem] leading-snug', checked ? 'text-ink-3 line-through' : 'text-ink')}>
          {label}
        </span>
      ) : null}
    </button>
  );
}

/** A horizontally scrollable set of choices — the workhorse on mobile. */
export function ChipGroup<T extends string | number>({
  value,
  options,
  onChange,
  className,
}: {
  value: T;
  options: Array<{ value: T; label: string; hint?: string }>;
  onChange: (value: T) => void;
  className?: string;
}) {
  const activeRef = useRef<HTMLButtonElement>(null);

  // A long row (the plan tabs) can leave the selected chip off-screen, which
  // makes the current section invisible. Pull it into view on change.
  useEffect(() => {
    activeRef.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [value]);

  return (
    <div className={cn('no-scrollbar -mx-1 flex gap-1.5 overflow-x-auto px-1 py-0.5', className)}>
      {options.map((option) => {
        const active = option.value === value;
        return (
          <button
            key={String(option.value)}
            ref={active ? activeRef : undefined}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(option.value)}
            className={cn(
              'shrink-0 rounded-full border px-3.5 py-2 text-[0.84rem] font-medium transition-colors',
              active
                ? 'border-accent bg-accent text-accent-ink'
                : 'border-line bg-surface text-ink-2 hover:border-line-strong hover:text-ink',
            )}
            title={option.hint}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

/** 1–5 rating scale used for importance, difficulty and mastery ratings. */
export function Scale({
  value,
  onChange,
  max = 5,
  labels,
  className,
}: {
  value: number;
  onChange: (value: number) => void;
  max?: number;
  labels?: [string, string];
  className?: string;
}) {
  return (
    <div className={className}>
      <div className="flex gap-1.5">
        {Array.from({ length: max }, (_, i) => i + 1).map((n) => (
          <button
            key={n}
            type="button"
            onClick={() => onChange(n)}
            aria-label={`${n} of ${max}`}
            className={cn(
              'h-10 flex-1 rounded-md border text-[0.85rem] font-semibold transition-colors',
              n <= value
                ? 'border-accent bg-accent text-accent-ink'
                : 'border-line bg-surface text-ink-3 hover:border-line-strong',
            )}
          >
            {n}
          </button>
        ))}
      </div>
      {labels ? (
        <div className="mt-1 flex justify-between text-[0.72rem] text-ink-3">
          <span>{labels[0]}</span>
          <span>{labels[1]}</span>
        </div>
      ) : null}
    </div>
  );
}

/* ========================================================================== *
 * Tabs
 * ========================================================================== */

export function Tabs<T extends string>({
  value,
  options,
  onChange,
  className,
}: {
  value: T;
  options: Array<{ value: T; label: string; count?: number }>;
  onChange: (value: T) => void;
  className?: string;
}) {
  return (
    <div
      role="tablist"
      className={cn(
        'no-scrollbar flex gap-0.5 overflow-x-auto rounded-lg bg-surface-2 p-1',
        className,
      )}
    >
      {options.map((option) => (
        <button
          key={option.value}
          role="tab"
          type="button"
          aria-selected={option.value === value}
          onClick={() => onChange(option.value)}
          className={cn(
            'flex-1 shrink-0 whitespace-nowrap rounded-sm px-3 py-2 text-[0.84rem] font-medium transition-colors',
            option.value === value
              ? 'bg-surface text-ink shadow-card'
              : 'text-ink-3 hover:text-ink-2',
          )}
        >
          {option.label}
          {option.count !== undefined ? (
            <span className="tnum ml-1.5 text-[0.75rem] opacity-70">{option.count}</span>
          ) : null}
        </button>
      ))}
    </div>
  );
}

/* ========================================================================== *
 * Sheet (mobile) / Modal (desktop) — one component, responsive
 * ========================================================================== */

export function Sheet({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  size = 'md',
}: {
  open: boolean;
  onClose: () => void;
  title?: string;
  description?: string;
  children: ReactNode;
  footer?: ReactNode;
  size?: 'sm' | 'md' | 'lg';
}) {
  const ref = useRef<HTMLDivElement>(null);
  const labelId = useId();

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    // Move focus into the sheet so keyboard users are not left behind it.
    const timer = window.setTimeout(() => {
      ref.current?.querySelector<HTMLElement>('[data-autofocus], input, button, textarea, select')?.focus();
    }, 60);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = previous;
      window.clearTimeout(timer);
    };
  }, [open, onClose]);

  if (!open) return null;

  const widths = { sm: 'sm:max-w-md', md: 'sm:max-w-xl', lg: 'sm:max-w-3xl' };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-6">
      <button
        type="button"
        aria-label="Close"
        onClick={onClose}
        className="absolute inset-0 animate-fade-in bg-black/45 backdrop-blur-[2px]"
      />
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-labelledby={title ? labelId : undefined}
        className={cn(
          'relative flex max-h-[92dvh] w-full flex-col rounded-t-2xl border border-line bg-surface shadow-sheet',
          'animate-sheet-in sm:animate-scale-in sm:rounded-2xl',
          widths[size],
        )}
      >
        <div className="mx-auto mt-2.5 h-1 w-10 rounded-full bg-line-strong sm:hidden" />
        {title ? (
          <div className="flex items-start justify-between gap-3 px-5 pb-3 pt-4">
            <div className="min-w-0">
              <h3 id={labelId} className="text-[1.05rem] font-semibold">
                {title}
              </h3>
              {description ? <p className="mt-1 text-[0.85rem] text-ink-2">{description}</p> : null}
            </div>
            <IconButton icon="x" label="Close" size="sm" onClick={onClose} className="-mr-2 -mt-1" />
          </div>
        ) : null}
        <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-5">{children}</div>
        {footer ? (
          <div className="flex gap-2 border-t border-line bg-surface px-5 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
            {footer}
          </div>
        ) : null}
      </div>
    </div>
  );
}

/* ========================================================================== *
 * Confirm — every destructive action goes through this
 * ========================================================================== */

export function ConfirmDialog({
  open,
  title,
  body,
  confirmLabel = 'Delete',
  destructive = true,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  body: ReactNode;
  confirmLabel?: string;
  destructive?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <Sheet open={open} onClose={onCancel} title={title} size="sm">
      <div className="text-[0.92rem] leading-relaxed text-ink-2">{body}</div>
      <div className="mt-5 flex gap-2">
        <Button block onClick={onCancel}>
          Cancel
        </Button>
        <Button block variant={destructive ? 'danger' : 'primary'} onClick={onConfirm} data-autofocus>
          {confirmLabel}
        </Button>
      </div>
    </Sheet>
  );
}

/* ========================================================================== *
 * Empty state — no blank screens anywhere
 * ========================================================================== */

export function EmptyState({
  icon = 'sparkle',
  title,
  body,
  action,
  className,
}: {
  icon?: IconName | string;
  title: string;
  body?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('flex flex-col items-center px-6 py-10 text-center', className)}>
      <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-surface-2 text-ink-3">
        <Icon name={icon} size={22} />
      </div>
      <h3 className="text-[1rem] font-semibold">{title}</h3>
      {body ? <p className="mt-1.5 max-w-sm text-[0.88rem] leading-relaxed text-ink-2">{body}</p> : null}
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}

/* ========================================================================== *
 * Toast
 * ========================================================================== */

interface ToastItem {
  id: number;
  message: string;
  tone: Tone;
}

const ToastContext = createContext<{
  push: (message: string, tone?: Tone) => void;
} | null>(null);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const counter = useRef(0);

  const push = (message: string, tone: Tone = 'neutral') => {
    counter.current += 1;
    const id = counter.current;
    setItems((current) => [...current, { id, message, tone }]);
    window.setTimeout(() => setItems((current) => current.filter((i) => i.id !== id)), 4200);
  };

  return (
    <ToastContext.Provider value={{ push }}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 bottom-[calc(env(safe-area-inset-bottom)+5.5rem)] z-[60] flex flex-col items-center gap-2 px-4 md:bottom-6">
        {items.map((item) => (
          <div
            key={item.id}
            role="status"
            className={cn(
              'pointer-events-auto w-full max-w-sm animate-slide-up rounded-md border border-line px-4 py-3',
              'bg-surface text-[0.88rem] shadow-raised',
            )}
          >
            <span className={cn('font-medium', TONE_TEXT[item.tone])}>{item.message}</span>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used inside <ToastProvider>');
  return ctx;
}

/* ========================================================================== *
 * Misc
 * ========================================================================== */

export function Divider({ className }: { className?: string }) {
  return <hr className={cn('border-t border-line', className)} />;
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn('animate-pulse rounded-md bg-surface-2', className)} />;
}

export function KeyValue({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-1.5">
      <span className="text-[0.84rem] text-ink-3">{label}</span>
      <span className="tnum text-[0.9rem] font-medium text-ink">{value}</span>
    </div>
  );
}
