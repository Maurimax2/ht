import { useMemo } from 'react';
import { todayKey, toMonthKey, toWeekKey } from '@/lib/date';
import {
  useActivePeriod,
  useAnswers,
  useBehaviour,
  useChapters,
  useDayReviews,
  useExams,
  useFlashcards,
  useGoals,
  useMistakes,
  useQuestions,
  useRevisions,
  useSessions,
  useSettings,
  useSubjects,
  usePlan,
} from './useData';
import { scoreCandidates, nextAction, type PlannerInput } from '@/domain/planner';
import { buildRoadmap, type RoadmapSummary } from '@/domain/roadmap';
import { computeGoalProgress, type GoalContext, type GoalProgress } from '@/domain/goals';
import { aggregate, focusedMinutesOf } from '@/domain/session';
import { buildCoachMessages, type CoachMessage } from '@/domain/coach';
import { computeStreaks, procrastinationReport } from '@/domain/analytics';
import { isChapterDone } from '@/domain/mastery';

/**
 * The Study Engine hook.
 *
 * This is the single place the UI asks "what is going on?". It gathers every
 * live collection once, runs the domain engines, and hands the result to the
 * dashboard, the planner screens and the coach. Keeping this in one hook means
 * the dashboard, the plan page and the next-action card can never disagree
 * about the numbers, because they all read the same computation.
 */
export interface StudyEngineResult {
  today: string;
  weekKey: string;
  monthKey: string;
  ready: boolean;

  focusedToday: number;
  plannedToday: number;
  efficiencyToday: number;
  sessionsToday: number;

  candidates: ReturnType<typeof scoreCandidates>;
  next: ReturnType<typeof nextAction>;

  roadmap?: RoadmapSummary;
  weeklyGoals: GoalProgress[];
  monthlyGoals: GoalProgress[];
  dailyGoals: GoalProgress[];
  longTermGoals: GoalProgress[];
  /** The focus-minutes weekly goal, if the student created one. */
  weeklyFocusGoal?: GoalProgress;

  dueRevisions: number;
  overdueRevisions: number;
  dueFlashcards: number;
  openMistakes: number;
  overdueChapters: ReturnType<typeof useChapters>;

  streaks: ReturnType<typeof computeStreaks>;
  coach: CoachMessage[];

  plannerInput: PlannerInput;
}

export function useStudyEngine(): StudyEngineResult {
  const settings = useSettings();
  const period = useActivePeriod();
  const subjects = useSubjects();
  const chapters = useChapters();
  const sessions = useSessions();
  const goals = useGoals();
  const revisions = useRevisions();
  const flashcards = useFlashcards();
  const questions = useQuestions();
  const answers = useAnswers();
  const mistakes = useMistakes();
  const exams = useExams();
  const behaviour = useBehaviour();
  const reviews = useDayReviews();

  const today = todayKey();
  const weekKey = toWeekKey(today, settings.firstDayOfWeek);
  const monthKey = toMonthKey(today);
  const plan = usePlan(today);

  return useMemo(() => {
    const plannerInput: PlannerInput = {
      today,
      settings,
      subjects,
      chapters,
      sessions,
      revisions,
      goals,
      exams,
      answers,
      questions,
      mistakes,
      flashcards,
      behaviour,
      availableMinutes: plan?.availableMinutes,
    };

    const candidates = scoreCandidates(plannerInput);
    const next = nextAction(plan, candidates);

    const todaysSessions = sessions.filter((s) => s.date === today);
    const todayAgg = aggregate(todaysSessions);

    const goalCtx: GoalContext = {
      sessions,
      chapters,
      answers,
      questions,
      revisions,
      flashcards,
      firstDayOfWeek: settings.firstDayOfWeek,
      today,
    };

    const progressFor = (scope: 'day' | 'week' | 'month' | 'longterm', key: string) =>
      goals
        .filter((g) => g.scope === scope && (scope === 'longterm' || g.periodKey === key))
        .filter((g) => g.status !== 'abandoned')
        .map((g) => computeGoalProgress(g, goalCtx))
        .sort((a, b) => Number(a.done) - Number(b.done) || b.goal.priority - a.goal.priority);

    const weeklyGoals = progressFor('week', weekKey);
    const monthlyGoals = progressFor('month', monthKey);
    const dailyGoals = progressFor('day', today);
    const longTermGoals = progressFor('longterm', 'longterm');

    const roadmap = period
      ? buildRoadmap({ period, subjects, chapters, sessions, goals, today })
      : undefined;

    const pendingRevisions = revisions.filter((r) => !r.completedAt);
    const dueRevisions = pendingRevisions.filter((r) => r.dueDate <= today).length;
    const overdueRevisions = pendingRevisions.filter((r) => r.dueDate < today).length;
    const dueFlashcards = flashcards.filter((c) => !c.suspended && c.dueDate <= today).length;
    const openMistakes = mistakes.filter((m) => !m.resolved).length;

    const overdueChapters = chapters.filter(
      (c) => !c.archived && !isChapterDone(c) && c.targetDate && c.targetDate < today,
    );

    const streaks = computeStreaks(sessions, settings, today);
    const procrastination = procrastinationReport({ behaviour, sessions, chapters, subjects, settings });

    // The most neglected subject that actually has material in it.
    const neglected = subjects
      .filter((s) => !s.archived && chapters.some((c) => c.subjectId === s.id))
      .map((subject) => {
        const dates = sessions.filter((s) => s.subjectId === subject.id).map((s) => s.date).sort();
        const last = dates[dates.length - 1];
        const days = last
          ? Math.round((new Date(today).getTime() - new Date(last).getTime()) / 86_400_000)
          : 999;
        return { subject, days };
      })
      .sort((a, b) => b.days - a.days)[0];

    const coach = buildCoachMessages({
      settings,
      today,
      focusedToday: todayAgg.focusedMinutes,
      plannedToday: plan?.tasks.reduce((s, t) => s + t.minutes, 0) ?? settings.dailyTargetMinutes,
      sessionsToday: todaysSessions,
      weeklyGoal: weeklyGoals.find((g) => g.goal.metric === 'focus_minutes'),
      monthlyGoals,
      roadmap,
      dueRevisions,
      overdueRevisions,
      overdueChapters,
      postponedChapters: procrastination.mostPostponedChapters,
      neglectedSubject: neglected && neglected.days < 900 ? neglected : undefined,
      streaks,
      emergencyConversion: {
        started: procrastination.emergencyStarted,
        continued: procrastination.emergencyContinued,
      },
    });

    return {
      today,
      weekKey,
      monthKey,
      ready: true,
      focusedToday: todayAgg.focusedMinutes,
      plannedToday: plan?.tasks.reduce((s, t) => s + t.minutes, 0) ?? 0,
      efficiencyToday: todayAgg.efficiency,
      sessionsToday: todayAgg.sessions,
      candidates,
      next,
      roadmap,
      weeklyGoals,
      monthlyGoals,
      dailyGoals,
      longTermGoals,
      weeklyFocusGoal: weeklyGoals.find((g) => g.goal.metric === 'focus_minutes'),
      dueRevisions,
      overdueRevisions,
      dueFlashcards,
      openMistakes,
      overdueChapters,
      streaks,
      coach,
      plannerInput,
    };
  }, [
    settings,
    period,
    subjects,
    chapters,
    sessions,
    goals,
    revisions,
    flashcards,
    questions,
    answers,
    mistakes,
    exams,
    behaviour,
    reviews,
    plan,
    today,
    weekKey,
    monthKey,
  ]);
}

/** Focused minutes for an arbitrary day — used by the calendar and reviews. */
export function focusedOn(sessions: ReturnType<typeof useSessions>, date: string): number {
  return focusedMinutesOf(sessions.filter((s) => s.date === date));
}
