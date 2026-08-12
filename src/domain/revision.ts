/**
 * Spaced repetition — no AI, no network, fully deterministic.
 *
 * Two schedulers live here because chapters and flashcards behave differently:
 *
 * - **Chapters** use the five-band scheme the student expects:
 *   poor → tomorrow, okay → 3d, good → 7d, very good → 14d, excellent → 30d.
 *   Successive successful reviews multiply the interval by an ease factor, so
 *   a chapter reviewed well three times drifts out to months rather than
 *   repeating the fixed 30-day step forever.
 *
 * - **Flashcards** use a compact SM-2 variant, which is the right shape for
 *   many small items reviewed in bulk.
 *
 * Quiz performance feeds back in: `adjustForAccuracy` shortens the next
 * interval when recent MCQ accuracy on the chapter is poor, so self-assessment
 * alone cannot push a weak topic a month into the future.
 */
import type { Chapter, DateKey, Flashcard, Revision, RevisionQuality } from '@/db/types';
import { addDaysKey, todayKey } from '@/lib/date';
import { clamp } from '@/lib/format';
import { newId } from '@/lib/id';

export const REVISION_QUALITIES: Array<{
  value: RevisionQuality;
  label: string;
  hint: string;
  baseDays: number;
}> = [
  { value: 'poor', label: 'Poor', hint: 'I could not recall it', baseDays: 1 },
  { value: 'okay', label: 'Okay', hint: 'Recalled with effort', baseDays: 3 },
  { value: 'good', label: 'Good', hint: 'Recalled correctly', baseDays: 7 },
  { value: 'very_good', label: 'Very good', hint: 'Fluent, few gaps', baseDays: 14 },
  { value: 'excellent', label: 'Excellent', hint: 'Complete and immediate', baseDays: 30 },
];

const BASE_DAYS: Record<RevisionQuality, number> = {
  poor: 1,
  okay: 3,
  good: 7,
  very_good: 14,
  excellent: 30,
};

const EASE_DELTA: Record<RevisionQuality, number> = {
  poor: -0.3,
  okay: -0.12,
  good: 0,
  very_good: 0.1,
  excellent: 0.18,
};

const MIN_EASE = 1.3;
const MAX_EASE = 3.2;
const MAX_INTERVAL_DAYS = 180;

export interface ChapterScheduleResult {
  nextDate: DateKey;
  intervalDays: number;
  ease: number;
  revisionCount: number;
}

/**
 * Schedules the next chapter revision.
 *
 * @param accuracy Recent MCQ accuracy on the chapter (0–1), or null if the
 *                 student has not answered enough questions to judge.
 */
export function scheduleChapterRevision(
  chapter: Pick<Chapter, 'revisionIntervalDays' | 'revisionEase' | 'revisionCount'>,
  quality: RevisionQuality,
  accuracy: number | null = null,
  from: DateKey = todayKey(),
): ChapterScheduleResult {
  const ease = clamp((chapter.revisionEase || 2.5) + EASE_DELTA[quality], MIN_EASE, MAX_EASE);
  const base = BASE_DAYS[quality];

  let interval: number;
  if (quality === 'poor') {
    // A failed recall always resets the ladder — no credit for past streaks.
    interval = 1;
  } else if (chapter.revisionCount === 0 || chapter.revisionIntervalDays <= 0) {
    interval = base;
  } else {
    // Grow from the previous interval, but never below the band's floor.
    interval = Math.max(base, Math.round(chapter.revisionIntervalDays * ease));
  }

  interval = adjustForAccuracy(interval, accuracy);
  interval = clamp(Math.round(interval), 1, MAX_INTERVAL_DAYS);

  return {
    nextDate: addDaysKey(from, interval),
    intervalDays: interval,
    ease,
    revisionCount: chapter.revisionCount + 1,
  };
}

/**
 * Objective evidence overrides self-assessment. Poor accuracy pulls the next
 * revision much closer; excellent accuracy is allowed to stretch it modestly.
 */
export function adjustForAccuracy(intervalDays: number, accuracy: number | null): number {
  if (accuracy === null) return intervalDays;
  if (accuracy < 0.4) return Math.max(1, intervalDays * 0.35);
  if (accuracy < 0.6) return Math.max(1, intervalDays * 0.6);
  if (accuracy < 0.75) return intervalDays * 0.85;
  if (accuracy > 0.9) return intervalDays * 1.15;
  return intervalDays;
}

export function makeRevision(
  chapterId: string,
  result: ChapterScheduleResult,
  sessionId?: string,
): Revision {
  return {
    id: newId(),
    chapterId,
    dueDate: result.nextDate,
    intervalDays: result.intervalDays,
    ease: result.ease,
    sessionId,
    createdAt: Date.now(),
  };
}

/** Days a revision is overdue; 0 when it is not yet due. */
export function overdueDays(revision: Pick<Revision, 'dueDate'>, on: DateKey = todayKey()): number {
  if (revision.dueDate >= on) return 0;
  const a = new Date(revision.dueDate).getTime();
  const b = new Date(on).getTime();
  return Math.max(0, Math.round((b - a) / 86_400_000));
}

/* -------------------------------------------------------------------------- *
 * Flashcards — SM-2 variant
 * -------------------------------------------------------------------------- */

/** 0 = again, 1 = hard, 2 = good, 3 = easy. */
export type CardGrade = 0 | 1 | 2 | 3;

export const CARD_GRADES: Array<{ value: CardGrade; label: string; tone: string }> = [
  { value: 0, label: 'Again', tone: 'danger' },
  { value: 1, label: 'Hard', tone: 'warn' },
  { value: 2, label: 'Good', tone: 'ok' },
  { value: 3, label: 'Easy', tone: 'info' },
];

export function reviewFlashcard(
  card: Flashcard,
  grade: CardGrade,
  on: DateKey = todayKey(),
): Flashcard {
  const easeDelta = [-0.3, -0.15, 0, 0.15][grade];
  const ease = clamp((card.ease || 2.5) + easeDelta, MIN_EASE, MAX_EASE);

  let interval: number;
  let lapses = card.lapses;
  if (grade === 0) {
    interval = 0; // due again today
    lapses += 1;
  } else if (card.reps === 0) {
    interval = grade === 1 ? 1 : grade === 2 ? 2 : 4;
  } else if (card.reps === 1) {
    interval = grade === 1 ? 2 : grade === 2 ? 5 : 8;
  } else {
    const factor = grade === 1 ? 1.2 : ease;
    interval = Math.max(1, Math.round(card.intervalDays * factor));
  }
  interval = clamp(interval, 0, MAX_INTERVAL_DAYS);

  const confidenceDelta = [-25, -5, 10, 18][grade];
  return {
    ...card,
    ease,
    intervalDays: interval,
    dueDate: addDaysKey(on, interval),
    lastReviewedAt: Date.now(),
    reps: grade === 0 ? card.reps : card.reps + 1,
    lapses,
    confidence: clamp(card.confidence + confidenceDelta, 0, 100),
    updatedAt: Date.now(),
  };
}

export function isCardDue(card: Flashcard, on: DateKey = todayKey()): boolean {
  return !card.suspended && card.dueDate <= on;
}

/**
 * Orders a review queue: overdue first, then lowest confidence, then oldest.
 * Interleaving by chapter would be nicer pedagogically but harms the "clear
 * today's backlog" feeling the student actually needs.
 */
export function buildCardQueue(cards: Flashcard[], on: DateKey = todayKey(), limit = 60): Flashcard[] {
  return cards
    .filter((c) => isCardDue(c, on))
    .sort(
      (a, b) =>
        a.dueDate.localeCompare(b.dueDate) ||
        a.confidence - b.confidence ||
        (a.lastReviewedAt ?? 0) - (b.lastReviewedAt ?? 0),
    )
    .slice(0, limit);
}

export function newFlashcard(partial: Partial<Flashcard> & { front: string; back: string }): Flashcard {
  const now = Date.now();
  return {
    id: newId(),
    difficulty: 3,
    confidence: 0,
    ease: 2.5,
    intervalDays: 0,
    dueDate: todayKey(),
    reps: 0,
    lapses: 0,
    tags: [],
    suspended: false,
    createdAt: now,
    updatedAt: now,
    ...partial,
  };
}
