import { describe, expect, it } from 'vitest';
import {
  adjustForAccuracy,
  buildCardQueue,
  isCardDue,
  newFlashcard,
  overdueDays,
  reviewFlashcard,
  scheduleChapterRevision,
} from '../revision';
import { addDaysKey } from '@/lib/date';

const FROM = '2026-08-01';
const chapter = (o = {}) => ({ revisionIntervalDays: 0, revisionEase: 2.5, revisionCount: 0, ...o });

describe('chapter revision scheduling', () => {
  it('follows the five bands on a first review', () => {
    const expected: Array<[Parameters<typeof scheduleChapterRevision>[1], number]> = [
      ['poor', 1],
      ['okay', 3],
      ['good', 7],
      ['very_good', 14],
      ['excellent', 30],
    ];
    for (const [quality, days] of expected) {
      const r = scheduleChapterRevision(chapter(), quality, null, FROM);
      expect(r.intervalDays).toBe(days);
      expect(r.nextDate).toBe(addDaysKey(FROM, days));
    }
  });

  it('grows the interval across successful repetitions', () => {
    let c = chapter();
    const seen: number[] = [];
    for (let i = 0; i < 4; i += 1) {
      const r = scheduleChapterRevision(c, 'good', null, FROM);
      seen.push(r.intervalDays);
      c = { revisionIntervalDays: r.intervalDays, revisionEase: r.ease, revisionCount: r.revisionCount };
    }
    expect(seen[0]).toBe(7);
    expect(seen[3]).toBeGreaterThan(seen[0]);
    expect(seen).toEqual([...seen].sort((a, b) => a - b));
  });

  it('a failed recall resets the ladder regardless of streak', () => {
    const r = scheduleChapterRevision(
      chapter({ revisionIntervalDays: 60, revisionCount: 5 }),
      'poor',
      null,
      FROM,
    );
    expect(r.intervalDays).toBe(1);
  });

  it('objective accuracy overrides an over-confident grade', () => {
    const confident = scheduleChapterRevision(chapter(), 'excellent', null, FROM);
    const contradicted = scheduleChapterRevision(chapter(), 'excellent', 0.3, FROM);
    expect(contradicted.intervalDays).toBeLessThan(confident.intervalDays);
  });

  it('never exceeds the maximum interval', () => {
    const r = scheduleChapterRevision(
      chapter({ revisionIntervalDays: 900, revisionCount: 20, revisionEase: 3.2 }),
      'excellent',
      1,
      FROM,
    );
    expect(r.intervalDays).toBeLessThanOrEqual(180);
  });

  it('scales the interval by accuracy bands', () => {
    expect(adjustForAccuracy(10, null)).toBe(10);
    expect(adjustForAccuracy(10, 0.2)).toBeLessThan(10);
    expect(adjustForAccuracy(10, 0.95)).toBeGreaterThan(10);
  });
});

describe('overdue calculation', () => {
  it('is zero when not yet due and positive once late', () => {
    expect(overdueDays({ dueDate: '2026-08-10' }, '2026-08-01')).toBe(0);
    expect(overdueDays({ dueDate: '2026-08-01' }, '2026-08-06')).toBe(5);
  });
});

describe('flashcards', () => {
  it('"again" makes the card due immediately and records a lapse', () => {
    const card = newFlashcard({ front: 'a', back: 'b', reps: 4, intervalDays: 20 });
    const graded = reviewFlashcard(card, 0, FROM);
    expect(graded.intervalDays).toBe(0);
    expect(graded.dueDate).toBe(FROM);
    expect(graded.lapses).toBe(1);
    expect(graded.reps).toBe(4);
  });

  it('good grades lengthen the interval and raise confidence', () => {
    let card = newFlashcard({ front: 'a', back: 'b' });
    const intervals: number[] = [];
    for (let i = 0; i < 4; i += 1) {
      card = reviewFlashcard(card, 2, FROM);
      intervals.push(card.intervalDays);
    }
    expect(intervals[3]).toBeGreaterThan(intervals[0]);
    expect(card.confidence).toBeGreaterThan(0);
  });

  it('confidence stays inside 0-100', () => {
    let card = newFlashcard({ front: 'a', back: 'b' });
    for (let i = 0; i < 20; i += 1) card = reviewFlashcard(card, 3, FROM);
    expect(card.confidence).toBeLessThanOrEqual(100);
    for (let i = 0; i < 30; i += 1) card = reviewFlashcard(card, 0, FROM);
    expect(card.confidence).toBeGreaterThanOrEqual(0);
  });

  it('the queue is overdue-first, then least confident, and skips suspended cards', () => {
    const cards = [
      newFlashcard({ front: 'future', back: '', dueDate: '2026-09-01' }),
      newFlashcard({ front: 'today-confident', back: '', dueDate: FROM, confidence: 90 }),
      newFlashcard({ front: 'overdue', back: '', dueDate: '2026-07-20' }),
      newFlashcard({ front: 'today-weak', back: '', dueDate: FROM, confidence: 10 }),
      newFlashcard({ front: 'suspended', back: '', dueDate: '2026-07-01', suspended: true }),
    ];
    const queue = buildCardQueue(cards, FROM);
    expect(queue.map((c) => c.front)).toEqual(['overdue', 'today-weak', 'today-confident']);
    expect(isCardDue(cards[4], FROM)).toBe(false);
  });
});
