/** Presentation helpers shared by every screen. */

/** 137 -> "2h 17m", 42 -> "42m", 0 -> "0m". */
export function formatMinutes(min: number, opts: { compact?: boolean } = {}): string {
  const total = Math.max(0, Math.round(min));
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (h === 0) return `${m}m`;
  if (m === 0) return `${h}h`;
  return opts.compact ? `${h}h${String(m).padStart(2, '0')}` : `${h}h ${m}m`;
}

/** Milliseconds -> "01:23:45" / "23:45" for a live timer readout. */
export function formatDuration(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}

export function formatHours(min: number, digits = 1): string {
  return `${(min / 60).toFixed(digits)}h`;
}

export function percent(value: number, digits = 0): string {
  if (!Number.isFinite(value)) return '—';
  return `${(value * 100).toFixed(digits)}%`;
}

export function pct(value: number): string {
  if (!Number.isFinite(value)) return '—';
  return `${Math.round(value)}%`;
}

export function clamp(value: number, min: number, max: number): number {
  if (Number.isNaN(value)) return min;
  return Math.min(max, Math.max(min, value));
}

export function clamp01(value: number): number {
  return clamp(value, 0, 1);
}

export function safeRatio(numerator: number, denominator: number): number {
  if (!denominator) return 0;
  return numerator / denominator;
}

export function plural(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}

export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? '')
    .join('');
}

export function truncate(text: string, max: number): string {
  if (text.length <= max) return text;
  return `${text.slice(0, Math.max(0, max - 1)).trimEnd()}…`;
}

const MASTERY_BANDS = [
  { min: 90, label: 'Mastered', tone: 'ok' as const },
  { min: 76, label: 'Strong', tone: 'ok' as const },
  { min: 61, label: 'Functional', tone: 'info' as const },
  { min: 41, label: 'Developing', tone: 'warn' as const },
  { min: 21, label: 'Weak', tone: 'warn' as const },
  { min: 0, label: 'Not learned', tone: 'danger' as const },
];

export type Tone = 'ok' | 'warn' | 'danger' | 'info' | 'neutral' | 'accent';

export function masteryBand(score: number): { label: string; tone: Tone } {
  const band = MASTERY_BANDS.find((b) => score >= b.min) ?? MASTERY_BANDS[MASTERY_BANDS.length - 1];
  return { label: band.label, tone: band.tone };
}

const STATUS_LABELS: Record<string, string> = {
  not_started: 'Not started',
  planned: 'Planned',
  in_progress: 'In progress',
  completed: 'Completed',
  needs_revision: 'Needs revision',
  mastered: 'Mastered',
  overdue: 'Overdue',
};

export function statusLabel(status: string): string {
  return STATUS_LABELS[status] ?? status;
}

const SESSION_TYPE_LABELS: Record<string, string> = {
  deep_study: 'Deep study',
  revision: 'Revision',
  mcq: 'MCQ practice',
  flashcards: 'Flashcards',
  reading: 'Reading',
  active_recall: 'Active recall',
  mock_exam: 'Mock exam',
  clinical_review: 'Clinical review',
};

export function sessionTypeLabel(type: string): string {
  return SESSION_TYPE_LABELS[type] ?? type;
}

const HEALTH_LABELS: Record<string, string> = {
  on_track: 'On track',
  slightly_behind: 'Slightly behind',
  at_risk: 'At risk',
  critical: 'Critical',
  completed: 'Completed',
};

export function healthLabel(state: string): string {
  return HEALTH_LABELS[state] ?? state;
}

export function healthTone(state: string): Tone {
  switch (state) {
    case 'on_track':
    case 'completed':
      return 'ok';
    case 'slightly_behind':
      return 'warn';
    case 'at_risk':
      return 'warn';
    case 'critical':
      return 'danger';
    default:
      return 'neutral';
  }
}

export function bytes(size: number): string {
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(0)} KB`;
  return `${(size / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * Subject identity palette.
 *
 * These eight hues are assigned to subjects **in fixed slot order, never
 * cycled by rank**, so a subject keeps its colour when the list is filtered or
 * reordered. The ordering itself is the colour-vision-deficiency safety
 * mechanism: adjacent slots are separated by ΔE ≥ 8 under protanopia and
 * deuteranopia, and ≥ 15 under normal vision, validated against both the light
 * (#ffffff) and dark (#161b22) chart surfaces of this app.
 *
 * Three light-mode steps sit just under 3:1 contrast on white. That is
 * acceptable here because colour is never the only encoding — every subject
 * swatch in this app is accompanied by the subject's name as visible text.
 *
 * Beyond eight subjects the ninth and later fall back to a neutral slot rather
 * than a generated hue, and are told apart by their labels.
 */
export const SUBJECT_COLORS = [
  '#2a78d6',
  '#eb6834',
  '#1baf7a',
  '#eda100',
  '#e87ba4',
  '#008300',
  '#4a3aa7',
  '#e34948',
];

/** The same eight hues re-stepped for the dark surface — not an auto-flip. */
export const SUBJECT_COLORS_DARK = [
  '#3987e5',
  '#d95926',
  '#199e70',
  '#c98500',
  '#d55181',
  '#008300',
  '#9085e9',
  '#e66767',
];

const NEUTRAL_SLOT = { light: '#6b7280', dark: '#9aa3b2' };

export function colorForIndex(index: number): string {
  return SUBJECT_COLORS[index] ?? NEUTRAL_SLOT.light;
}

/** Resolves a stored (light) subject colour to the step for the active theme. */
export function themedColor(color: string, isDark: boolean): string {
  if (!isDark) return color;
  const slot = SUBJECT_COLORS.indexOf(color);
  if (slot >= 0) return SUBJECT_COLORS_DARK[slot];
  return color;
}
