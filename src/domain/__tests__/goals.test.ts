import { describe, expect, it } from 'vitest';
import { computeGoalProgress, goalWindow, type GoalContext } from '../goals';
import { makeGoal, makeChapter, DEFAULT_SETTINGS } from '@/db/defaults';
import { computeStreaks, buildRecoveryPlan, buildHeatmap } from '../analytics';
import { buildCoachMessages } from '../coach';
import type { Goal, StudySession } from '@/db/types';

const MIN = 60_000;

const session = (date: string, minutes: number, over: Partial<StudySession> = {}): StudySession => ({
  id: `s-${date}-${minutes}`,
  title: 'x',
  type: 'deep_study',
  purpose: '',
  plannedMinutes: minutes,
  startedAt: 0,
  endedAt: minutes * MIN,
  segments: [{ start: 0, end: minutes * MIN }],
  status: 'completed',
  distractions: 0,
  note: '',
  emergency: false,
  continuedAfterEmergency: false,
  disciplineMode: false,
  date,
  createdAt: 0,
  updatedAt: 0,
  ...over,
});

const ctx = (over: Partial<GoalContext> = {}): GoalContext => ({
  sessions: [],
  chapters: [],
  answers: [],
  questions: [],
  revisions: [],
  flashcards: [],
  firstDayOfWeek: 1,
  today: '2026-08-15',
  ...over,
});

describe('goal windows', () => {
  it('resolves month and week windows correctly', () => {
    const month = goalWindow(makeGoal({ scope: 'month', periodKey: '2026-08', title: 'x' }), 1);
    expect(month).toEqual({ start: '2026-08-01', end: '2026-08-31' });

    const week = goalWindow(makeGoal({ scope: 'week', periodKey: '2026-W33', title: 'x' }), 1);
    expect(week.start < week.end).toBe(true);
  });
});

describe('automatic goal progress', () => {
  it('reads focused minutes from real sessions inside the window only', () => {
    const goal = makeGoal({
      scope: 'month',
      periodKey: '2026-08',
      title: 'Hours',
      metric: 'focus_minutes',
      target: 600,
    });
    const progress = computeGoalProgress(
      goal,
      ctx({ sessions: [session('2026-08-05', 120), session('2026-07-30', 300)] }),
    );
    expect(progress.current).toBe(120);
    expect(progress.ratio).toBeCloseTo(0.2, 5);
  });

  it('counts distinct study days, not sessions', () => {
    const goal = makeGoal({
      scope: 'month',
      periodKey: '2026-08',
      title: 'Days',
      metric: 'study_days',
      target: 25,
    });
    const progress = computeGoalProgress(
      goal,
      ctx({ sessions: [session('2026-08-01', 60), session('2026-08-01', 30), session('2026-08-02', 60)] }),
    );
    expect(progress.current).toBe(2);
  });

  it('tracks linked topic completion', () => {
    const a = { ...makeChapter({ subjectId: 's', name: 'a' }), id: 'a', status: 'mastered' as const };
    const b = { ...makeChapter({ subjectId: 's', name: 'b' }), id: 'b' };
    const goal = makeGoal({
      scope: 'month',
      periodKey: '2026-08',
      title: 'Finish',
      metric: 'chapters_completed',
      target: 2,
      chapterIds: ['a', 'b'],
    });
    const progress = computeGoalProgress(goal, ctx({ chapters: [a, b] }));
    expect(progress.current).toBe(1);
    expect(progress.done).toBe(false);
  });

  it('resolves question scope through the question record', () => {
    const goal = makeGoal({
      scope: 'month',
      periodKey: '2026-08',
      title: 'MCQ',
      metric: 'questions_answered',
      target: 10,
      chapterIds: ['renal'],
    });
    const progress = computeGoalProgress(
      goal,
      ctx({
        questions: [
          { id: 'q1', stem: '', options: [], correct: [], explanation: '', chapterId: 'renal', difficulty: 3, tags: [], source: '', createdAt: 0, updatedAt: 0 },
          { id: 'q2', stem: '', options: [], correct: [], explanation: '', chapterId: 'other', difficulty: 3, tags: [], source: '', createdAt: 0, updatedAt: 0 },
        ],
        answers: [
          { id: 'a1', questionId: 'q1', selected: [0], correct: true, timeMs: 0, date: '2026-08-05', at: 0 },
          { id: 'a2', questionId: 'q2', selected: [0], correct: true, timeMs: 0, date: '2026-08-05', at: 0 },
        ],
      }),
    );
    expect(progress.current).toBe(1);
  });
});

describe('goal health uses pace, not raw progress', () => {
  const goal = (): Goal =>
    makeGoal({
      scope: 'month',
      periodKey: '2026-08',
      title: 'Hours',
      metric: 'focus_minutes',
      target: 1800,
    });

  /** Nine realistic 100-minute days — a single 25-hour "session" is clamped. */
  const nineDays = Array.from({ length: 9 }, (_, i) =>
    session(`2026-08-${String(i + 1).padStart(2, '0')}`, 100),
  );

  it('is on track when progress matches elapsed time', () => {
    // Day 15 of 31 => ~48% elapsed; 900 of 1800 => 50%.
    const progress = computeGoalProgress(goal(), ctx({ sessions: nineDays }));
    expect(progress.current).toBe(900);
    expect(progress.health.state).toBe('on_track');
  });

  it('is critical at the same progress late in the window', () => {
    const progress = computeGoalProgress(goal(), ctx({ sessions: nineDays, today: '2026-08-30' }));
    expect(['at_risk', 'critical']).toContain(progress.health.state);
  });

  it('reports the required daily pace over the days that remain', () => {
    const progress = computeGoalProgress(goal(), ctx({ sessions: [session('2026-08-02', 100)] }));
    expect(progress.daysRemaining).toBeGreaterThan(0);
    expect(progress.requiredPerDay).toBeCloseTo(progress.remaining / progress.daysRemaining, 4);
  });

  it('a manual goal is done when ticked', () => {
    const manual = makeGoal({
      scope: 'day',
      periodKey: '2026-08-15',
      title: 'Sleep',
      metric: 'manual',
      target: 1,
      manualDone: true,
      status: 'completed',
    });
    expect(computeGoalProgress(manual, ctx()).done).toBe(true);
  });
});

describe('streaks and recovery', () => {
  const settings = { ...DEFAULT_SETTINGS, dailyMinimumMinutes: 60, dailyTargetMinutes: 180 };

  it('counts back from today', () => {
    const sessions = ['2026-08-13', '2026-08-14', '2026-08-15'].map((d) => session(d, 90));
    const streaks = computeStreaks(sessions, settings, '2026-08-15');
    expect(streaks.studyStreak).toBe(3);
  });

  it('does not break the streak before today has been used', () => {
    const sessions = ['2026-08-13', '2026-08-14'].map((d) => session(d, 90));
    const streaks = computeStreaks(sessions, settings, '2026-08-15');
    expect(streaks.studyStreak).toBe(2);
    expect(streaks.atRiskToday).toBe(true);
  });

  it('reports no recovery needed after a clean week', () => {
    const sessions = Array.from({ length: 7 }, (_, i) => session(`2026-08-${String(8 + i).padStart(2, '0')}`, 200));
    expect(buildRecoveryPlan(sessions, settings, '2026-08-15').needed).toBe(false);
  });

  it('spreads a deficit over the week rather than dumping it on today', () => {
    const plan = buildRecoveryPlan([session('2026-08-14', 10)], settings, '2026-08-15');
    expect(plan.needed).toBe(true);
    expect(plan.suggestedMinutesToday).toBeLessThanOrEqual(
      Math.round(settings.dailyExcellentMinutes * 1.1),
    );
    expect(plan.message).not.toMatch(/ruined|failed|lazy/i);
  });
});

describe('heatmap', () => {
  it('emits one cell per day with levels bounded 0-4', () => {
    const cells = buildHeatmap([session('2026-08-03', 400)], '2026-08-01', '2026-08-07', DEFAULT_SETTINGS);
    expect(cells).toHaveLength(7);
    expect(cells.every((c) => c.level >= 0 && c.level <= 4)).toBe(true);
    expect(cells.find((c) => c.date === '2026-08-03')?.level).toBe(4);
    expect(cells.find((c) => c.date === '2026-08-01')?.level).toBe(0);
  });
});

describe('the coach does not demand the impossible', () => {
  const settings = {
    ...DEFAULT_SETTINGS,
    dailyTargetMinutes: 180,
    dailyExcellentMinutes: 300,
  };

  const base = {
    settings,
    focusedToday: 1,
    plannedToday: 180,
    sessionsToday: [],
    monthlyGoals: [],
    dueRevisions: 0,
    overdueRevisions: 0,
    overdueChapters: [],
    postponedChapters: [],
    streaks: computeStreaks([], settings, '2026-08-15'),
  };

  const weeklyGoal = (requiredPerDay: number) =>
    ({
      goal: makeGoal({
        scope: 'week',
        periodKey: '2026-W33',
        title: 'Focused hours',
        metric: 'focus_minutes',
        target: 1440,
      }),
      current: 1,
      target: 1440,
      ratio: 0.001,
      remaining: 1439,
      window: { start: '2026-08-10', end: '2026-08-16' },
      daysTotal: 7,
      daysElapsed: 4,
      daysRemaining: 3,
      expected: 800,
      requiredPerDay,
      health: { state: 'critical' as const, ratio: 0.1, message: '' },
      done: false,
      currentLabel: '1m',
      targetLabel: '24h',
      remainingLabel: '23h 59m',
    });

  it('refuses to ask for more than an excellent day', () => {
    const messages = buildCoachMessages({ ...base, weeklyGoal: weeklyGoal(480) });
    const pace = messages.find((m) => m.id === 'weekly-pace')!;
    expect(pace.text).not.toMatch(/needs 7h 59m more focused time today/);
    expect(pace.text).toMatch(/Lower the target or accept missing it/);
    expect(pace.text).toMatch(/normal 3h today/);
  });

  it('still gives the plain number when the pace is reachable', () => {
    const messages = buildCoachMessages({ ...base, weeklyGoal: weeklyGoal(120) });
    const pace = messages.find((m) => m.id === 'weekly-pace')!;
    expect(pace.text).toMatch(/more focused time today/);
  });

  it('never shames', () => {
    const messages = buildCoachMessages({ ...base, weeklyGoal: weeklyGoal(480) });
    for (const m of messages) {
      expect(m.text).not.toMatch(/lazy|failed|pathetic|disappoint|should be ashamed/i);
    }
  });
});
