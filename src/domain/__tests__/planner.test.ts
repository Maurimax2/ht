import { describe, expect, it } from 'vitest';
import { assessChapterPace, generateDailyPlan, preferredSessionLength, recoveryOptions, scoreCandidates, weightsFor, type PlannerInput } from '../planner';
import { makeChapter, makeSubject, DEFAULT_SETTINGS } from '@/db/defaults';
import type { Chapter, StudySession, Subject } from '@/db/types';

const TODAY = '2026-08-12';
const MIN = 60_000;

const subject = (id: string, o: Partial<Subject> = {}) =>
  ({ ...makeSubject({ name: id, importance: 3 }), id, ...o }) as Subject;

const chapter = (id: string, subjectId: string, o: Partial<Chapter> = {}) =>
  ({ ...makeChapter({ subjectId, name: id }), id, ...o }) as Chapter;

function input(over: Partial<PlannerInput> = {}): PlannerInput {
  return {
    today: TODAY,
    settings: { ...DEFAULT_SETTINGS },
    subjects: [subject('physio'), subject('anat')],
    chapters: [],
    sessions: [],
    revisions: [],
    goals: [],
    exams: [],
    answers: [],
    questions: [],
    mistakes: [],
    flashcards: [],
    behaviour: [],
    ...over,
  };
}

describe('priority scoring', () => {
  it('ranks a large chapter with a near deadline above a small one', () => {
    const urgent = chapter('urgent', 'physio', { targetDate: '2026-08-15', estimatedHours: 12 });
    const relaxed = chapter('relaxed', 'physio', { targetDate: '2026-08-15', estimatedHours: 1 });
    const scored = scoreCandidates(input({ chapters: [urgent, relaxed] }));
    expect(scored[0].chapterId).toBe('urgent');
  });

  it('prefers the weaker of two otherwise identical chapters', () => {
    const weak = chapter('weak', 'physio', { mastery: 10, targetMastery: 90 });
    const strong = chapter('strong', 'physio', { mastery: 80, targetMastery: 90 });
    const scored = scoreCandidates(input({ chapters: [weak, strong] }));
    expect(scored[0].chapterId).toBe('weak');
  });

  it('raises rather than buries a repeatedly postponed chapter', () => {
    const plain = chapter('plain', 'physio', { mastery: 40 });
    const avoided = chapter('avoided', 'physio', { mastery: 40, postponeCount: 4 });
    const scored = scoreCandidates(input({ chapters: [plain, avoided], settings: { ...DEFAULT_SETTINGS, strictness: 'strict' } }));
    expect(scored[0].chapterId).toBe('avoided');
    expect(scored[0].reasons.some((r) => r.includes('Postponed'))).toBe(true);
  });

  it('demotes a chapter studied minutes ago', () => {
    const justDone = chapter('just', 'physio', { mastery: 40, lastStudiedAt: Date.now() });
    const untouched = chapter('untouched', 'physio', { mastery: 40 });
    const scored = scoreCandidates(input({ chapters: [justDone, untouched] }));
    expect(scored[0].chapterId).toBe('untouched');
  });

  it('never recommends a completed chapter over an unfinished one', () => {
    const done = chapter('done', 'physio', { status: 'mastered', mastery: 95, targetDate: '2026-08-13' });
    const todo = chapter('todo', 'physio', { mastery: 20 });
    const scored = scoreCandidates(input({ chapters: [done, todo] }));
    expect(scored[0].chapterId).toBe('todo');
  });

  it('never recommends a section container', () => {
    const section = chapter('kebir', 'physio', { kind: 'section', mastery: 0 });
    const scored = scoreCandidates(input({ chapters: [section] }));
    expect(scored.find((c) => c.chapterId === 'kebir')).toBeUndefined();
  });

  it('puts an overdue revision above ordinary new material', () => {
    const c = chapter('renal', 'physio', { mastery: 50 });
    const scored = scoreCandidates(
      input({
        chapters: [c],
        revisions: [
          { id: 'r1', chapterId: 'renal', dueDate: '2026-08-01', intervalDays: 7, ease: 2.5, createdAt: 0 },
        ],
      }),
    );
    expect(scored[0].kind).toBe('revision');
    expect(scored[0].reasons[0]).toMatch(/overdue/i);
  });

  it('explains every recommendation', () => {
    const c = chapter('renal', 'physio', { mastery: 10, targetDate: '2026-08-14', estimatedHours: 10, importance: 5 });
    const scored = scoreCandidates(input({ chapters: [c] }));
    expect(scored[0].reasons.length).toBeGreaterThan(0);
    expect(scored[0].terms.length).toBeGreaterThan(0);
  });

  it('is deterministic — the same input yields the same order', () => {
    const chapters = [chapter('a', 'physio', { mastery: 30 }), chapter('b', 'anat', { mastery: 31 })];
    const first = scoreCandidates(input({ chapters })).map((c) => c.id);
    const second = scoreCandidates(input({ chapters })).map((c) => c.id);
    expect(first).toEqual(second);
  });
});

describe('strictness', () => {
  it('changes the weights, not just the wording', () => {
    expect(weightsFor('strict').deadline).toBeGreaterThan(weightsFor('gentle').deadline);
    expect(weightsFor('strict').procrastination).toBeGreaterThan(weightsFor('gentle').procrastination);
    expect(weightsFor('gentle').weakness).toBeGreaterThan(weightsFor('strict').weakness);
  });
});

describe('daily plan assembly', () => {
  const chapters = [
    chapter('a', 'physio', { mastery: 20, targetDate: '2026-08-14', estimatedHours: 8 }),
    chapter('b', 'anat', { mastery: 25, targetDate: '2026-08-16', estimatedHours: 8 }),
    chapter('c', 'physio', { mastery: 30, targetDate: '2026-08-20', estimatedHours: 8 }),
  ];

  it('produces exactly one primary task', () => {
    const { plan } = generateDailyPlan(input({ chapters }));
    expect(plan.tasks.filter((t) => t.isPrimary)).toHaveLength(1);
  });

  it('respects the available time budget', () => {
    const { plan } = generateDailyPlan(input({ chapters, availableMinutes: 60 }));
    const total = plan.tasks.reduce((s, t) => s + t.minutes, 0);
    expect(total).toBeLessThanOrEqual(60);
  });

  it('does not schedule the same chapter twice', () => {
    const { plan } = generateDailyPlan(input({ chapters }));
    const ids = plan.tasks.map((t) => t.chapterId);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('keeps completed work when the plan is regenerated', () => {
    const first = generateDailyPlan(input({ chapters })).plan;
    const done = {
      ...first,
      tasks: first.tasks.map((t, i) => (i === 0 ? { ...t, status: 'done' as const } : t)),
    };
    const second = generateDailyPlan(input({ chapters }), done).plan;
    expect(second.tasks.find((t) => t.id === first.tasks[0].id)?.status).toBe('done');
  });

  it('a tiny budget still yields something rather than nothing', () => {
    const { plan } = generateDailyPlan(input({ chapters, availableMinutes: 15 }));
    expect(plan.tasks.length).toBeGreaterThanOrEqual(1);
  });
});

describe('personal pattern learning', () => {
  const made = (minutes: number, i: number): StudySession => ({
    id: `s${i}`,
    title: 'x',
    type: 'deep_study',
    purpose: '',
    plannedMinutes: 120,
    startedAt: 0,
    endedAt: minutes * MIN,
    segments: [{ start: 0, end: minutes * MIN }],
    status: 'completed',
    completion: 'completed',
    distractions: 0,
    note: '',
    emergency: false,
    continuedAfterEmergency: false,
    disciplineMode: false,
    date: '2026-08-01',
    createdAt: 0,
    updatedAt: 0,
  });

  it('falls back to the default before there is enough history', () => {
    expect(preferredSessionLength([made(45, 1)], DEFAULT_SETTINGS)).toBe(
      DEFAULT_SETTINGS.defaultSessionMinutes,
    );
  });

  it('learns the length the student actually completes', () => {
    const history = Array.from({ length: 10 }, (_, i) => made(26, i));
    expect(preferredSessionLength(history, DEFAULT_SETTINGS)).toBe(25);
  });

  it('is not skewed by a single marathon', () => {
    const history = [...Array.from({ length: 9 }, (_, i) => made(45, i)), made(400, 99)];
    expect(preferredSessionLength(history, DEFAULT_SETTINGS)).toBe(45);
  });
});

describe('pace and recovery', () => {
  it('flags a chapter that is behind its own schedule', () => {
    const behind = chapter('behind', 'physio', {
      startDate: '2026-08-01',
      targetDate: '2026-08-15',
      estimatedHours: 10,
    });
    const assessments = assessChapterPace([behind], [], TODAY);
    expect(assessments[0].behind).toBe(true);
    expect(assessments[0].requiredMinutesPerDay).toBeGreaterThan(0);
  });

  it('offers three routes and only one moves the deadline', () => {
    const [assessment] = assessChapterPace(
      [chapter('x', 'physio', { startDate: '2026-08-01', targetDate: '2026-08-15', estimatedHours: 10 })],
      [],
      TODAY,
    );
    const options = recoveryOptions(assessment, TODAY);
    expect(options).toHaveLength(3);
    expect(options.filter((o) => o.newTargetDate)).toHaveLength(1);
  });
});

/**
 * Regression: the app must recommend what the student actually scheduled.
 *
 * Reported from real use — Endocrine Physiology was scheduled for the current
 * week and Renal a few days later, and the dashboard recommended Neuroanatomy,
 * which had never been scheduled or selected at all.
 */
describe('the student\'s plan is the plan', () => {
  const thisWeek = chapter('endocrine', 'physio', {
    startDate: '2026-08-10',
    targetDate: '2026-08-17',
    estimatedHours: 12,
    mastery: 0,
    importance: 5,
  });
  const soon = chapter('renal', 'physio', {
    startDate: '2026-08-18',
    targetDate: '2026-08-25',
    estimatedHours: 12,
    mastery: 0,
    importance: 5,
  });
  // Never scheduled, never chosen — but hard, important and untouched, which
  // was exactly enough to win under the old model.
  const unplanned = chapter('neuroanatomy', 'anat', {
    estimatedHours: 14,
    mastery: 0,
    importance: 5,
    difficulty: 5,
  });

  const withPlan = (over: Partial<PlannerInput> = {}) =>
    input({
      chapters: [thisWeek, soon, unplanned],
      settings: { ...DEFAULT_SETTINGS, summerTopicIds: ['endocrine', 'renal'] },
      ...over,
    });

  it('recommends the topic scheduled for today, not an unscheduled one', () => {
    const scored = scoreCandidates(withPlan());
    expect(scored[0].chapterId).toBe('endocrine');
  });

  it('says why, in the student\'s own terms', () => {
    const scored = scoreCandidates(withPlan());
    expect(scored[0].reasons.join(' ')).toMatch(/scheduled/i);
  });

  it('holds back a topic that has not started yet', () => {
    const scored = scoreCandidates(withPlan());
    const endocrine = scored.find((c) => c.chapterId === 'endocrine')!;
    const renal = scored.find((c) => c.chapterId === 'renal')!;
    expect(endocrine.score).toBeGreaterThan(renal.score);
  });

  it('ranks unscheduled work below everything the student planned', () => {
    const scored = scoreCandidates(withPlan());
    const planned = scored.filter((c) => ['endocrine', 'renal'].includes(c.chapterId ?? ''));
    const other = scored.find((c) => c.chapterId === 'neuroanatomy');
    for (const p of planned) {
      expect(p.score).toBeGreaterThan(other?.score ?? -Infinity);
    }
  });

  it('still recommends the planned topic once the first is under way', () => {
    // Having just studied Endocrine, the next action must be Renal — the other
    // thing the student planned — not the unplanned topic.
    const studied = { ...thisWeek, lastStudiedAt: Date.now() };
    const scored = scoreCandidates(withPlan({ chapters: [studied, soon, unplanned] }));
    const top = scored.filter((c) => c.kind === 'chapter')[0];
    expect(['endocrine', 'renal']).toContain(top.chapterId);
  });

  it('keeps both planned topics in the day even when they share a subject', () => {
    const { plan } = generateDailyPlan(withPlan({ availableMinutes: 240 }));
    const ids = plan.tasks.map((t) => t.chapterId);
    expect(ids).toContain('endocrine');
    expect(ids).toContain('renal');
  });

  it('does not back-fill spare time with unplanned material', () => {
    // Four hours available, only ~90 minutes of planned sessions: the leftover
    // must not become an excuse to introduce a topic the student never chose.
    const { plan } = generateDailyPlan(withPlan({ availableMinutes: 240 }));
    expect(plan.tasks.map((t) => t.chapterId)).not.toContain('neuroanatomy');
  });

  it('falls back to unplanned material when there is no plan to follow', () => {
    const { plan } = generateDailyPlan(
      input({
        chapters: [unplanned],
        settings: { ...DEFAULT_SETTINGS, summerTopicIds: [] },
      }),
    );
    expect(plan.tasks.map((t) => t.chapterId)).toContain('neuroanatomy');
  });

  it('does not penalise anything when nothing has been scheduled at all', () => {
    // A student who never uses the timeline must still get recommendations.
    const bare = [
      chapter('a', 'physio', { mastery: 10 }),
      chapter('b', 'anat', { mastery: 20 }),
    ];
    const scored = scoreCandidates(
      input({ chapters: bare, settings: { ...DEFAULT_SETTINGS, summerTopicIds: [] } }),
    );
    expect(scored.length).toBeGreaterThan(0);
    expect(scored[0].score).toBeGreaterThan(0);
  });

  it('an overdue scheduled topic still outranks an unplanned one', () => {
    const overdue = chapter('overdue', 'physio', {
      startDate: '2026-08-01',
      targetDate: '2026-08-08',
      estimatedHours: 10,
      mastery: 20,
    });
    const scored = scoreCandidates(
      withPlan({
        chapters: [overdue, unplanned],
        settings: { ...DEFAULT_SETTINGS, summerTopicIds: ['overdue'] },
      }),
    );
    expect(scored[0].chapterId).toBe('overdue');
  });
});
