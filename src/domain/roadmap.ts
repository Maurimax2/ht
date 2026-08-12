/**
 * Roadmap engine — the long view.
 *
 * Turns the academic period (summer, semester, exam block) into concrete
 * numbers: how much time is left, how much work remains, whether the plan is
 * still achievable, and what "achievable" would require from today onward.
 *
 * ## Roadmap health
 *
 * Health compares **work completed** against **time consumed**, both expressed
 * as fractions of the period. A roadmap 40% complete with 40% of the summer
 * gone is on track. The same roadmap with 70% of the summer gone is at risk.
 *
 * The `requiredMinutesPerDay` figure is the honest one: total remaining
 * estimated work divided by remaining days. When that number exceeds what the
 * student has ever sustained, the roadmap is not merely "behind" — it is not
 * achievable as scoped, and the app says so and offers to rescope.
 */
import type {
  AcademicPeriod,
  Chapter,
  DateKey,
  Goal,
  Health,
  StudySession,
  Subject,
} from '@/db/types';
import { daysBetween, todayKey, toDateKey } from '@/lib/date';
import { clamp, clamp01, formatMinutes } from '@/lib/format';
import { focusByChapter, focusedMinutesOf } from './session';
import { isChapterDone, isStudiable, subjectProgress } from './mastery';

export interface PeriodClock {
  totalDays: number;
  elapsedDays: number;
  remainingDays: number;
  remainingWeeks: number;
  remainingMonths: number;
  /** 0–1 of the period consumed. */
  timeRatio: number;
  started: boolean;
  ended: boolean;
}

export function periodClock(period: AcademicPeriod, today: DateKey = todayKey()): PeriodClock {
  const totalDays = Math.max(1, daysBetween(period.startDate, period.endDate) + 1);
  const elapsedRaw = daysBetween(period.startDate, today) + 1;
  const elapsedDays = clamp(elapsedRaw, 0, totalDays);
  const remainingDays = Math.max(0, totalDays - elapsedDays);
  return {
    totalDays,
    elapsedDays,
    remainingDays,
    remainingWeeks: Math.floor(remainingDays / 7),
    remainingMonths: Math.floor(remainingDays / 30.44),
    timeRatio: clamp01(elapsedDays / totalDays),
    started: elapsedRaw > 0,
    ended: remainingDays === 0 && elapsedRaw > totalDays,
  };
}

export interface SubjectRoadmapRow {
  subject: Subject;
  chapters: Chapter[];
  completed: number;
  total: number;
  progress: number;
  mastery: number;
  focusedMinutes: number;
  estimatedMinutes: number;
  remainingMinutes: number;
  overdue: number;
}

export interface RoadmapSummary {
  period: AcademicPeriod;
  clock: PeriodClock;
  chaptersTotal: number;
  chaptersCompleted: number;
  chaptersOverdue: number;
  chaptersRemaining: number;
  /** 0–100. Weighted by estimated hours, so big chapters count for more. */
  completion: number;
  focusedMinutes: number;
  estimatedMinutes: number;
  remainingMinutes: number;
  requiredMinutesPerDay: number;
  /** What the student has actually averaged per *active* day so far. */
  actualMinutesPerDay: number;
  goalsCompleted: number;
  goalsTotal: number;
  studyDays: number;
  health: Health;
  subjects: SubjectRoadmapRow[];
  upcoming: Chapter[];
  achievable: boolean;
}

export function buildRoadmap(input: {
  period: AcademicPeriod;
  subjects: Subject[];
  chapters: Chapter[];
  sessions: StudySession[];
  goals: Goal[];
  today?: DateKey;
}): RoadmapSummary {
  const today = input.today ?? todayKey();
  const clock = periodClock(input.period, today);
  const focus = focusByChapter(input.sessions);

  const inPeriodSessions = input.sessions.filter(
    (s) => s.date >= input.period.startDate && s.date <= input.period.endDate,
  );
  const focusedMinutes = focusedMinutesOf(inPeriodSessions);
  const studyDays = new Set(inPeriodSessions.filter((s) => s.status === 'completed').map((s) => s.date))
    .size;

  const active = input.chapters.filter(isStudiable);
  const rows: SubjectRoadmapRow[] = [];
  let estimatedMinutes = 0;
  let weightedDone = 0;
  let weightTotal = 0;
  let overdue = 0;

  for (const subject of input.subjects.filter((s) => !s.archived)) {
    const chapters = active.filter((c) => c.subjectId === subject.id);
    if (!chapters.length) {
      rows.push({
        subject,
        chapters,
        completed: 0,
        total: 0,
        progress: 0,
        mastery: 0,
        focusedMinutes: 0,
        estimatedMinutes: 0,
        remainingMinutes: 0,
        overdue: 0,
      });
      continue;
    }
    let subjectEstimated = 0;
    let subjectFocused = 0;
    let subjectOverdue = 0;
    for (const chapter of chapters) {
      const est = Math.max(30, chapter.estimatedHours * 60);
      const done = focus.get(chapter.id) ?? 0;
      subjectEstimated += est;
      subjectFocused += done;
      weightTotal += est;
      weightedDone += isChapterDone(chapter) ? est : Math.min(est, done);
      if (chapter.targetDate && chapter.targetDate < today && !isChapterDone(chapter)) {
        subjectOverdue += 1;
        overdue += 1;
      }
    }
    estimatedMinutes += subjectEstimated;
    rows.push({
      subject,
      chapters,
      completed: chapters.filter(isChapterDone).length,
      total: chapters.length,
      progress: subjectProgress(chapters),
      mastery: Math.round(chapters.reduce((s, c) => s + c.mastery, 0) / chapters.length),
      focusedMinutes: Math.round(subjectFocused),
      estimatedMinutes: subjectEstimated,
      remainingMinutes: Math.max(0, subjectEstimated - subjectFocused),
      overdue: subjectOverdue,
    });
  }

  const chaptersCompleted = active.filter(isChapterDone).length;
  const completion = weightTotal > 0 ? Math.round((weightedDone / weightTotal) * 100) : 0;
  const remainingMinutes = Math.max(0, estimatedMinutes - Math.min(estimatedMinutes, focusedMinutes));
  const requiredMinutesPerDay =
    clock.remainingDays > 0 ? remainingMinutes / clock.remainingDays : remainingMinutes;
  const actualMinutesPerDay = studyDays > 0 ? focusedMinutes / studyDays : 0;

  const periodGoals = input.goals.filter(
    (g) => g.scope !== 'day' && g.status !== 'abandoned' && withinPeriod(g, input.period),
  );

  const health = roadmapHealth({
    completionRatio: completion / 100,
    timeRatio: clock.timeRatio,
    requiredMinutesPerDay,
    actualMinutesPerDay,
    remainingDays: clock.remainingDays,
    remainingMinutes,
  });

  const upcoming = active
    .filter((c) => !isChapterDone(c) && c.targetDate)
    .sort((a, b) => (a.targetDate ?? '').localeCompare(b.targetDate ?? ''))
    .slice(0, 5);

  return {
    period: input.period,
    clock,
    chaptersTotal: active.length,
    chaptersCompleted,
    chaptersOverdue: overdue,
    chaptersRemaining: active.length - chaptersCompleted,
    completion,
    focusedMinutes,
    estimatedMinutes,
    remainingMinutes,
    requiredMinutesPerDay,
    actualMinutesPerDay,
    goalsCompleted: periodGoals.filter((g) => g.status === 'completed').length,
    goalsTotal: periodGoals.length,
    studyDays,
    health,
    subjects: rows.sort((a, b) => b.subject.importance - a.subject.importance),
    upcoming,
    // "Achievable" means the required pace is within reach of a hard but real
    // day. Above 6 focused hours a day, the scope is the problem, not effort.
    achievable: requiredMinutesPerDay <= 360,
  };
}

function withinPeriod(goal: Goal, period: AcademicPeriod): boolean {
  if (goal.scope === 'longterm') return true;
  const key = goal.periodKey;
  if (goal.scope === 'month') return key >= period.startDate.slice(0, 7) && key <= period.endDate.slice(0, 7);
  return true;
}

function roadmapHealth(input: {
  completionRatio: number;
  timeRatio: number;
  requiredMinutesPerDay: number;
  actualMinutesPerDay: number;
  remainingDays: number;
  remainingMinutes: number;
}): Health {
  if (input.remainingMinutes <= 0) {
    return { state: 'completed', ratio: 1, message: 'All planned material is covered.' };
  }
  if (input.remainingDays === 0) {
    return {
      state: 'critical',
      ratio: input.completionRatio,
      message: 'The period has ended with material still outstanding.',
    };
  }

  // Pace ratio: progress made vs time consumed.
  const pace = input.timeRatio > 0.02 ? input.completionRatio / input.timeRatio : 1;
  const hoursBehind = Math.max(
    0,
    (input.requiredMinutesPerDay - Math.max(input.actualMinutesPerDay, 60)) * input.remainingDays,
  ) / 60;

  if (pace >= 0.97) {
    return {
      state: 'on_track',
      ratio: clamp01(pace),
      message: 'You are completing chapters at the required pace.',
    };
  }
  if (pace >= 0.85) {
    return {
      state: 'slightly_behind',
      ratio: pace,
      message: `Slightly behind — about ${formatMinutes(
        (input.requiredMinutesPerDay - input.actualMinutesPerDay) * input.remainingDays,
      )} of catching up spread over the rest of the period.`,
    };
  }
  if (pace >= 0.6) {
    return {
      state: 'at_risk',
      ratio: pace,
      message: `At risk — you are roughly ${Math.round(hoursBehind)} hours behind the required pace.`,
    };
  }
  return {
    state: 'critical',
    ratio: pace,
    message: `Critical — at the current pace the remaining material will not be covered. Rescope or raise the daily target to ${formatMinutes(
      input.requiredMinutesPerDay,
    )}.`,
  };
}

/* -------------------------------------------------------------------------- *
 * Exam readiness (§42)
 * -------------------------------------------------------------------------- */

export interface ExamReadiness {
  score: number;
  daysLeft: number;
  components: Array<{ label: string; value: number; weight: number; note: string }>;
  explanation: string;
  chaptersWeak: Chapter[];
}

/**
 * A transparent, deliberately *unglamorous* readiness estimate. It is a
 * weighted average of four measurable things — it is not a prediction, and the
 * UI says as much.
 */
export function examReadiness(input: {
  chapters: Chapter[];
  answersAccuracy: number | null;
  answeredCount: number;
  revisionCoverage: number;
  today?: DateKey;
  examDate: DateKey;
}): ExamReadiness {
  const chapters = input.chapters;
  const avgMastery = chapters.length
    ? chapters.reduce((s, c) => s + c.mastery, 0) / chapters.length
    : 0;
  const coverage = chapters.length
    ? (chapters.filter(isChapterDone).length / chapters.length) * 100
    : 0;
  const accuracy = input.answersAccuracy === null ? 0 : input.answersAccuracy * 100;
  const accuracyWeight = input.answeredCount >= 20 ? 0.25 : (input.answeredCount / 20) * 0.25;

  const components = [
    {
      label: 'Average mastery',
      value: avgMastery,
      weight: 0.4,
      note: `${chapters.length} chapter${chapters.length === 1 ? '' : 's'} in scope`,
    },
    { label: 'Chapters covered', value: coverage, weight: 0.2, note: 'Completed or mastered' },
    {
      label: 'Question accuracy',
      value: accuracy,
      weight: accuracyWeight,
      note: `${input.answeredCount} answered${input.answeredCount < 20 ? ' — low confidence' : ''}`,
    },
    {
      label: 'Revision coverage',
      value: input.revisionCoverage * 100,
      weight: 0.15,
      note: 'Chapters revised at least once',
    },
  ];

  const totalWeight = components.reduce((s, c) => s + c.weight, 0);
  const score = totalWeight ? Math.round(components.reduce((s, c) => s + c.value * c.weight, 0) / totalWeight) : 0;

  return {
    score,
    daysLeft: daysBetween(input.today ?? todayKey(), input.examDate),
    components,
    explanation:
      'This is a weighted average of mastery, coverage, question accuracy and revision — not a prediction of your grade.',
    chaptersWeak: chapters
      .filter((c) => c.mastery < c.targetMastery - 10)
      .sort((a, b) => a.mastery - b.mastery)
      .slice(0, 5),
  };
}

/* -------------------------------------------------------------------------- *
 * Period transitions (§92)
 * -------------------------------------------------------------------------- */

/** True once the period's end date has passed and it is still marked active. */
export function shouldTransition(period: AcademicPeriod, today: DateKey = todayKey()): boolean {
  return period.status === 'active' && today > period.endDate;
}

export function buildPeriodSummary(input: {
  period: AcademicPeriod;
  chapters: Chapter[];
  sessions: StudySession[];
  goals: Goal[];
  answersTotal: number;
  answersCorrect: number;
}): AcademicPeriod['summary'] {
  const inPeriod = input.sessions.filter(
    (s) => s.date >= input.period.startDate && s.date <= input.period.endDate,
  );
  const active = input.chapters.filter(isStudiable);
  const goals = input.goals.filter((g) => g.scope !== 'day');
  return {
    archivedAt: Date.now(),
    focusedMinutes: focusedMinutesOf(inPeriod),
    sessions: inPeriod.length,
    studyDays: new Set(inPeriod.map((s) => s.date)).size,
    chaptersCompleted: active.filter(isChapterDone).length,
    chaptersTotal: active.length,
    questionsAnswered: input.answersTotal,
    questionAccuracy: input.answersTotal ? input.answersCorrect / input.answersTotal : 0,
    averageMastery: active.length
      ? Math.round(active.reduce((s, c) => s + c.mastery, 0) / active.length)
      : 0,
    goalsCompleted: goals.filter((g) => g.status === 'completed').length,
    goalsTotal: goals.length,
    weakAreas: active
      .filter((c) => c.mastery < c.targetMastery - 15)
      .sort((a, b) => a.mastery - b.mastery)
      .slice(0, 6)
      .map((c) => c.name),
  };
}

/** Chapter start/target dates spread evenly across a period, in order. */
export function autoScheduleChapters(
  chapters: Chapter[],
  period: AcademicPeriod,
  from: DateKey = todayKey(),
): Array<{ id: string; startDate: DateKey; targetDate: DateKey }> {
  const start = from > period.startDate ? from : period.startDate;
  const available = Math.max(1, daysBetween(start, period.endDate));
  const totalHours = chapters.reduce((s, c) => s + Math.max(1, c.estimatedHours), 0);
  if (!chapters.length || totalHours <= 0) return [];

  const out: Array<{ id: string; startDate: DateKey; targetDate: DateKey }> = [];
  let cursor = 0;
  for (const chapter of chapters) {
    const share = Math.max(1, Math.round((chapter.estimatedHours / totalHours) * available));
    const startDate = toDateKey(addDays(start, cursor));
    const endOffset = Math.min(available, cursor + share - 1);
    const targetDate = toDateKey(addDays(start, endOffset));
    out.push({ id: chapter.id, startDate, targetDate });
    cursor = endOffset + 1;
    if (cursor > available) cursor = available;
  }
  return out;
}

function addDays(key: DateKey, days: number): Date {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d + days);
}
