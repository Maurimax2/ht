/**
 * Goal engine — progress, pace and health.
 *
 * Every non-manual goal is recomputed from stored evidence on every read, so a
 * goal can never claim progress that did not happen. Manual goals exist only
 * for things the app genuinely cannot observe ("keep a consistent sleep
 * schedule").
 *
 * ## Health
 *
 * Health compares *progress made* with *progress expected by now*, where
 * "expected" is linear across the goal's window. A goal at 50% on day 5 of 10
 * is on track; the same goal at 50% on day 9 is at risk. Health is never
 * computed from raw progress alone — 20% on day 2 is fine, on day 19 it is not.
 */
import type {
  Answer,
  Chapter,
  DateKey,
  Flashcard,
  Goal,
  Health,
  Question,
  Revision,
  StudySession,
} from '@/db/types';
import {
  daysBetween,
  monthEnd,
  monthStart,
  todayKey,
  weekKeyToStart,
  addDaysKey,
} from '@/lib/date';
import { clamp, clamp01, formatMinutes } from '@/lib/format';
import { focusedMinutesOf } from './session';
import { isChapterDone } from './mastery';

export interface GoalContext {
  sessions: StudySession[];
  chapters: Chapter[];
  answers: Answer[];
  /** Needed to resolve an answer back to its chapter/subject. */
  questions: Question[];
  revisions: Revision[];
  flashcards: Flashcard[];
  firstDayOfWeek: 0 | 1;
  today?: DateKey;
}

export interface GoalWindow {
  start: DateKey;
  end: DateKey;
}

/** Resolves the calendar window a goal is measured over. */
export function goalWindow(goal: Goal, firstDayOfWeek: 0 | 1): GoalWindow {
  switch (goal.scope) {
    case 'month':
      return { start: monthStart(goal.periodKey), end: monthEnd(goal.periodKey) };
    case 'week': {
      const start = weekKeyToStart(goal.periodKey, firstDayOfWeek);
      return { start, end: addDaysKey(start, 6) };
    }
    case 'day':
      return { start: goal.periodKey, end: goal.periodKey };
    default: {
      // Long-term goals run from creation to their deadline (or a year out).
      const start = new Date(goal.createdAt).toISOString().slice(0, 10);
      return { start, end: goal.deadline ?? addDaysKey(start, 365) };
    }
  }
}

export interface GoalProgress {
  goal: Goal;
  current: number;
  target: number;
  ratio: number;
  remaining: number;
  window: GoalWindow;
  daysTotal: number;
  daysElapsed: number;
  daysRemaining: number;
  /** What the linear pace says you should have done by now. */
  expected: number;
  /** Per remaining day, to still hit the target. */
  requiredPerDay: number;
  health: Health;
  done: boolean;
  /** Human-readable current value ("7h 20m", "150 questions"). */
  currentLabel: string;
  targetLabel: string;
  remainingLabel: string;
}

function formatByMetric(value: number, goal: Goal): string {
  if (goal.metric === 'focus_minutes') return formatMinutes(value);
  if (goal.metric === 'question_accuracy' || goal.metric === 'mastery_average')
    return `${Math.round(value)}%`;
  const unit = goal.unit || defaultUnit(goal.metric);
  return unit ? `${Math.round(value)} ${unit}` : String(Math.round(value));
}

export function defaultUnit(metric: Goal['metric']): string {
  switch (metric) {
    case 'focus_minutes':
      return 'min';
    case 'chapters_completed':
      return 'chapters';
    case 'questions_answered':
      return 'questions';
    case 'question_accuracy':
      return '%';
    case 'study_days':
      return 'days';
    case 'sessions':
      return 'sessions';
    case 'revisions':
      return 'revisions';
    case 'flashcards_reviewed':
      return 'cards';
    case 'mastery_average':
      return '%';
    default:
      return '';
  }
}

/** Measures a goal against the real data in `ctx`. */
export function computeGoalProgress(goal: Goal, ctx: GoalContext): GoalProgress {
  const today = ctx.today ?? todayKey();
  const window = goalWindow(goal, ctx.firstDayOfWeek);
  const inWindow = <T extends { date: DateKey }>(rows: T[]) =>
    rows.filter((r) => r.date >= window.start && r.date <= window.end);

  const scopedSessions = inWindow(ctx.sessions).filter((s) => matchesScope(goal, s));
  const questionIndex = new Map(ctx.questions.map((q) => [q.id, q]));
  let current = 0;

  switch (goal.metric) {
    case 'manual':
      current = goal.manualDone ? goal.target : goal.manualProgress;
      break;
    case 'focus_minutes':
      current = focusedMinutesOf(scopedSessions);
      break;
    case 'sessions':
      current = scopedSessions.filter((s) => s.status === 'completed').length;
      break;
    case 'study_days':
      current = new Set(scopedSessions.filter((s) => s.status === 'completed').map((s) => s.date))
        .size;
      break;
    case 'chapters_completed': {
      const pool = goal.chapterIds.length
        ? ctx.chapters.filter((c) => goal.chapterIds.includes(c.id))
        : ctx.chapters.filter((c) => !goal.subjectIds.length || goal.subjectIds.includes(c.subjectId));
      current = pool.filter(
        (c) => isChapterDone(c) && (!c.completedDate || c.completedDate <= window.end),
      ).length;
      break;
    }
    case 'questions_answered':
      current = inWindow(ctx.answers).filter((a) => matchesAnswerScope(goal, a, questionIndex)).length;
      break;
    case 'question_accuracy': {
      const answers = inWindow(ctx.answers).filter((a) => matchesAnswerScope(goal, a, questionIndex));
      current = answers.length ? (answers.filter((a) => a.correct).length / answers.length) * 100 : 0;
      break;
    }
    case 'revisions':
      current = ctx.revisions.filter((r) => {
        if (!r.completedAt) return false;
        const key = new Date(r.completedAt).toISOString().slice(0, 10);
        return key >= window.start && key <= window.end;
      }).length;
      break;
    case 'flashcards_reviewed':
      current = ctx.flashcards.filter((c) => {
        if (!c.lastReviewedAt) return false;
        const key = new Date(c.lastReviewedAt).toISOString().slice(0, 10);
        return key >= window.start && key <= window.end;
      }).length;
      break;
    case 'mastery_average': {
      const pool = goal.chapterIds.length
        ? ctx.chapters.filter((c) => goal.chapterIds.includes(c.id))
        : ctx.chapters.filter((c) => !goal.subjectIds.length || goal.subjectIds.includes(c.subjectId));
      current = pool.length ? pool.reduce((s, c) => s + c.mastery, 0) / pool.length : 0;
      break;
    }
  }

  const target = Math.max(0, goal.target);
  const ratio = target > 0 ? clamp01(current / target) : goal.manualDone ? 1 : 0;
  const remaining = Math.max(0, target - current);

  const daysTotal = Math.max(1, daysBetween(window.start, window.end) + 1);
  const elapsedRaw = daysBetween(window.start, today) + 1;
  const daysElapsed = clamp(elapsedRaw, 0, daysTotal);
  const daysRemaining = Math.max(0, daysTotal - daysElapsed);
  const expected = target * (daysElapsed / daysTotal);
  const requiredPerDay = daysRemaining > 0 ? remaining / daysRemaining : remaining;

  const done = goal.status === 'completed' || ratio >= 1;
  const health = goalHealth({ ratio, current, expected, done, daysRemaining, goal });

  return {
    goal,
    current,
    target,
    ratio,
    remaining,
    window,
    daysTotal,
    daysElapsed,
    daysRemaining,
    expected,
    requiredPerDay,
    health,
    done,
    currentLabel: formatByMetric(current, goal),
    targetLabel: formatByMetric(target, goal),
    remainingLabel: formatByMetric(remaining, goal),
  };
}

function matchesScope(goal: Goal, session: StudySession): boolean {
  if (goal.chapterIds.length) return !!session.chapterId && goal.chapterIds.includes(session.chapterId);
  if (goal.subjectIds.length) return !!session.subjectId && goal.subjectIds.includes(session.subjectId);
  return true;
}

/**
 * An answer only stores a `questionId`, so scope matching resolves
 * answer → question → chapter/subject.
 */
function matchesAnswerScope(goal: Goal, answer: Answer, index: Map<string, Question>): boolean {
  if (!goal.chapterIds.length && !goal.subjectIds.length) return true;
  const question = index.get(answer.questionId);
  if (!question) return false;
  if (goal.chapterIds.length) {
    return !!question.chapterId && goal.chapterIds.includes(question.chapterId);
  }
  return !!question.subjectId && goal.subjectIds.includes(question.subjectId);
}

function goalHealth(input: {
  ratio: number;
  current: number;
  expected: number;
  done: boolean;
  daysRemaining: number;
  goal: Goal;
}): Health {
  if (input.done) {
    return { state: 'completed', ratio: 1, message: 'Completed.' };
  }
  const pace = input.expected > 0 ? input.current / input.expected : 1;

  if (input.daysRemaining === 0) {
    return {
      state: 'critical',
      ratio: input.ratio,
      message: `Deadline reached at ${Math.round(input.ratio * 100)}%.`,
    };
  }
  if (pace >= 0.98) {
    return { state: 'on_track', ratio: clamp01(pace), message: 'On track.' };
  }
  if (pace >= 0.85) {
    return { state: 'slightly_behind', ratio: pace, message: 'Slightly behind the required pace.' };
  }
  if (pace >= 0.6) {
    return { state: 'at_risk', ratio: pace, message: 'At risk — the required daily pace is rising.' };
  }
  return { state: 'critical', ratio: pace, message: 'Critical — this needs a deliberate recovery plan.' };
}

/**
 * Goal cascading (§12): a monthly goal's chapters flow down into weekly work,
 * which flows into daily tasks. This returns the chapter ids a given scope
 * should be drawing from, so the planner and the weekly screen agree.
 */
export function cascadeChapterIds(goals: Goal[], scope: Goal['scope'], periodKey: string): string[] {
  const ids = new Set<string>();
  for (const goal of goals) {
    if (goal.scope !== scope || goal.periodKey !== periodKey) continue;
    if (goal.status !== 'active') continue;
    for (const id of goal.chapterIds) ids.add(id);
  }
  return [...ids];
}

/** Goals whose chapters include the given chapter — used to explain priority. */
export function goalsForChapter(goals: Goal[], chapterId: string): Goal[] {
  return goals.filter((g) => g.status === 'active' && g.chapterIds.includes(chapterId));
}

export function activeGoalsIn(goals: Goal[], scope: Goal['scope'], periodKey: string): Goal[] {
  return goals.filter((g) => g.scope === scope && g.periodKey === periodKey && g.status !== 'abandoned');
}
