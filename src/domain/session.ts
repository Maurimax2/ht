/**
 * Study session engine — pure timing logic, no React, no storage.
 *
 * ## Why segments instead of a counter
 *
 * A naive timer (`setInterval` incrementing a number) is wrong in three ways:
 * it drifts, it stops when the tab is backgrounded or the phone sleeps, and it
 * happily counts time when the student walked away. This engine instead stores
 * an array of *focus segments* — `{ start, end }` timestamps. Elapsed and
 * focused time are always **derived** from wall-clock timestamps, so:
 *
 *  - Backgrounding the app changes nothing; on return the elapsed time is
 *    recomputed from `Date.now()`.
 *  - Killing the app mid-session loses nothing: the open segment is persisted,
 *    and on relaunch the session resumes exactly where it was.
 *  - Paused time can never be counted as focus, because a pause simply closes
 *    the current segment. Leaving a timer running in the background is not a
 *    way to inflate your numbers.
 *
 * ## Clock changes
 *
 * If the device clock jumps (timezone change, NTP correction, manual edit) a
 * segment could compute a negative or absurd duration. Every segment is
 * therefore clamped to `[0, MAX_SEGMENT_MS]`. A single stretch of focus longer
 * than 6 hours is treated as a clock artefact rather than real study.
 */
import type { CompletionLevel, FocusSegment, SessionType, StudySession } from '@/db/types';
import { clamp } from '@/lib/format';
import { toDateKey } from '@/lib/date';
import { newId } from '@/lib/id';

/** A single uninterrupted focus stretch longer than this is not credible. */
export const MAX_SEGMENT_MS = 6 * 60 * 60 * 1000;
/** Anything shorter than this is measurement noise (double-tap, misclick). */
const MIN_SEGMENT_MS = 1000;

export interface SessionTiming {
  /** Wall-clock span from start to now/end. */
  elapsedMs: number;
  /** Sum of focus segments — the only number that counts as study. */
  focusedMs: number;
  /** elapsed − focused. */
  pausedMs: number;
  /** focusedMs / plannedMs, capped at 1.5 so overtime does not read as 300%. */
  efficiency: number;
  /** Remaining against the planned duration; negative once in overtime. */
  remainingMs: number;
  running: boolean;
  overtime: boolean;
}

function segmentDuration(segment: FocusSegment, at: number): number {
  const end = segment.end ?? at;
  const raw = end - segment.start;
  if (!Number.isFinite(raw)) return 0;
  return clamp(raw, 0, MAX_SEGMENT_MS);
}

export function focusedMs(segments: FocusSegment[], at: number = Date.now()): number {
  let total = 0;
  for (const segment of segments) total += segmentDuration(segment, at);
  return total;
}

export function isRunning(session: Pick<StudySession, 'segments' | 'status'>): boolean {
  return session.status === 'active' && session.segments.some((s) => s.end === undefined);
}

export function computeTiming(
  session: Pick<StudySession, 'segments' | 'status' | 'startedAt' | 'endedAt' | 'plannedMinutes'>,
  at: number = Date.now(),
): SessionTiming {
  const reference = session.endedAt ?? at;
  const focused = focusedMs(session.segments, reference);
  const elapsedRaw = reference - session.startedAt;
  // A negative elapsed means the clock moved backwards; fall back to focus.
  const elapsed = Number.isFinite(elapsedRaw) && elapsedRaw > 0 ? elapsedRaw : focused;
  const plannedMs = Math.max(0, session.plannedMinutes) * 60_000;
  return {
    elapsedMs: elapsed,
    focusedMs: focused,
    pausedMs: Math.max(0, elapsed - focused),
    efficiency: plannedMs > 0 ? Math.min(1.5, focused / plannedMs) : 0,
    remainingMs: plannedMs - focused,
    running: isRunning(session),
    overtime: plannedMs > 0 && focused >= plannedMs,
  };
}

/* -------------------------------------------------------------------------- *
 * State transitions — each returns a *new* session object
 * -------------------------------------------------------------------------- */

export interface StartSessionInput {
  title: string;
  type: SessionType;
  plannedMinutes: number;
  purpose?: string;
  chapterId?: string;
  subjectId?: string;
  planTaskId?: string;
  emergency?: boolean;
  disciplineMode?: boolean;
}

export function startSession(input: StartSessionInput, at: number = Date.now()): StudySession {
  return {
    id: newId(),
    chapterId: input.chapterId,
    subjectId: input.subjectId,
    planTaskId: input.planTaskId,
    title: input.title,
    type: input.type,
    purpose: input.purpose ?? '',
    plannedMinutes: Math.max(1, Math.round(input.plannedMinutes)),
    startedAt: at,
    segments: [{ start: at }],
    status: 'active',
    distractions: 0,
    note: '',
    emergency: input.emergency ?? false,
    continuedAfterEmergency: false,
    disciplineMode: input.disciplineMode ?? false,
    date: toDateKey(at),
    createdAt: at,
    updatedAt: at,
  };
}

export function pauseSession(session: StudySession, at: number = Date.now()): StudySession {
  if (!isRunning(session)) return session;
  const segments = session.segments.map((s) => (s.end === undefined ? { ...s, end: at } : s));
  return { ...session, segments: dropNoise(segments), updatedAt: at };
}

export function resumeSession(session: StudySession, at: number = Date.now()): StudySession {
  if (session.status !== 'active' || isRunning(session)) return session;
  return { ...session, segments: [...session.segments, { start: at }], updatedAt: at };
}

/** Extends the planned duration mid-session (used by "keep going"). */
export function extendSession(session: StudySession, extraMinutes: number): StudySession {
  return {
    ...session,
    plannedMinutes: session.plannedMinutes + Math.max(1, Math.round(extraMinutes)),
    continuedAfterEmergency: session.emergency ? true : session.continuedAfterEmergency,
    updatedAt: Date.now(),
  };
}

export function addDistraction(session: StudySession): StudySession {
  return { ...session, distractions: session.distractions + 1, updatedAt: Date.now() };
}

export interface FinishSessionInput {
  completion: CompletionLevel;
  masteryRating?: number;
  note?: string;
  recallText?: string;
}

export function finishSession(
  session: StudySession,
  input: FinishSessionInput,
  at: number = Date.now(),
): StudySession {
  const closed = pauseSession(session, at);
  return {
    ...closed,
    endedAt: at,
    status: 'completed',
    completion: input.completion,
    masteryRating: input.masteryRating,
    note: input.note ?? closed.note,
    recallText: input.recallText ?? closed.recallText,
    updatedAt: at,
  };
}

export function abandonSession(session: StudySession, at: number = Date.now()): StudySession {
  const closed = pauseSession(session, at);
  return {
    ...closed,
    endedAt: at,
    status: 'abandoned',
    completion: 'not_completed',
    updatedAt: at,
  };
}

/**
 * Discards sub-second segments produced by an accidental pause/resume tap so
 * they do not clutter the stored record.
 */
function dropNoise(segments: FocusSegment[]): FocusSegment[] {
  return segments.filter((s) => s.end === undefined || s.end - s.start >= MIN_SEGMENT_MS);
}

/**
 * Recovers a session that was left open when the app was closed.
 *
 * The rule: focus is only credited while the app could plausibly have been in
 * use. If an open segment is older than the grace window we close it at
 * `start + grace` rather than crediting hours of "study" that happened while
 * the phone was in a pocket.
 */
export function reconcileOnResume(
  session: StudySession,
  at: number = Date.now(),
  graceMs = 30 * 60 * 1000,
): { session: StudySession; recoveredMs: number; truncated: boolean } {
  if (session.status !== 'active') return { session, recoveredMs: 0, truncated: false };
  const open = session.segments.find((s) => s.end === undefined);
  if (!open) return { session, recoveredMs: 0, truncated: false };

  const gap = at - open.start;
  if (gap <= graceMs && gap >= 0) {
    return { session, recoveredMs: gap, truncated: false };
  }
  const cappedEnd = open.start + Math.min(graceMs, Math.max(0, gap));
  const segments = session.segments.map((s) => (s.end === undefined ? { ...s, end: cappedEnd } : s));
  return {
    session: { ...session, segments, updatedAt: at },
    recoveredMs: cappedEnd - open.start,
    truncated: true,
  };
}

/* -------------------------------------------------------------------------- *
 * Aggregation over many sessions
 * -------------------------------------------------------------------------- */

export interface SessionAggregate {
  focusedMinutes: number;
  plannedMinutes: number;
  pausedMinutes: number;
  sessions: number;
  completed: number;
  abandoned: number;
  distractions: number;
  /** focused / planned across the set, capped at 1. */
  efficiency: number;
}

export const EMPTY_AGGREGATE: SessionAggregate = {
  focusedMinutes: 0,
  plannedMinutes: 0,
  pausedMinutes: 0,
  sessions: 0,
  completed: 0,
  abandoned: 0,
  distractions: 0,
  efficiency: 0,
};

export function aggregate(sessions: StudySession[], at: number = Date.now()): SessionAggregate {
  let focused = 0;
  let planned = 0;
  let paused = 0;
  let completed = 0;
  let abandoned = 0;
  let distractions = 0;

  for (const s of sessions) {
    const t = computeTiming(s, at);
    focused += t.focusedMs;
    paused += t.pausedMs;
    planned += s.plannedMinutes * 60_000;
    if (s.status === 'completed') completed += 1;
    if (s.status === 'abandoned') abandoned += 1;
    distractions += s.distractions;
  }

  return {
    focusedMinutes: Math.round(focused / 60_000),
    plannedMinutes: Math.round(planned / 60_000),
    pausedMinutes: Math.round(paused / 60_000),
    sessions: sessions.length,
    completed,
    abandoned,
    distractions,
    efficiency: planned > 0 ? Math.min(1, focused / planned) : 0,
  };
}

/** Focused minutes only — the number quoted everywhere in the UI. */
export function focusedMinutesOf(sessions: StudySession[], at: number = Date.now()): number {
  return Math.round(focusedMs2(sessions, at) / 60_000);
}

function focusedMs2(sessions: StudySession[], at: number): number {
  let total = 0;
  for (const s of sessions) total += focusedMs(s.segments, s.endedAt ?? at);
  return total;
}

/** Groups focused minutes by `DateKey`. */
export function focusByDate(sessions: StudySession[], at: number = Date.now()): Map<string, number> {
  const map = new Map<string, number>();
  for (const s of sessions) {
    const ms = focusedMs(s.segments, s.endedAt ?? at);
    map.set(s.date, (map.get(s.date) ?? 0) + ms / 60_000);
  }
  for (const [k, v] of map) map.set(k, Math.round(v));
  return map;
}

/** Groups focused minutes by chapter id. */
export function focusByChapter(
  sessions: StudySession[],
  at: number = Date.now(),
): Map<string, number> {
  const map = new Map<string, number>();
  for (const s of sessions) {
    if (!s.chapterId) continue;
    const ms = focusedMs(s.segments, s.endedAt ?? at);
    map.set(s.chapterId, (map.get(s.chapterId) ?? 0) + ms / 60_000);
  }
  for (const [k, v] of map) map.set(k, Math.round(v));
  return map;
}
