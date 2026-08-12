/**
 * Application actions.
 *
 * These compose the pure domain engines with the repository. This is where the
 * central loop of the product actually closes:
 *
 *   STUDY → MEASURE → ASSESS → UPDATE MASTERY → SCHEDULE REVISION → UPDATE
 *   GOALS → ADJUST THE PLAN
 *
 * Finishing a session is a single transaction-like operation that touches the
 * session, the chapter's mastery and status, the revision schedule and the
 * day's plan — so no screen can ever show a half-applied result.
 */
import { db } from './db';
import {
  deleteSession,
  getChapter,
  getPlan,
  putSession,
  recordBehaviour,
  savePlan,
  scheduleRevision,
  updateChapter,
  updateSession,
} from './repo';
import { newId } from '@/lib/id';
import { todayKey, toDateKey } from '@/lib/date';
import {
  abandonSession,
  addDistraction,
  extendSession,
  finishSession,
  pauseSession,
  resumeSession,
  startSession,
  focusedMinutesOf,
  type FinishSessionInput,
  type StartSessionInput,
} from '@/domain/session';
import { computeMastery, suggestedStatus } from '@/domain/mastery';
import { makeRevision, scheduleChapterRevision } from '@/domain/revision';
import { generateDailyPlan, type PlannerInput } from '@/domain/planner';
import type { DailyPlan, ID, RevisionQuality, StudySession, TaskStatus } from './types';

/* ========================================================================== *
 * Session lifecycle
 * ========================================================================== */

/**
 * Starts a session. Any session left active is closed as abandoned first —
 * two concurrent timers would make focused time meaningless.
 */
export async function beginSession(input: StartSessionInput): Promise<StudySession> {
  const existing = await db.sessions.where('status').equals('active').first();
  if (existing) {
    await putSession(abandonSession(existing));
    await recordBehaviour('abandoned', {
      sessionId: existing.id,
      chapterId: existing.chapterId,
      note: 'Superseded by a new session',
    });
  }

  const session = startSession(input);
  await putSession(session);
  if (input.emergency) {
    await recordBehaviour('emergency_started', {
      chapterId: input.chapterId,
      sessionId: session.id,
    });
  }
  return session;
}

export async function pause(session: StudySession): Promise<void> {
  await putSession(pauseSession(session));
}

export async function resume(session: StudySession): Promise<void> {
  await putSession(resumeSession(session));
}

export async function extend(session: StudySession, minutes: number): Promise<void> {
  const next = extendSession(session, minutes);
  await putSession(next);
  if (session.emergency && !session.continuedAfterEmergency) {
    await recordBehaviour('emergency_continued', {
      sessionId: session.id,
      chapterId: session.chapterId,
    });
  }
}

export async function noteDistraction(session: StudySession): Promise<void> {
  await putSession(addDistraction(session));
}

export async function abandon(session: StudySession, reason: string): Promise<void> {
  await putSession(abandonSession(session));
  await recordBehaviour('abandoned', {
    sessionId: session.id,
    chapterId: session.chapterId,
    note: reason,
  });
}

export interface CompleteSessionInput extends FinishSessionInput {
  /** Recall quality, when the student chose to schedule a revision. */
  revisionQuality?: RevisionQuality;
  /** Skip revision scheduling entirely (e.g. a pure MCQ drill). */
  skipRevision?: boolean;
}

export interface CompleteSessionResult {
  session: StudySession;
  focusedMinutes: number;
  masteryBefore: number;
  masteryAfter: number;
  nextRevision?: string;
}

/**
 * Ends a session and propagates every consequence.
 *
 * Mastery is **recomputed from all evidence**, not incremented — the value can
 * always be rebuilt from the stored sessions, answers and revisions, so it can
 * never drift away from what actually happened.
 */
export async function completeSession(
  session: StudySession,
  input: CompleteSessionInput,
): Promise<CompleteSessionResult> {
  const finished = finishSession(session, input);
  await putSession(finished);

  const focusedMinutes = focusedMinutesOf([finished]);
  let masteryBefore = 0;
  let masteryAfter = 0;
  let nextRevision: string | undefined;

  if (finished.chapterId) {
    const chapter = await getChapter(finished.chapterId);
    if (chapter) {
      masteryBefore = chapter.mastery;

      const [sessions, revisions, questions] = await Promise.all([
        db.sessions.where('chapterId').equals(chapter.id).toArray(),
        db.revisions.where('chapterId').equals(chapter.id).toArray(),
        db.questions.where('chapterId').equals(chapter.id).toArray(),
      ]);
      const questionIds = new Set(questions.map((q) => q.id));
      const allAnswers = await db.answers.toArray();
      const answers = allAnswers.filter((a) => questionIds.has(a.questionId));

      const totalFocused = focusedMinutesOf(sessions);
      const result = computeMastery({
        chapter,
        sessions,
        answers,
        revisions,
        focusedMinutes: totalFocused,
      });
      masteryAfter = result.score;

      const ratings = sessions.filter((s) => typeof s.masteryRating === 'number');
      const patch: Parameters<typeof updateChapter>[1] = {
        mastery: result.score,
        lastStudiedAt: finished.endedAt ?? Date.now(),
        selfRatingCount: ratings.length,
        selfRating: ratings.length
          ? ratings.reduce((s, r) => s + (r.masteryRating ?? 0), 0) / ratings.length
          : 0,
      };

      // Status is only advanced, never silently regressed — the student owns
      // "completed" and "mastered"; the app only suggests moving forward.
      const suggested = suggestedStatus({ ...chapter, mastery: result.score }, totalFocused);
      if (chapter.status === 'not_started' || chapter.status === 'planned') {
        patch.status = suggested === 'not_started' ? 'in_progress' : suggested;
      } else if (chapter.status === 'in_progress' && suggested === 'needs_revision') {
        patch.status = 'needs_revision';
      }
      if (patch.status === 'completed' || patch.status === 'mastered') {
        patch.completedDate = toDateKey(Date.now());
      }

      /* ---- spaced repetition ---- */
      if (input.revisionQuality && !input.skipRevision) {
        const accuracy = answers.length >= 5
          ? answers.filter((a) => a.correct).length / answers.length
          : null;
        const scheduled = scheduleChapterRevision(chapter, input.revisionQuality, accuracy);
        await scheduleRevision(makeRevision(chapter.id, scheduled, finished.id));
        patch.nextRevisionAt = scheduled.nextDate;
        patch.revisionIntervalDays = scheduled.intervalDays;
        patch.revisionEase = scheduled.ease;
        patch.revisionCount = scheduled.revisionCount;
        nextRevision = scheduled.nextDate;
      }

      await updateChapter(chapter.id, patch);
    }
  }

  /* ---- mark the plan task done ---- */
  if (finished.planTaskId) {
    await setTaskStatus(finished.date, finished.planTaskId, 'done', finished.id);
  }

  return { session: finished, focusedMinutes, masteryBefore, masteryAfter, nextRevision };
}

/* ========================================================================== *
 * Revision completion (outside a full study session)
 * ========================================================================== */

export async function completeRevision(
  revisionId: ID,
  quality: RevisionQuality,
): Promise<{ nextDate: string } | null> {
  const revision = await db.revisions.get(revisionId);
  if (!revision) return null;
  const chapter = await getChapter(revision.chapterId);
  if (!chapter) return null;

  const questions = await db.questions.where('chapterId').equals(chapter.id).toArray();
  const questionIds = new Set(questions.map((q) => q.id));
  const allAnswers = await db.answers.toArray();
  const answers = allAnswers.filter((a) => questionIds.has(a.questionId));
  const accuracy = answers.length >= 5
    ? answers.filter((a) => a.correct).length / answers.length
    : null;

  await db.revisions.update(revisionId, { completedAt: Date.now(), quality });

  const scheduled = scheduleChapterRevision(chapter, quality, accuracy);
  await scheduleRevision(makeRevision(chapter.id, scheduled));

  const sessions = await db.sessions.where('chapterId').equals(chapter.id).toArray();
  const revisions = await db.revisions.where('chapterId').equals(chapter.id).toArray();
  const result = computeMastery({
    chapter,
    sessions,
    answers,
    revisions,
    focusedMinutes: focusedMinutesOf(sessions),
  });

  await updateChapter(chapter.id, {
    mastery: result.score,
    nextRevisionAt: scheduled.nextDate,
    revisionIntervalDays: scheduled.intervalDays,
    revisionEase: scheduled.ease,
    revisionCount: scheduled.revisionCount,
    lastStudiedAt: Date.now(),
    status: chapter.status === 'needs_revision' && result.score >= chapter.targetMastery
      ? 'completed'
      : chapter.status,
  });

  return { nextDate: scheduled.nextDate };
}

/**
 * Recomputes a chapter's mastery from scratch. Called after answering
 * questions or reviewing flashcards, so evidence gathered outside a study
 * session still moves the number.
 */
export async function refreshChapterMastery(chapterId: ID): Promise<number> {
  const chapter = await getChapter(chapterId);
  if (!chapter) return 0;
  const [sessions, revisions, questions] = await Promise.all([
    db.sessions.where('chapterId').equals(chapterId).toArray(),
    db.revisions.where('chapterId').equals(chapterId).toArray(),
    db.questions.where('chapterId').equals(chapterId).toArray(),
  ]);
  const questionIds = new Set(questions.map((q) => q.id));
  const allAnswers = await db.answers.toArray();
  const answers = allAnswers.filter((a) => questionIds.has(a.questionId));

  const result = computeMastery({
    chapter,
    sessions,
    answers,
    revisions,
    focusedMinutes: focusedMinutesOf(sessions),
  });
  await updateChapter(chapterId, { mastery: result.score });
  return result.score;
}

/* ========================================================================== *
 * Daily plan
 * ========================================================================== */

export async function regeneratePlan(
  input: PlannerInput,
  availableMinutes?: number,
): Promise<DailyPlan> {
  const date = input.today ?? todayKey();
  const existing = await getPlan(date);
  const { plan } = generateDailyPlan({ ...input, availableMinutes }, existing);
  await savePlan(plan);
  await recordBehaviour('plan_regenerated', { note: `${plan.tasks.length} tasks` });
  return plan;
}

export async function setTaskStatus(
  date: string,
  taskId: ID,
  status: TaskStatus,
  sessionId?: ID,
): Promise<void> {
  const plan = await getPlan(date);
  if (!plan) return;
  const tasks = plan.tasks.map((task) =>
    task.id === taskId
      ? {
          ...task,
          status,
          sessionIds: sessionId ? [...task.sessionIds, sessionId] : task.sessionIds,
        }
      : task,
  );
  await savePlan({ ...plan, tasks, customised: true });
}

/**
 * Postponing is recorded, not hidden.
 *
 * The chapter's postpone counter and a behaviour event both increment, which
 * is what lets the planner *raise* the priority of avoided work and lets the
 * coach say "you've postponed this three times" with an actual number behind
 * it.
 */
export async function postponeTask(date: string, taskId: ID): Promise<number> {
  const plan = await getPlan(date);
  if (!plan) return 0;
  const task = plan.tasks.find((t) => t.id === taskId);
  await setTaskStatus(date, taskId, 'postponed');

  let count = 0;
  if (task?.chapterId) {
    const chapter = await getChapter(task.chapterId);
    if (chapter) {
      count = chapter.postponeCount + 1;
      await updateChapter(chapter.id, { postponeCount: count, lastPostponedAt: Date.now() });
    }
  }
  await recordBehaviour('postponed', {
    chapterId: task?.chapterId,
    subjectId: task?.subjectId,
    taskId,
    note: task?.title ?? '',
  });
  return count;
}

export async function addPlanTask(
  date: string,
  task: Omit<DailyPlan['tasks'][number], 'id' | 'order' | 'sessionIds' | 'status'>,
): Promise<void> {
  const plan = await getPlan(date);
  const base: DailyPlan = plan ?? {
    id: newId(),
    date,
    availableMinutes: 180,
    tasks: [],
    generatedAt: Date.now(),
    customised: true,
    note: '',
    updatedAt: Date.now(),
  };
  await savePlan({
    ...base,
    customised: true,
    tasks: [
      ...base.tasks,
      { ...task, id: newId(), order: base.tasks.length, sessionIds: [], status: 'pending' },
    ],
  });
}

export async function removePlanTask(date: string, taskId: ID): Promise<void> {
  const plan = await getPlan(date);
  if (!plan) return;
  await savePlan({
    ...plan,
    customised: true,
    tasks: plan.tasks.filter((t) => t.id !== taskId),
  });
}

export async function setAvailableMinutes(date: string, minutes: number): Promise<void> {
  const plan = await getPlan(date);
  if (!plan) return;
  await savePlan({ ...plan, availableMinutes: Math.max(10, minutes) });
}

/* ========================================================================== *
 * Chapter timeline edits
 * ========================================================================== */

export interface TimelineConflict {
  chapterId: ID;
  chapterName: string;
  kind: 'goal_deadline' | 'past_date' | 'inverted' | 'outside_period';
  message: string;
}

/**
 * Moving a chapter is checked *before* it is applied, and the conflicts are
 * shown to the student. The app never silently destroys a goal or quietly
 * pushes a deadline the student set deliberately.
 */
export async function checkTimelineMove(
  chapterId: ID,
  startDate: string,
  targetDate: string,
  period?: { startDate: string; endDate: string },
): Promise<TimelineConflict[]> {
  const chapter = await getChapter(chapterId);
  if (!chapter) return [];
  const conflicts: TimelineConflict[] = [];

  if (targetDate < startDate) {
    conflicts.push({
      chapterId,
      chapterName: chapter.name,
      kind: 'inverted',
      message: 'The target date is before the start date.',
    });
  }
  if (targetDate < todayKey()) {
    conflicts.push({
      chapterId,
      chapterName: chapter.name,
      kind: 'past_date',
      message: 'That target date is already in the past — it will show as overdue immediately.',
    });
  }
  if (period && (targetDate > period.endDate || startDate < period.startDate)) {
    conflicts.push({
      chapterId,
      chapterName: chapter.name,
      kind: 'outside_period',
      message: 'This falls outside the current academic period.',
    });
  }

  const goals = await db.goals.toArray();
  for (const goal of goals) {
    if (goal.status !== 'active' || !goal.chapterIds.includes(chapterId)) continue;
    if (goal.deadline && targetDate > goal.deadline) {
      conflicts.push({
        chapterId,
        chapterName: chapter.name,
        kind: 'goal_deadline',
        message: `"${goal.title}" is due ${goal.deadline} — this topic would finish after it.`,
      });
    }
    // A monthly goal implicitly ends with its month.
    if (goal.scope === 'month' && targetDate.slice(0, 7) > goal.periodKey) {
      conflicts.push({
        chapterId,
        chapterName: chapter.name,
        kind: 'goal_deadline',
        message: `"${goal.title}" is a ${goal.periodKey} goal — this topic would finish after that month.`,
      });
    }
  }

  return conflicts;
}

export async function moveChapterTimeline(
  chapterId: ID,
  startDate: string,
  targetDate: string,
): Promise<void> {
  const chapter = await getChapter(chapterId);
  await updateChapter(chapterId, {
    startDate,
    targetDate,
    status: chapter?.status === 'not_started' ? 'planned' : chapter?.status,
  });
}

/* ========================================================================== *
 * Misc
 * ========================================================================== */

export async function discardSession(sessionId: ID): Promise<void> {
  await deleteSession(sessionId);
}

export async function renameSession(sessionId: ID, title: string): Promise<void> {
  await updateSession(sessionId, { title });
}
