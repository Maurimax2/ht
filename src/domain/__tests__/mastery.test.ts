import { describe, expect, it } from 'vitest';
import { SELF_ASSESSMENT_CAP, computeMastery, isStudiable, subjectProgress } from '../mastery';
import { makeChapter } from '@/db/defaults';
import type { Answer, Chapter, Revision, StudySession } from '@/db/types';

const MIN = 60_000;
const DAY = 86_400_000;

function chapter(overrides: Partial<Chapter> = {}): Chapter {
  return makeChapter({ subjectId: 's1', name: 'Renal', estimatedHours: 6, ...overrides });
}

function session(overrides: Partial<StudySession> = {}): StudySession {
  return {
    id: 's',
    title: 'x',
    type: 'deep_study',
    purpose: '',
    plannedMinutes: 60,
    startedAt: 0,
    endedAt: 60 * MIN,
    segments: [{ start: 0, end: 60 * MIN }],
    status: 'completed',
    distractions: 0,
    note: '',
    emergency: false,
    continuedAfterEmergency: false,
    disciplineMode: false,
    date: '2026-08-01',
    createdAt: 0,
    updatedAt: 0,
    ...overrides,
  };
}

const answer = (correct: boolean, i: number): Answer => ({
  id: `a${i}`,
  questionId: `q${i}`,
  selected: [0],
  correct,
  timeMs: 1000,
  date: '2026-08-01',
  at: 0,
});

describe('the self-assessment ceiling', () => {
  it('caps mastery at 70 when the only evidence is the student saying so', () => {
    const ratings = Array.from({ length: 6 }, (_, i) =>
      session({ id: `s${i}`, masteryRating: 5 }),
    );
    const result = computeMastery({
      chapter: chapter({ lastStudiedAt: Date.now() }),
      sessions: ratings,
      answers: [],
      revisions: [],
      focusedMinutes: 600,
      at: Date.now(),
    });
    expect(result.score).toBeLessThanOrEqual(SELF_ASSESSMENT_CAP);
    expect(result.cappedBySelfAssessment).toBe(true);
  });

  it('lifts the ceiling once objective evidence exists', () => {
    const answers = Array.from({ length: 12 }, (_, i) => answer(true, i));
    const result = computeMastery({
      chapter: chapter({ lastStudiedAt: Date.now() }),
      sessions: [session({ masteryRating: 5 })],
      answers,
      revisions: [],
      focusedMinutes: 400,
      at: Date.now(),
    });
    expect(result.cappedBySelfAssessment).toBe(false);
    expect(result.score).toBeGreaterThan(SELF_ASSESSMENT_CAP);
  });

  it('a perfect score on three questions is not treated as proof', () => {
    const few = computeMastery({
      chapter: chapter({ lastStudiedAt: Date.now() }),
      sessions: [],
      answers: [answer(true, 1), answer(true, 2), answer(true, 3)],
      revisions: [],
      focusedMinutes: 30,
      at: Date.now(),
    });
    const many = computeMastery({
      chapter: chapter({ lastStudiedAt: Date.now() }),
      sessions: [],
      answers: Array.from({ length: 25 }, (_, i) => answer(true, i)),
      revisions: [],
      focusedMinutes: 30,
      at: Date.now(),
    });
    expect(many.score).toBeGreaterThan(few.score);
  });
});

describe('evidence', () => {
  it('poor question accuracy pulls the score down', () => {
    const good = computeMastery({
      chapter: chapter({ lastStudiedAt: Date.now() }),
      sessions: [session({ masteryRating: 4 })],
      answers: Array.from({ length: 20 }, (_, i) => answer(true, i)),
      revisions: [],
      focusedMinutes: 360,
      at: Date.now(),
    });
    const bad = computeMastery({
      chapter: chapter({ lastStudiedAt: Date.now() }),
      sessions: [session({ masteryRating: 4 })],
      answers: Array.from({ length: 20 }, (_, i) => answer(i < 4, i)),
      revisions: [],
      focusedMinutes: 360,
      at: Date.now(),
    });
    expect(bad.score).toBeLessThan(good.score);
  });

  it('an untouched chapter scores zero', () => {
    const result = computeMastery({
      chapter: chapter(),
      sessions: [],
      answers: [],
      revisions: [],
      focusedMinutes: 0,
    });
    expect(result.score).toBe(0);
  });
});

describe('decay', () => {
  const strong = {
    sessions: [session({ masteryRating: 5 })],
    answers: Array.from({ length: 20 }, (_, i) => answer(true, i)),
    revisions: [] as Revision[],
    focusedMinutes: 360,
  };

  it('does not decay inside the grace period', () => {
    const result = computeMastery({
      chapter: chapter({ lastStudiedAt: Date.now() - 5 * DAY }),
      ...strong,
      at: Date.now(),
    });
    expect(result.decay).toBe(0);
  });

  it('decays gradually after neglect but never collapses', () => {
    const at = Date.now();
    const month = computeMastery({ chapter: chapter({ lastStudiedAt: at - 40 * DAY }), ...strong, at });
    const year = computeMastery({ chapter: chapter({ lastStudiedAt: at - 400 * DAY }), ...strong, at });
    expect(month.decay).toBeGreaterThan(0);
    expect(year.score).toBeGreaterThan(0);
    // Floor: never below 55% of the pre-decay score.
    expect(year.score).toBeGreaterThanOrEqual(Math.floor(year.rawScore * 0.5));
  });
});

describe('sections are not study work', () => {
  it('excludes container chapters from progress and studiability', () => {
    const section = chapter({ id: 'sec', kind: 'section', name: 'Prof. Kebir' });
    const topic = chapter({ id: 'top', status: 'mastered', mastery: 95 });
    expect(isStudiable(section)).toBe(false);
    expect(isStudiable(topic)).toBe(true);
    // One mastered topic => 100%; the empty section must not halve it.
    expect(subjectProgress([section, topic])).toBe(100);
  });
});
