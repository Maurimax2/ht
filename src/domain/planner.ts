/**
 * ============================================================================
 * THE STUDY PLANNER
 * ============================================================================
 *
 * This module answers the only question that matters when the app is opened:
 * **"what should I study right now?"** — deterministically, with a stated
 * reason. There is no randomness and no AI. Every recommendation can be
 * explained back to the student, which is why each candidate carries a
 * `reasons` array built from the same terms that produced its score.
 *
 * ---------------------------------------------------------------------------
 * THE SCORING MODEL
 * ---------------------------------------------------------------------------
 *
 * Each *candidate* is a piece of work: a chapter to study, a revision that is
 * due, a mistake set to review, or a flashcard backlog. Every candidate gets a
 * score built from independent, normalised terms in the range 0–1, each
 * multiplied by a weight. Weights are then modulated by the student's
 * strictness setting.
 *
 *   score =  W_deadline   · deadlineUrgency      // how close the target date is
 *          + W_importance · importance           // subject × chapter importance
 *          + W_weakness   · masteryGap           // target mastery − current
 *          + W_revision   · revisionUrgency      // days overdue for revision
 *          + W_goal       · goalRelevance        // named in an active goal
 *          + W_overdue    · overdue              // past its target date
 *          + W_exam       · examRelevance        // an exam covers this soon
 *          + W_neglect    · neglect              // days since last touched
 *          + W_procrast   · procrastination      // repeatedly postponed
 *          + W_difficulty · difficultyBoost      // hard topics need early starts
 *          − P_recent     · recency              // studied very recently
 *          − P_done       · completion           // already at target mastery
 *
 * ### Why each term exists
 *
 * - **deadlineUrgency** is *work-aware*, not merely calendar-aware. It compares
 *   the hours still needed against the days still available, so a chapter with
 *   10 hours left and 3 days scores far above one with 1 hour left and 3 days.
 *   This is what stops the planner recommending easy, nearly-finished work
 *   while a large chapter quietly runs out of runway.
 *
 * - **masteryGap** implements "study what you are weak at". It uses the
 *   chapter's own target, so a chapter the student only needs to pass does not
 *   compete with one they intend to master.
 *
 * - **revisionUrgency** exists because retention decays. An overdue revision
 *   beats new material: relearning something half-forgotten is cheaper than
 *   learning something new and then forgetting the first thing.
 *
 * - **neglect** is the anti-tunnel-vision term. Without it the planner would
 *   keep recommending the same subject for a fortnight because it is behind,
 *   and everything else would rot.
 *
 * - **procrastination** deliberately *raises* the score of avoided work. The
 *   naive design lets a postponed chapter sink; this system pushes it back up,
 *   because avoidance is exactly the behaviour the app exists to break.
 *
 * - **recency penalty** prevents the same chapter being recommended three
 *   times in one afternoon, without banning it outright.
 *
 * ### Subject spacing
 *
 * After scoring, the day's tasks are assembled with a light diversity rule: the
 * primary task is the top candidate, and secondary tasks avoid repeating the
 * same subject unless nothing else is available. Interleaving beats blocking
 * for long-term retention, and it also stops a bad day being a bad day in a
 * single subject.
 *
 * ### Session length
 *
 * Length is not a constant. `preferredSessionLength` reads the student's own
 * history: the median focused duration of their *successfully completed*
 * sessions, snapped to a familiar preset. A student who reliably finishes 45
 * minutes and abandons 2-hour blocks gets offered 45.
 */
import type {
  Answer,
  BehaviourEvent,
  Chapter,
  DailyPlan,
  DateKey,
  Exam,
  Flashcard,
  Goal,
  ID,
  Mistake,
  PlanTask,
  Question,
  Revision,
  SessionType,
  Settings,
  StudySession,
  Subject,
} from '@/db/types';
import { addDaysKey, daysBetween, toDateKey, todayKey, toWeekKey, toMonthKey } from '@/lib/date';
import { clamp, clamp01 } from '@/lib/format';
import { newId } from '@/lib/id';
import { focusByChapter, focusedMinutesOf } from './session';
import { isChapterDone, isStudiable } from './mastery';
import { overdueDays } from './revision';

/* -------------------------------------------------------------------------- *
 * Weights
 * -------------------------------------------------------------------------- */

export interface PlannerWeights {
  deadline: number;
  importance: number;
  weakness: number;
  revision: number;
  goal: number;
  overdue: number;
  exam: number;
  neglect: number;
  procrastination: number;
  difficulty: number;
  recencyPenalty: number;
  completionPenalty: number;
}

export const BASE_WEIGHTS: PlannerWeights = {
  deadline: 2.6,
  importance: 1.2,
  weakness: 1.8,
  revision: 2.4,
  goal: 1.4,
  overdue: 2.2,
  exam: 2.0,
  neglect: 1.0,
  procrastination: 1.3,
  difficulty: 0.5,
  recencyPenalty: 1.6,
  completionPenalty: 3.0,
};

/**
 * Strictness reshapes priorities rather than just changing the tone of copy.
 * "Strict" leans harder on deadlines, overdue work and avoided topics;
 * "gentle" softens those and gives more room to genuine weakness.
 */
export function weightsFor(strictness: Settings['strictness']): PlannerWeights {
  if (strictness === 'strict') {
    return {
      ...BASE_WEIGHTS,
      deadline: 3.2,
      overdue: 3.0,
      procrastination: 2.0,
      revision: 2.8,
      recencyPenalty: 1.2,
    };
  }
  if (strictness === 'gentle') {
    return {
      ...BASE_WEIGHTS,
      deadline: 2.0,
      overdue: 1.5,
      procrastination: 0.8,
      weakness: 2.0,
      recencyPenalty: 2.0,
    };
  }
  return BASE_WEIGHTS;
}

/* -------------------------------------------------------------------------- *
 * Candidates
 * -------------------------------------------------------------------------- */

export type CandidateKind = 'chapter' | 'revision' | 'mistakes' | 'flashcards';

export interface Candidate {
  id: ID;
  kind: CandidateKind;
  chapterId?: ID;
  subjectId?: ID;
  title: string;
  subtitle: string;
  sessionType: SessionType;
  minutes: number;
  score: number;
  reasons: string[];
  /** Individual scored terms, for the "why this?" explainer. */
  terms: Array<{ label: string; value: number; weighted: number }>;
}

export interface PlannerInput {
  today?: DateKey;
  settings: Settings;
  subjects: Subject[];
  chapters: Chapter[];
  sessions: StudySession[];
  revisions: Revision[];
  goals: Goal[];
  exams: Exam[];
  answers: Answer[];
  questions: Question[];
  mistakes: Mistake[];
  flashcards: Flashcard[];
  behaviour: BehaviourEvent[];
  /** Overrides the daily target for today ("I only have 2 hours"). */
  availableMinutes?: number;
}

/* -------------------------------------------------------------------------- *
 * Scoring
 * -------------------------------------------------------------------------- */

export function scoreCandidates(input: PlannerInput): Candidate[] {
  const today = input.today ?? todayKey();
  const weights = weightsFor(input.settings.strictness);
  const subjectsById = new Map(input.subjects.map((s) => [s.id, s]));
  const focusByChapterId = focusByChapter(input.sessions);
  const questionsById = new Map(input.questions.map((q) => [q.id, q]));

  const activeGoalChapterIds = new Set<ID>();
  const weekKey = toWeekKey(today, input.settings.firstDayOfWeek);
  const monthKey = toMonthKey(today);
  for (const goal of input.goals) {
    if (goal.status !== 'active') continue;
    const relevant =
      goal.scope === 'longterm' ||
      (goal.scope === 'week' && goal.periodKey === weekKey) ||
      (goal.scope === 'month' && goal.periodKey === monthKey) ||
      (goal.scope === 'day' && goal.periodKey === today);
    if (relevant) for (const id of goal.chapterIds) activeGoalChapterIds.add(id);
  }

  const candidates: Candidate[] = [];

  /* ---------------------------- chapters -------------------------------- */
  for (const chapter of input.chapters) {
    // Sections are containers, not study work — never recommend them.
    if (!isStudiable(chapter)) continue;
    const subject = subjectsById.get(chapter.subjectId);
    const focused = focusByChapterId.get(chapter.id) ?? 0;
    const terms: Array<{ label: string; value: number; weighted: number }> = [];
    const reasons: string[] = [];
    let score = 0;

    const add = (label: string, value: number, weight: number, reason?: string) => {
      const v = clamp01(value);
      if (v <= 0) return;
      const weighted = v * weight;
      score += weighted;
      terms.push({ label, value: v, weighted });
      if (reason && v >= 0.45) reasons.push(reason);
    };

    /* deadline urgency — work-aware */
    if (chapter.targetDate && !isChapterDone(chapter)) {
      const daysLeft = daysBetween(today, chapter.targetDate);
      const remainingMinutes = Math.max(0, chapter.estimatedHours * 60 - focused);
      if (daysLeft >= 0) {
        // Required minutes/day vs a comfortable 90 min/day allocation.
        const requiredPerDay = remainingMinutes / Math.max(1, daysLeft + 1);
        const pressure = requiredPerDay / 90;
        add(
          'Deadline pressure',
          pressure,
          weights.deadline,
          daysLeft <= 3 ? 'Deadline in days' : 'Deadline approaching',
        );
      }
    }

    /* overdue */
    if (chapter.targetDate && !isChapterDone(chapter)) {
      const late = -daysBetween(today, chapter.targetDate);
      if (late > 0) add('Overdue', late / 10, weights.overdue, 'Past its target date');
    }

    /* importance */
    const importance = ((subject?.importance ?? 3) / 5) * 0.5 + (chapter.importance / 5) * 0.5;
    add('Importance', importance, weights.importance, importance > 0.75 ? 'High priority' : undefined);

    /* weakness */
    const gap = (chapter.targetMastery - chapter.mastery) / 100;
    add('Mastery gap', gap, weights.weakness, gap > 0.5 ? 'Weak topic' : undefined);

    /* goal relevance */
    if (activeGoalChapterIds.has(chapter.id)) {
      add('Named in a goal', 1, weights.goal, 'Part of an active goal');
    }

    /* exam relevance */
    const examPressure = examPressureFor(chapter, input.exams, today);
    add('Exam coverage', examPressure, weights.exam, examPressure > 0.4 ? 'Covered by an upcoming exam' : undefined);

    /* neglect */
    const daysSince = chapter.lastStudiedAt
      ? Math.floor((Date.now() - chapter.lastStudiedAt) / 86_400_000)
      : null;
    if (daysSince !== null && daysSince > 3) {
      add('Neglected', (daysSince - 3) / 21, weights.neglect, daysSince > 14 ? 'Neglected for weeks' : undefined);
    } else if (daysSince === null && chapter.status !== 'not_started') {
      add('Never studied', 0.4, weights.neglect);
    }

    /* procrastination — avoided work is pushed up, not down */
    if (chapter.postponeCount > 0) {
      add(
        'Repeatedly postponed',
        chapter.postponeCount / 4,
        weights.procrastination,
        chapter.postponeCount >= 3
          ? `Postponed ${chapter.postponeCount} times`
          : 'Previously postponed',
      );
    }

    /* difficulty — hard material deserves an early, deliberate start */
    add('Difficulty', (chapter.difficulty / 5) * 0.6, weights.difficulty);

    /* penalties */
    if (chapter.lastStudiedAt) {
      const hoursSince = (Date.now() - chapter.lastStudiedAt) / 3_600_000;
      if (hoursSince < 24) {
        const recency = 1 - hoursSince / 24;
        score -= recency * weights.recencyPenalty;
        terms.push({ label: 'Studied recently', value: recency, weighted: -recency * weights.recencyPenalty });
      }
    }
    if (isChapterDone(chapter)) {
      score -= weights.completionPenalty;
      terms.push({ label: 'Already complete', value: 1, weighted: -weights.completionPenalty });
    }

    if (score <= 0) continue;

    candidates.push({
      id: `chapter:${chapter.id}`,
      kind: 'chapter',
      chapterId: chapter.id,
      subjectId: chapter.subjectId,
      title: chapter.name,
      subtitle: subject?.name ?? 'Unassigned',
      sessionType: chapter.status === 'needs_revision' ? 'revision' : 'deep_study',
      minutes: preferredSessionLength(input.sessions, input.settings),
      score,
      reasons: dedupe(reasons).slice(0, 4),
      terms: terms.sort((a, b) => Math.abs(b.weighted) - Math.abs(a.weighted)),
    });
  }

  /* ---------------------------- revisions -------------------------------- */
  const chaptersById = new Map(input.chapters.map((c) => [c.id, c]));
  for (const revision of input.revisions) {
    if (revision.completedAt) continue;
    if (revision.dueDate > today) continue;
    const chapter = chaptersById.get(revision.chapterId);
    if (!chapter || !isStudiable(chapter)) continue;
    const subject = subjectsById.get(chapter.subjectId);
    const late = overdueDays(revision, today);

    // A due revision starts from a solid base and climbs with lateness: the
    // whole point of spaced repetition is that the schedule is obeyed.
    const urgency = clamp01(0.55 + late / 12);
    const importanceTerm = ((subject?.importance ?? 3) / 5) * weights.importance * 0.5;
    const score = urgency * weights.revision + importanceTerm;

    candidates.push({
      id: `revision:${revision.id}`,
      kind: 'revision',
      chapterId: chapter.id,
      subjectId: chapter.subjectId,
      title: chapter.name,
      subtitle: `${subject?.name ?? 'Revision'} · revision`,
      sessionType: 'revision',
      minutes: Math.max(15, Math.round(preferredSessionLength(input.sessions, input.settings) * 0.5)),
      score,
      reasons: dedupe([
        late > 0 ? `Revision ${late} day${late === 1 ? '' : 's'} overdue` : 'Revision due today',
        chapter.mastery < chapter.targetMastery ? 'Below target mastery' : '',
      ]).filter(Boolean),
      terms: [
        { label: 'Revision urgency', value: urgency, weighted: urgency * weights.revision },
        { label: 'Importance', value: (subject?.importance ?? 3) / 5, weighted: importanceTerm },
      ],
    });
  }

  /* ---------------------------- mistake bank ------------------------------ */
  const openMistakes = input.mistakes.filter((m) => !m.resolved);
  if (openMistakes.length >= 5) {
    const bySubject = new Map<string, number>();
    for (const m of openMistakes) {
      const question = questionsById.get(m.questionId);
      const subjectId = m.subjectId ?? question?.subjectId;
      if (subjectId) bySubject.set(subjectId, (bySubject.get(subjectId) ?? 0) + 1);
    }
    const [topSubjectId, count] = [...bySubject.entries()].sort((a, b) => b[1] - a[1])[0] ?? [
      undefined,
      openMistakes.length,
    ];
    const subject = topSubjectId ? subjectsById.get(topSubjectId) : undefined;
    const urgency = clamp01(openMistakes.length / 30);
    candidates.push({
      id: 'mistakes:open',
      kind: 'mistakes',
      subjectId: topSubjectId,
      title: 'Review your mistakes',
      subtitle: subject ? `${count} unresolved in ${subject.name}` : `${openMistakes.length} unresolved`,
      sessionType: 'mcq',
      minutes: 20,
      score: 1.2 + urgency * 1.6,
      reasons: [`${openMistakes.length} questions you got wrong are unresolved`],
      terms: [{ label: 'Open mistakes', value: urgency, weighted: urgency * 1.6 }],
    });
  }

  /* ---------------------------- flashcards -------------------------------- */
  const dueCards = input.flashcards.filter((c) => !c.suspended && c.dueDate <= today);
  if (dueCards.length > 0) {
    const urgency = clamp01(dueCards.length / 50);
    candidates.push({
      id: 'flashcards:due',
      kind: 'flashcards',
      title: 'Flashcards due',
      subtitle: `${dueCards.length} card${dueCards.length === 1 ? '' : 's'} ready`,
      sessionType: 'flashcards',
      minutes: clamp(Math.round(dueCards.length * 0.4), 10, 30),
      score: 0.9 + urgency * 1.8,
      reasons: [`${dueCards.length} cards are due today`],
      terms: [{ label: 'Cards due', value: urgency, weighted: urgency * 1.8 }],
    });
  }

  return candidates.sort((a, b) => b.score - a.score);
}

function examPressureFor(chapter: Chapter, exams: Exam[], today: DateKey): number {
  let best = 0;
  for (const exam of exams) {
    if (exam.archived) continue;
    const covered =
      exam.chapterIds.includes(chapter.id) || exam.subjectIds.includes(chapter.subjectId);
    if (!covered) continue;
    const days = daysBetween(today, exam.date);
    if (days < 0) continue;
    // 0 days out => 1.0, 30 days out => ~0.2, beyond 45 days => negligible.
    const pressure = clamp01((45 - days) / 45) * (0.6 + (exam.importance / 5) * 0.4);
    best = Math.max(best, pressure);
  }
  return best;
}

function dedupe(values: string[]): string[] {
  return [...new Set(values.filter(Boolean))];
}

/* -------------------------------------------------------------------------- *
 * Personal pattern learning (§51)
 * -------------------------------------------------------------------------- */

/**
 * The session length this student actually completes, rather than the length
 * they aspire to. Uses the median focused duration of completed sessions so a
 * single marathon does not skew it, then snaps to the nearest offered preset.
 */
export function preferredSessionLength(sessions: StudySession[], settings: Settings): number {
  const completed = sessions
    .filter((s) => s.status === 'completed' && s.completion !== 'not_completed')
    .slice(-40);
  if (completed.length < 4) return settings.defaultSessionMinutes;

  const durations = completed
    .map((s) => focusedMinutesOf([s]))
    .filter((m) => m >= 5)
    .sort((a, b) => a - b);
  if (!durations.length) return settings.defaultSessionMinutes;

  const median = durations[Math.floor(durations.length / 2)];
  const presets = settings.sessionPresets.length ? settings.sessionPresets : [25, 45, 60, 90];
  return presets.reduce((best, p) => (Math.abs(p - median) < Math.abs(best - median) ? p : best), presets[0]);
}

/** The hour range in which this student historically focuses best. */
export function productiveHours(sessions: StudySession[]): Array<{ hour: number; minutes: number }> {
  const buckets = new Array(24).fill(0) as number[];
  for (const session of sessions) {
    for (const segment of session.segments) {
      const end = segment.end ?? session.endedAt;
      if (!end) continue;
      let cursor = segment.start;
      // Split the segment across hour boundaries so a 90-minute block is
      // attributed to every hour it actually spanned.
      let guard = 0;
      while (cursor < end && guard < 48) {
        const d = new Date(cursor);
        const hourEnd = new Date(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours() + 1).getTime();
        const slice = Math.min(end, hourEnd) - cursor;
        buckets[d.getHours()] += slice / 60_000;
        cursor = Math.min(end, hourEnd);
        guard += 1;
      }
    }
  }
  return buckets.map((minutes, hour) => ({ hour, minutes: Math.round(minutes) }));
}

/* -------------------------------------------------------------------------- *
 * Daily plan assembly
 * -------------------------------------------------------------------------- */

export interface GeneratedPlan {
  plan: DailyPlan;
  candidates: Candidate[];
}

/**
 * Builds a day's plan: one obvious primary task and a small number of
 * secondary tasks, sized to the time the student actually has.
 */
export function generateDailyPlan(input: PlannerInput, existing?: DailyPlan): GeneratedPlan {
  const today = input.today ?? todayKey();
  const candidates = scoreCandidates(input);
  const available = Math.max(
    10,
    input.availableMinutes ?? existing?.availableMinutes ?? input.settings.dailyTargetMinutes,
  );

  const tasks: PlanTask[] = [];
  const usedSubjects = new Set<string>();
  const usedChapters = new Set<string>();
  let budget = available;
  let order = 0;

  for (const candidate of candidates) {
    if (budget < 10) break;
    if (tasks.length >= 4) break;

    // Diversity rule: after the primary task, prefer a different subject.
    const repeatsSubject = candidate.subjectId ? usedSubjects.has(candidate.subjectId) : false;
    const repeatsChapter = candidate.chapterId ? usedChapters.has(candidate.chapterId) : false;
    if (repeatsChapter) continue;
    if (repeatsSubject && tasks.length > 0 && candidates.length > tasks.length + 2) continue;

    const minutes = Math.min(candidate.minutes, budget);
    if (minutes < 10) continue;

    tasks.push({
      id: newId(),
      chapterId: candidate.chapterId,
      subjectId: candidate.subjectId,
      title: candidate.title,
      sessionType: candidate.sessionType,
      minutes,
      reasons: candidate.reasons,
      score: Number(candidate.score.toFixed(3)),
      status: 'pending',
      isPrimary: tasks.length === 0,
      sessionIds: [],
      order: order++,
    });
    budget -= minutes;
    if (candidate.subjectId) usedSubjects.add(candidate.subjectId);
    if (candidate.chapterId) usedChapters.add(candidate.chapterId);
  }

  const plan: DailyPlan = {
    id: existing?.id ?? newId(),
    date: today,
    availableMinutes: available,
    tasks: mergeWithCompleted(tasks, existing),
    generatedAt: Date.now(),
    customised: false,
    note: existing?.note ?? '',
    updatedAt: Date.now(),
  };

  return { plan, candidates };
}

/**
 * Regenerating a plan must never erase work already done. Completed and
 * postponed tasks from the existing plan are preserved; only pending ones are
 * replaced.
 */
function mergeWithCompleted(fresh: PlanTask[], existing?: DailyPlan): PlanTask[] {
  if (!existing) return fresh;
  const keep = existing.tasks.filter((t) => t.status !== 'pending');
  const keptChapterIds = new Set(keep.map((t) => t.chapterId).filter(Boolean));
  const newTasks = fresh.filter((t) => !t.chapterId || !keptChapterIds.has(t.chapterId));
  const merged = [...keep, ...newTasks].map((t, index) => ({ ...t, order: index }));
  // The primary task is the highest-scoring task that is still pending.
  const primaryId = merged.filter((t) => t.status === 'pending').sort((a, b) => b.score - a.score)[0]?.id;
  return merged.map((t) => ({ ...t, isPrimary: t.id === primaryId }));
}

/** The single next action shown on the dashboard. */
export function nextAction(plan: DailyPlan | undefined, candidates: Candidate[]): {
  task?: PlanTask;
  candidate?: Candidate;
} {
  const pending = plan?.tasks.filter((t) => t.status === 'pending') ?? [];
  const primary = pending.find((t) => t.isPrimary) ?? pending.sort((a, b) => b.score - a.score)[0];
  if (primary) {
    const candidate = candidates.find(
      (c) => c.chapterId === primary.chapterId && c.sessionType === primary.sessionType,
    );
    return { task: primary, candidate };
  }
  return { candidate: candidates[0] };
}

/* -------------------------------------------------------------------------- *
 * Adaptive rescheduling (§23)
 * -------------------------------------------------------------------------- */

export interface PaceAssessment {
  chapter: Chapter;
  requiredMinutesPerDay: number;
  remainingMinutes: number;
  daysLeft: number;
  completionRatio: number;
  behind: boolean;
}

export function assessChapterPace(
  chapters: Chapter[],
  sessions: StudySession[],
  today: DateKey = todayKey(),
): PaceAssessment[] {
  const focus = focusByChapter(sessions);
  const out: PaceAssessment[] = [];
  for (const chapter of chapters) {
    if (!isStudiable(chapter) || isChapterDone(chapter) || !chapter.targetDate) continue;
    const estimated = chapter.estimatedHours * 60;
    const done = focus.get(chapter.id) ?? 0;
    const remaining = Math.max(0, estimated - done);
    const daysLeft = daysBetween(today, chapter.targetDate);
    const ratio = estimated > 0 ? clamp01(done / estimated) : 0;

    // Expected progress if work were spread evenly across the chapter window.
    const start = chapter.startDate ?? toDateKey(chapter.createdAt);
    const total = Math.max(1, daysBetween(start, chapter.targetDate) + 1);
    const elapsed = clamp(daysBetween(start, today) + 1, 0, total);
    const expected = elapsed / total;

    out.push({
      chapter,
      remainingMinutes: remaining,
      daysLeft,
      requiredMinutesPerDay: daysLeft > 0 ? remaining / daysLeft : remaining,
      completionRatio: ratio,
      behind: ratio < expected - 0.12,
    });
  }
  return out.sort((a, b) => b.requiredMinutesPerDay - a.requiredMinutesPerDay);
}

export interface RecoveryOption {
  key: 'gradual' | 'aggressive' | 'move_deadline';
  title: string;
  detail: string;
  extraMinutesPerDay?: number;
  newTargetDate?: DateKey;
}

/**
 * Three explicit recovery routes for a chapter that has fallen behind. The
 * deadline is never moved automatically — that decision stays with the student.
 */
export function recoveryOptions(assessment: PaceAssessment, today: DateKey = todayKey()): RecoveryOption[] {
  const { remainingMinutes, daysLeft } = assessment;
  const gradualDays = Math.max(daysLeft, 1);
  const aggressiveDays = Math.max(1, Math.ceil(gradualDays * 0.6));
  const neededDaysAtNormalPace = Math.ceil(remainingMinutes / 90);

  return [
    {
      key: 'gradual',
      title: 'Recover gradually',
      detail: `Add ${Math.round(remainingMinutes / gradualDays)} min/day for the remaining ${gradualDays} day${gradualDays === 1 ? '' : 's'}.`,
      extraMinutesPerDay: Math.round(remainingMinutes / gradualDays),
    },
    {
      key: 'aggressive',
      title: 'Recover aggressively',
      detail: `Finish in ${aggressiveDays} day${aggressiveDays === 1 ? '' : 's'} at ${Math.round(remainingMinutes / aggressiveDays)} min/day, then use the slack for revision.`,
      extraMinutesPerDay: Math.round(remainingMinutes / aggressiveDays),
    },
    {
      key: 'move_deadline',
      title: 'Move the deadline',
      detail: `Push the target to ${addDaysKey(today, neededDaysAtNormalPace)} and keep a sustainable ~90 min/day.`,
      newTargetDate: addDaysKey(today, neededDaysAtNormalPace),
    },
  ];
}
