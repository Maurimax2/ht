import { describe, expect, it } from 'vitest';
import {
  MAX_SEGMENT_MS,
  abandonSession,
  aggregate,
  computeTiming,
  finishSession,
  focusedMs,
  pauseSession,
  reconcileOnResume,
  resumeSession,
  startSession,
} from '../session';

const MIN = 60_000;
const base = (overrides = {}) => ({
  ...startSession({ title: 'Renal', type: 'deep_study', plannedMinutes: 60 }, 0),
  ...overrides,
});

describe('focus accounting', () => {
  it('counts only time inside segments, never the gaps', () => {
    // 10 min focus, 20 min pause, 5 min focus => 15 min focused, 35 elapsed.
    const session = base({
      segments: [
        { start: 0, end: 10 * MIN },
        { start: 30 * MIN, end: 35 * MIN },
      ],
      endedAt: 35 * MIN,
    });
    const t = computeTiming(session, 35 * MIN);
    expect(t.focusedMs).toBe(15 * MIN);
    expect(t.elapsedMs).toBe(35 * MIN);
    expect(t.pausedMs).toBe(20 * MIN);
  });

  it('leaving a timer running while paused adds nothing', () => {
    const paused = pauseSession(base(), 5 * MIN);
    expect(focusedMs(paused.segments, 5 * MIN)).toBe(5 * MIN);
    // Two hours later, still paused — focus is unchanged.
    expect(focusedMs(paused.segments, 125 * MIN)).toBe(5 * MIN);
  });

  it('efficiency is focused over planned and is capped', () => {
    const session = base({ plannedMinutes: 60, segments: [{ start: 0, end: 42 * MIN }] });
    expect(computeTiming(session, 42 * MIN).efficiency).toBeCloseTo(0.7, 5);
  });

  it('survives a backwards clock jump without going negative', () => {
    const session = base({ segments: [{ start: 10 * MIN, end: 5 * MIN }] });
    const t = computeTiming(session, 5 * MIN);
    expect(t.focusedMs).toBe(0);
    expect(t.elapsedMs).toBeGreaterThanOrEqual(0);
    expect(t.pausedMs).toBeGreaterThanOrEqual(0);
  });

  it('clamps an implausibly long single segment', () => {
    const session = base({ segments: [{ start: 0, end: 40 * 60 * MIN }] });
    expect(computeTiming(session, 40 * 60 * MIN).focusedMs).toBe(MAX_SEGMENT_MS);
  });
});

describe('pause and resume', () => {
  it('resuming opens a new segment rather than extending the old one', () => {
    let s = base();
    s = pauseSession(s, 10 * MIN);
    s = resumeSession(s, 40 * MIN);
    expect(s.segments).toHaveLength(2);
    expect(focusedMs(s.segments, 50 * MIN)).toBe(20 * MIN);
  });

  it('discards a sub-second accidental pause', () => {
    let s = base();
    s = pauseSession(s, 500);
    expect(s.segments).toHaveLength(0);
  });

  it('pausing an already-paused session is a no-op', () => {
    const paused = pauseSession(base(), 10 * MIN);
    expect(pauseSession(paused, 20 * MIN)).toEqual(paused);
  });
});

describe('recovery after the app was closed', () => {
  it('credits the full gap when it is within the grace window', () => {
    const session = base({ segments: [{ start: 0 }] });
    const r = reconcileOnResume(session, 20 * MIN);
    expect(r.truncated).toBe(false);
    expect(r.recoveredMs).toBe(20 * MIN);
  });

  it('truncates a gap that is far too long to be real study', () => {
    const session = base({ segments: [{ start: 0 }] });
    const r = reconcileOnResume(session, 9 * 60 * MIN);
    expect(r.truncated).toBe(true);
    expect(r.recoveredMs).toBe(30 * MIN);
    expect(focusedMs(r.session.segments, 9 * 60 * MIN)).toBe(30 * MIN);
  });

  it('does nothing to a session that is not running', () => {
    const done = finishSession(base(), { completion: 'completed' }, 10 * MIN);
    expect(reconcileOnResume(done, 99 * MIN).truncated).toBe(false);
  });
});

describe('aggregation', () => {
  it('sums focus and counts outcomes across sessions', () => {
    const a = finishSession(base({ segments: [{ start: 0, end: 30 * MIN }] }), { completion: 'completed' }, 30 * MIN);
    const b = abandonSession(base({ plannedMinutes: 60, segments: [{ start: 0, end: 6 * MIN }] }), 6 * MIN);
    const agg = aggregate([a, b]);
    expect(agg.focusedMinutes).toBe(36);
    expect(agg.plannedMinutes).toBe(120);
    expect(agg.completed).toBe(1);
    expect(agg.abandoned).toBe(1);
    expect(agg.efficiency).toBeCloseTo(0.3, 5);
  });

  it('an empty set does not divide by zero', () => {
    expect(aggregate([]).efficiency).toBe(0);
  });
});
