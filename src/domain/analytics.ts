/**
 * Analytics — measuring behaviour so it can be changed.
 *
 * Nothing here is decorative. Every metric exists to answer one of:
 *   - Am I actually studying, or just available to study?
 *   - When am I at my best?
 *   - What am I avoiding?
 *   - Is my retention holding?
 *
 * Efficiency is the headline number, and it is deliberately defined as
 * *focused ÷ planned*, not *focused ÷ elapsed*. A student who plans 60 minutes
 * and focuses 42 is at 70%; leaving a timer running while doing nothing lowers
 * this rather than raising it.
 */
import type {
  Answer,
  BehaviourEvent,
  Chapter,
  DateKey,
  DayReview,
  Flashcard,
  Question,
  Revision,
  Settings,
  StudySession,
  Subject,
} from '@/db/types';
import {
  addDaysKey,
  daysBetween,
  monthEnd,
  monthStart,
  todayKey,
  toMonthKey,
  weekDays,
  toWeekKey,
} from '@/lib/date';
import { clamp, clamp01 } from '@/lib/format';
import { aggregate, focusByDate, focusedMinutesOf } from './session';
import { productiveHours } from './planner';
import { isChapterDone, isStudiable } from './mastery';

export interface DayStats {
  date: DateKey;
  focusedMinutes: number;
  plannedMinutes: number;
  sessions: number;
  efficiency: number;
  metMinimum: boolean;
  metTarget: boolean;
  metExcellent: boolean;
}

export function dayStats(
  sessions: StudySession[],
  date: DateKey,
  settings: Settings,
): DayStats {
  const forDay = sessions.filter((s) => s.date === date);
  const agg = aggregate(forDay);
  return {
    date,
    focusedMinutes: agg.focusedMinutes,
    plannedMinutes: agg.plannedMinutes,
    sessions: agg.sessions,
    efficiency: agg.efficiency,
    metMinimum: agg.focusedMinutes >= settings.dailyMinimumMinutes,
    metTarget: agg.focusedMinutes >= settings.dailyTargetMinutes,
    metExcellent: agg.focusedMinutes >= settings.dailyExcellentMinutes,
  };
}

/* -------------------------------------------------------------------------- *
 * Heatmap & streaks
 * -------------------------------------------------------------------------- */

export interface HeatmapCell {
  date: DateKey;
  minutes: number;
  /** 0 (none) … 4 (excellent) — used for colour intensity. */
  level: 0 | 1 | 2 | 3 | 4;
}

export function buildHeatmap(
  sessions: StudySession[],
  from: DateKey,
  to: DateKey,
  settings: Settings,
): HeatmapCell[] {
  const byDate = focusByDate(sessions);
  const cells: HeatmapCell[] = [];
  const total = Math.max(0, daysBetween(from, to));
  for (let i = 0; i <= total; i += 1) {
    const date = addDaysKey(from, i);
    const minutes = byDate.get(date) ?? 0;
    cells.push({ date, minutes, level: heatLevel(minutes, settings) });
  }
  return cells;
}

function heatLevel(minutes: number, settings: Settings): 0 | 1 | 2 | 3 | 4 {
  if (minutes <= 0) return 0;
  if (minutes >= settings.dailyExcellentMinutes) return 4;
  if (minutes >= settings.dailyTargetMinutes) return 3;
  if (minutes >= settings.dailyMinimumMinutes) return 2;
  return 1;
}

export interface Streaks {
  studyStreak: number;
  bestStudyStreak: number;
  minimumStreak: number;
  /** Days since the last day with any focused study. */
  daysSinceStudy: number;
  /**
   * Whether today still counts: a streak is only broken once *yesterday* had
   * no study, so opening the app in the morning does not show a broken streak
   * before the day has even started.
   */
  atRiskToday: boolean;
}

export function computeStreaks(
  sessions: StudySession[],
  settings: Settings,
  today: DateKey = todayKey(),
): Streaks {
  const byDate = focusByDate(sessions);
  const studiedDates = [...byDate.entries()]
    .filter(([, m]) => m > 0)
    .map(([d]) => d)
    .sort();

  if (!studiedDates.length) {
    return { studyStreak: 0, bestStudyStreak: 0, minimumStreak: 0, daysSinceStudy: 0, atRiskToday: true };
  }

  const set = new Set(studiedDates);
  // Current streak: walk back from today (or yesterday if today is still open).
  let cursor = set.has(today) ? today : addDaysKey(today, -1);
  let studyStreak = 0;
  let guard = 0;
  while (set.has(cursor) && guard < 1000) {
    studyStreak += 1;
    cursor = addDaysKey(cursor, -1);
    guard += 1;
  }

  let minimumStreak = 0;
  cursor = set.has(today) ? today : addDaysKey(today, -1);
  guard = 0;
  while ((byDate.get(cursor) ?? 0) >= settings.dailyMinimumMinutes && guard < 1000) {
    minimumStreak += 1;
    cursor = addDaysKey(cursor, -1);
    guard += 1;
  }

  let best = 0;
  let run = 0;
  let previous: DateKey | null = null;
  for (const date of studiedDates) {
    run = previous && daysBetween(previous, date) === 1 ? run + 1 : 1;
    best = Math.max(best, run);
    previous = date;
  }

  const last = studiedDates[studiedDates.length - 1];
  return {
    studyStreak,
    bestStudyStreak: best,
    minimumStreak,
    daysSinceStudy: Math.max(0, daysBetween(last, today)),
    atRiskToday: !set.has(today),
  };
}

/* -------------------------------------------------------------------------- *
 * Efficiency trends
 * -------------------------------------------------------------------------- */

export interface TrendPoint {
  key: string;
  label: string;
  focusedMinutes: number;
  plannedMinutes: number;
  efficiency: number;
  sessions: number;
}

export function weeklyTrend(
  sessions: StudySession[],
  settings: Settings,
  weeks = 8,
  today: DateKey = todayKey(),
): TrendPoint[] {
  const out: TrendPoint[] = [];
  for (let i = weeks - 1; i >= 0; i -= 1) {
    const anchor = addDaysKey(today, -i * 7);
    const key = toWeekKey(anchor, settings.firstDayOfWeek);
    const days = new Set(weekDays(key, settings.firstDayOfWeek));
    const inWeek = sessions.filter((s) => days.has(s.date));
    const agg = aggregate(inWeek);
    out.push({
      key,
      label: key.replace(/^\d{4}-/, ''),
      focusedMinutes: agg.focusedMinutes,
      plannedMinutes: agg.plannedMinutes,
      efficiency: agg.efficiency,
      sessions: agg.sessions,
    });
  }
  return out;
}

export function monthlyTrend(sessions: StudySession[], months = 6, today: DateKey = todayKey()): TrendPoint[] {
  const out: TrendPoint[] = [];
  const [y, m] = today.split('-').map(Number);
  for (let i = months - 1; i >= 0; i -= 1) {
    const d = new Date(y, m - 1 - i, 1);
    const key = toMonthKey(d);
    const start = monthStart(key);
    const end = monthEnd(key);
    const inMonth = sessions.filter((s) => s.date >= start && s.date <= end);
    const agg = aggregate(inMonth);
    out.push({
      key,
      label: d.toLocaleDateString('en-GB', { month: 'short' }),
      focusedMinutes: agg.focusedMinutes,
      plannedMinutes: agg.plannedMinutes,
      efficiency: agg.efficiency,
      sessions: agg.sessions,
    });
  }
  return out;
}

/* -------------------------------------------------------------------------- *
 * Procrastination analytics (§21)
 * -------------------------------------------------------------------------- */

export interface ProcrastinationReport {
  postponements: number;
  abandonedSessions: number;
  emergencyStarted: number;
  emergencyContinued: number;
  /** Share of emergency sessions that turned into real study. */
  conversionRate: number;
  mostPostponedChapters: Array<{ chapter: Chapter; count: number }>;
  mostAvoidedSubjects: Array<{ subject: Subject; postponements: number; minutes: number }>;
  /** Median minutes between the first and second session of a day. */
  averageGapMinutes: number;
  /** Median minutes from waking hours start to first session. */
  averageStartDelayMinutes: number;
  plannedVsActual: { planned: number; actual: number; ratio: number };
  bestHours: Array<{ hour: number; minutes: number }>;
  worstHours: Array<{ hour: number; minutes: number }>;
}

export function procrastinationReport(input: {
  behaviour: BehaviourEvent[];
  sessions: StudySession[];
  chapters: Chapter[];
  subjects: Subject[];
  settings: Settings;
}): ProcrastinationReport {
  const { behaviour, sessions, chapters, subjects, settings } = input;

  const postponements = behaviour.filter((b) => b.kind === 'postponed').length;
  const abandonedSessions = sessions.filter((s) => s.status === 'abandoned').length;
  const emergencyStarted = sessions.filter((s) => s.emergency).length;
  const emergencyContinued = sessions.filter((s) => s.emergency && s.continuedAfterEmergency).length;

  const postponeByChapter = new Map<string, number>();
  for (const event of behaviour) {
    if (event.kind !== 'postponed' || !event.chapterId) continue;
    postponeByChapter.set(event.chapterId, (postponeByChapter.get(event.chapterId) ?? 0) + 1);
  }
  const chaptersById = new Map(chapters.map((c) => [c.id, c]));
  const mostPostponedChapters = [...postponeByChapter.entries()]
    .map(([id, count]) => ({ chapter: chaptersById.get(id), count }))
    .filter((r): r is { chapter: Chapter; count: number } => !!r.chapter)
    .sort((a, b) => b.count - a.count)
    .slice(0, 5);

  // "Avoided" = postponed often *and* under-studied relative to its weight.
  const minutesBySubject = new Map<string, number>();
  for (const session of sessions) {
    if (!session.subjectId) continue;
    minutesBySubject.set(
      session.subjectId,
      (minutesBySubject.get(session.subjectId) ?? 0) + focusedMinutesOf([session]),
    );
  }
  const postponeBySubject = new Map<string, number>();
  for (const { chapter, count } of mostPostponedChapters) {
    postponeBySubject.set(chapter.subjectId, (postponeBySubject.get(chapter.subjectId) ?? 0) + count);
  }
  const mostAvoidedSubjects = subjects
    .map((subject) => ({
      subject,
      postponements: postponeBySubject.get(subject.id) ?? 0,
      minutes: Math.round(minutesBySubject.get(subject.id) ?? 0),
    }))
    .filter((r) => r.postponements > 0 || r.minutes === 0)
    .sort((a, b) => b.postponements - a.postponements || a.minutes - b.minutes)
    .slice(0, 5);

  const hours = productiveHours(sessions);
  const ranked = [...hours].sort((a, b) => b.minutes - a.minutes);
  const withData = ranked.filter((h) => h.minutes > 0);

  const agg = aggregate(sessions);

  return {
    postponements,
    abandonedSessions,
    emergencyStarted,
    emergencyContinued,
    conversionRate: emergencyStarted ? emergencyContinued / emergencyStarted : 0,
    mostPostponedChapters,
    mostAvoidedSubjects,
    averageGapMinutes: medianGapBetweenSessions(sessions),
    averageStartDelayMinutes: medianStartDelay(sessions, settings),
    plannedVsActual: {
      planned: agg.plannedMinutes,
      actual: agg.focusedMinutes,
      ratio: agg.plannedMinutes ? agg.focusedMinutes / agg.plannedMinutes : 0,
    },
    bestHours: withData.slice(0, 3),
    worstHours: withData.slice(-3).reverse(),
  };
}

/** Median dead time between consecutive sessions on the same day. */
function medianGapBetweenSessions(sessions: StudySession[]): number {
  const byDate = new Map<string, StudySession[]>();
  for (const s of sessions) {
    const list = byDate.get(s.date) ?? [];
    list.push(s);
    byDate.set(s.date, list);
  }
  const gaps: number[] = [];
  for (const list of byDate.values()) {
    const ordered = list.sort((a, b) => a.startedAt - b.startedAt);
    for (let i = 1; i < ordered.length; i += 1) {
      const previousEnd = ordered[i - 1].endedAt ?? ordered[i - 1].startedAt;
      const gap = (ordered[i].startedAt - previousEnd) / 60_000;
      // Ignore absurd gaps (a session at 09:00 and one at 22:00 is not a "gap").
      if (gap > 0 && gap < 8 * 60) gaps.push(gap);
    }
  }
  return median(gaps);
}

/** Median delay between the start of the first study block and the first session. */
function medianStartDelay(sessions: StudySession[], settings: Settings): number {
  const blockStart = settings.studyBlocks.length
    ? Math.min(...settings.studyBlocks.map((b) => b.startMin))
    : 9 * 60;
  const firstByDate = new Map<string, number>();
  for (const s of sessions) {
    const existing = firstByDate.get(s.date);
    if (existing === undefined || s.startedAt < existing) firstByDate.set(s.date, s.startedAt);
  }
  const delays: number[] = [];
  for (const ts of firstByDate.values()) {
    const d = new Date(ts);
    const minutes = d.getHours() * 60 + d.getMinutes();
    const delay = minutes - blockStart;
    if (delay > 0 && delay < 12 * 60) delays.push(delay);
  }
  return median(delays);
}

function median(values: number[]): number {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return Math.round(
    sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2,
  );
}

/* -------------------------------------------------------------------------- *
 * Study quality score (§56)
 * -------------------------------------------------------------------------- */

export interface QualityScore {
  score: number;
  components: Array<{ label: string; value: number; weight: number; hint: string }>;
}

/**
 * Quality is explicitly *not* hours. Two focused hours with good recall and
 * accurate questions outscores eight hours of a timer left running.
 */
export function studyQualityScore(input: {
  sessions: StudySession[];
  answers: Answer[];
  revisions: Revision[];
  chapters: Chapter[];
  settings: Settings;
  days?: number;
  today?: DateKey;
}): QualityScore {
  const today = input.today ?? todayKey();
  const from = addDaysKey(today, -(input.days ?? 30));
  const sessions = input.sessions.filter((s) => s.date >= from);
  const agg = aggregate(sessions);

  const focus = agg.plannedMinutes ? clamp01(agg.focusedMinutes / agg.plannedMinutes) : 0;
  const completion = agg.sessions
    ? sessions.filter((s) => s.completion === 'completed').length / agg.sessions
    : 0;
  const recalls = sessions.filter((s) => (s.recallText?.trim().length ?? 0) > 20).length;
  const recall = agg.sessions ? clamp01(recalls / Math.max(1, agg.sessions * 0.4)) : 0;

  const answers = input.answers.filter((a) => a.date >= from);
  const accuracy = answers.length ? answers.filter((a) => a.correct).length / answers.length : 0;

  const studyDays = new Set(sessions.map((s) => s.date)).size;
  const consistency = clamp01(studyDays / Math.max(1, daysBetween(from, today)));

  const components = [
    { label: 'Focus', value: focus * 100, weight: 0.3, hint: 'Focused time vs planned time' },
    { label: 'Completion', value: completion * 100, weight: 0.2, hint: 'Sessions finished as planned' },
    { label: 'Recall', value: recall * 100, weight: 0.15, hint: 'Sessions with an active-recall attempt' },
    {
      label: 'Question accuracy',
      value: accuracy * 100,
      weight: answers.length >= 20 ? 0.2 : (answers.length / 20) * 0.2,
      hint: `${answers.length} answered in the window`,
    },
    { label: 'Consistency', value: consistency * 100, weight: 0.15, hint: 'Days studied in the window' },
  ];

  const totalWeight = components.reduce((s, c) => s + c.weight, 0);
  const score = totalWeight
    ? Math.round(components.reduce((s, c) => s + c.value * c.weight, 0) / totalWeight)
    : 0;
  return { score, components };
}

/* -------------------------------------------------------------------------- *
 * Subject standing
 * -------------------------------------------------------------------------- */

export interface SubjectStanding {
  subject: Subject;
  mastery: number;
  focusedMinutes: number;
  accuracy: number | null;
  answered: number;
  chapters: number;
  completed: number;
  /** Days since any session on this subject; null if never studied. */
  daysSinceStudied: number | null;
}

export function subjectStandings(input: {
  subjects: Subject[];
  chapters: Chapter[];
  sessions: StudySession[];
  answers: Answer[];
  questions: Question[];
  today?: DateKey;
}): SubjectStanding[] {
  const today = input.today ?? todayKey();
  const questionsById = new Map(input.questions.map((q) => [q.id, q]));

  return input.subjects
    .filter((s) => !s.archived)
    .map((subject) => {
      const chapters = input.chapters.filter((c) => c.subjectId === subject.id && isStudiable(c));
      const sessions = input.sessions.filter((s) => s.subjectId === subject.id);
      const answers = input.answers.filter(
        (a) => questionsById.get(a.questionId)?.subjectId === subject.id,
      );
      const lastDate = sessions.map((s) => s.date).sort().pop();
      return {
        subject,
        mastery: chapters.length
          ? Math.round(chapters.reduce((s, c) => s + c.mastery, 0) / chapters.length)
          : 0,
        focusedMinutes: focusedMinutesOf(sessions),
        accuracy: answers.length ? answers.filter((a) => a.correct).length / answers.length : null,
        answered: answers.length,
        chapters: chapters.length,
        completed: chapters.filter(isChapterDone).length,
        daysSinceStudied: lastDate ? daysBetween(lastDate, today) : null,
      };
    });
}

/* -------------------------------------------------------------------------- *
 * Long-term objective indicators (§27)
 * -------------------------------------------------------------------------- */

export interface LongTermIndicator {
  key: string;
  label: string;
  value: number;
  target: number;
  unit: string;
  hint: string;
}

/**
 * "Become one of the top students" is not reduced to a single percentage.
 * It is decomposed into seven independently measurable indicators, each with
 * an explicit target, so the student can see *which* dimension is lagging.
 */
export function longTermIndicators(input: {
  chapters: Chapter[];
  sessions: StudySession[];
  answers: Answer[];
  revisions: Revision[];
  flashcards: Flashcard[];
  reviews: DayReview[];
  settings: Settings;
  today?: DateKey;
}): LongTermIndicator[] {
  const today = input.today ?? todayKey();
  const from = addDaysKey(today, -90);
  const sessions = input.sessions.filter((s) => s.date >= from);
  const active = input.chapters.filter(isStudiable);
  const agg = aggregate(sessions);
  const answers = input.answers.filter((a) => a.date >= from);
  const windowDays = Math.max(1, daysBetween(from, today));
  const studyDays = new Set(sessions.map((s) => s.date)).size;

  const revisionsDue = input.revisions.filter((r) => !r.completedAt);
  const overdueRevisions = revisionsDue.filter((r) => r.dueDate < today).length;

  const weakChapters = active.filter((c) => c.mastery < 50).length;

  return [
    {
      key: 'mastery',
      label: 'Average mastery',
      value: active.length ? Math.round(active.reduce((s, c) => s + c.mastery, 0) / active.length) : 0,
      target: 85,
      unit: '%',
      hint: 'Across every active chapter',
    },
    {
      key: 'consistency',
      label: 'Consistency',
      value: Math.round((studyDays / windowDays) * 100),
      target: 80,
      unit: '%',
      hint: 'Days studied in the last 90',
    },
    {
      key: 'hours',
      label: 'Focused hours (90d)',
      value: Math.round(agg.focusedMinutes / 60),
      target: Math.round((input.settings.dailyTargetMinutes * windowDays * 0.7) / 60),
      unit: 'h',
      hint: 'Real focused time, pauses excluded',
    },
    {
      key: 'accuracy',
      label: 'Question accuracy',
      value: answers.length ? Math.round((answers.filter((a) => a.correct).length / answers.length) * 100) : 0,
      target: 85,
      unit: '%',
      hint: `${answers.length} answered in 90 days`,
    },
    {
      key: 'revision',
      label: 'Revision health',
      value: revisionsDue.length ? Math.round((1 - overdueRevisions / revisionsDue.length) * 100) : 100,
      target: 90,
      unit: '%',
      hint: `${overdueRevisions} overdue of ${revisionsDue.length} scheduled`,
    },
    {
      key: 'efficiency',
      label: 'Study efficiency',
      value: Math.round(agg.efficiency * 100),
      target: 80,
      unit: '%',
      hint: 'Focused time as a share of planned time',
    },
    {
      key: 'weakness',
      label: 'Weak chapters',
      value: weakChapters,
      target: 0,
      unit: '',
      hint: 'Chapters still below 50% mastery — lower is better',
    },
  ];
}

/* -------------------------------------------------------------------------- *
 * Recovery (§54)
 * -------------------------------------------------------------------------- */

export interface RecoveryPlan {
  needed: boolean;
  missedDays: number;
  deficitMinutes: number;
  suggestedMinutesToday: number;
  message: string;
}

/**
 * After a bad day the answer is a smaller, concrete step — never "you ruined
 * the plan". The deficit is spread over the coming week rather than dumped
 * onto today, and today's suggestion is capped at something a person will
 * actually do.
 */
export function buildRecoveryPlan(
  sessions: StudySession[],
  settings: Settings,
  today: DateKey = todayKey(),
): RecoveryPlan {
  const byDate = focusByDate(sessions);
  let missedDays = 0;
  let deficit = 0;
  for (let i = 1; i <= 7; i += 1) {
    const date = addDaysKey(today, -i);
    const minutes = byDate.get(date) ?? 0;
    if (minutes < settings.dailyMinimumMinutes) {
      missedDays += 1;
      deficit += settings.dailyTargetMinutes - minutes;
    }
  }

  if (missedDays === 0) {
    return {
      needed: false,
      missedDays: 0,
      deficitMinutes: 0,
      suggestedMinutesToday: settings.dailyTargetMinutes,
      message: 'No recovery needed — the last seven days all cleared your minimum.',
    };
  }

  const spread = Math.round(deficit / 7);
  const suggested = clamp(
    settings.dailyTargetMinutes + spread,
    settings.dailyMinimumMinutes,
    Math.round(settings.dailyExcellentMinutes * 1.1),
  );

  return {
    needed: true,
    missedDays,
    deficitMinutes: Math.round(deficit),
    suggestedMinutesToday: suggested,
    message:
      missedDays === 1
        ? 'You missed one day. The roadmap is still on course — today just needs a normal session.'
        : `You missed ${missedDays} of the last 7 days. Spreading the gap over this week means about ${suggested} focused minutes a day, not a marathon.`,
  };
}
