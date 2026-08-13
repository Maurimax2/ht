/**
 * The coach.
 *
 * Rules this module obeys, derived directly from the product brief:
 *
 *  - **Direct, honest, practical, persistent.** State the number, state the
 *    gap, propose the next concrete action.
 *  - **Never guilt, never insult, never childish.** No "You've got this!",
 *    no "You failed today", no emoji cheerleading.
 *  - **Never flood.** At most a handful of messages, ranked, and the UI shows
 *    only the top one or two.
 *  - **Never fake intelligence.** Every message is derived from a stored
 *    number, and the message says which number.
 *
 * Strictness changes the *pressure*, not the politeness.
 */
import type { Chapter, DateKey, Settings, StudySession, Subject } from '@/db/types';
import type { Health } from '@/db/types';
import { formatMinutes } from '@/lib/format';
import { todayKey } from '@/lib/date';
import type { GoalProgress } from './goals';
import type { RoadmapSummary } from './roadmap';
import type { Streaks } from './analytics';

export type CoachTone = 'neutral' | 'push' | 'warn' | 'good';

export interface CoachMessage {
  id: string;
  text: string;
  tone: CoachTone;
  /** Higher wins when trimming the list. */
  priority: number;
  action?: { label: string; to: string };
}

export interface CoachInput {
  settings: Settings;
  today?: DateKey;
  focusedToday: number;
  plannedToday: number;
  sessionsToday: StudySession[];
  weeklyGoal?: GoalProgress;
  monthlyGoals: GoalProgress[];
  roadmap?: RoadmapSummary;
  dueRevisions: number;
  overdueRevisions: number;
  overdueChapters: Chapter[];
  postponedChapters: Array<{ chapter: Chapter; count: number }>;
  neglectedSubject?: { subject: Subject; days: number };
  streaks: Streaks;
  emergencyConversion?: { started: number; continued: number };
}

export function buildCoachMessages(input: CoachInput): CoachMessage[] {
  const messages: CoachMessage[] = [];
  const s = input.settings;
  const strict = s.strictness === 'strict';
  const gentle = s.strictness === 'gentle';

  /* ---------------------------- today's pace ------------------------------ */
  const target = s.dailyTargetMinutes;
  const done = input.focusedToday;
  const hour = new Date().getHours();

  if (done === 0 && hour >= (gentle ? 16 : 12)) {
    messages.push({
      id: 'no-study-yet',
      text: strict
        ? `No focused time recorded today. Your target is ${formatMinutes(target)}. Start a 25-minute session now.`
        : `Nothing recorded today yet. Your target is ${formatMinutes(target)} — a 25-minute session is enough to start.`,
      tone: 'push',
      priority: 92,
      action: { label: 'Start 25 minutes', to: '/study/start?minutes=25' },
    });
  } else if (done > 0 && done < s.dailyMinimumMinutes && hour >= 18) {
    messages.push({
      id: 'below-minimum',
      text: `You planned ${formatMinutes(input.plannedToday || target)} today and completed ${formatMinutes(
        done,
      )}. You are below your daily minimum. Recover with a ${Math.min(
        25,
        s.dailyMinimumMinutes - done,
      )}-minute session now.`,
      tone: 'push',
      priority: 90,
      action: { label: 'Start now', to: '/study/start' },
    });
  } else if (done >= s.dailyExcellentMinutes) {
    messages.push({
      id: 'excellent-day',
      text: `${formatMinutes(done)} focused today — past your excellent mark. Use the remaining time for revision rather than new material.`,
      tone: 'good',
      priority: 40,
      action: { label: 'Revision due', to: '/study/revision' },
    });
  } else if (done >= target) {
    messages.push({
      id: 'target-met',
      text: `Daily target met: ${formatMinutes(done)} focused. Anything further today is a bonus.`,
      tone: 'good',
      priority: 35,
    });
  }

  /* ---------------------------- weekly pace ------------------------------- */
  const weekly = input.weeklyGoal;
  if (weekly && !weekly.done && weekly.goal.metric === 'focus_minutes') {
    const remainingToday = Math.max(0, Math.round(weekly.requiredPerDay - done));
    if (remainingToday > 0 && weekly.daysRemaining > 0) {
      // A required pace above the "excellent day" mark is not an instruction
      // anyone can act on — telling someone to do eight hours today is how a
      // target gets abandoned rather than met. Say the target is out of reach
      // and point at the decision, instead of demanding the impossible.
      const unreachable = weekly.requiredPerDay > s.dailyExcellentMinutes;
      messages.push({
        id: 'weekly-pace',
        text: unreachable
          ? `This week's target needs ${formatMinutes(weekly.requiredPerDay)} a day for the last ${weekly.daysRemaining} day${weekly.daysRemaining === 1 ? '' : 's'} — more than your excellent day. Lower the target or accept missing it, and do a normal ${formatMinutes(s.dailyTargetMinutes)} today.`
          : `Your weekly target needs ${formatMinutes(remainingToday)} more focused time today (${weekly.currentLabel} of ${weekly.targetLabel}, ${weekly.daysRemaining} day${weekly.daysRemaining === 1 ? '' : 's'} left).`,
        tone: unreachable ? 'warn' : weekly.health.state === 'on_track' ? 'neutral' : 'push',
        priority: weekly.health.state === 'critical' ? 88 : 70,
        action: { label: 'Open this week', to: '/plan/week' },
      });
    } else if (weekly.health.state === 'on_track') {
      messages.push({
        id: 'weekly-ok',
        text: `On pace for the week: ${weekly.currentLabel} of ${weekly.targetLabel}.`,
        tone: 'good',
        priority: 28,
      });
    }
  }

  /* ---------------------------- revision ---------------------------------- */
  if (input.overdueRevisions > 0) {
    messages.push({
      id: 'revision-overdue',
      text: `${input.overdueRevisions} revision${input.overdueRevisions === 1 ? ' is' : 's are'} overdue. Overdue revision costs more than new material gains.`,
      tone: 'warn',
      priority: 86,
      action: { label: 'Revise now', to: '/study/revision' },
    });
  } else if (input.dueRevisions > 0) {
    messages.push({
      id: 'revision-due',
      text: `${input.dueRevisions} revision${input.dueRevisions === 1 ? '' : 's'} due today.`,
      tone: 'neutral',
      priority: 60,
      action: { label: 'Revise', to: '/study/revision' },
    });
  }

  /* ---------------------------- procrastination --------------------------- */
  const worstPostponed = input.postponedChapters[0];
  if (worstPostponed && worstPostponed.count >= 3) {
    messages.push({
      id: 'postponed',
      text: `You've postponed ${worstPostponed.chapter.name} ${worstPostponed.count} times. Ten minutes on it now breaks the pattern.`,
      tone: 'push',
      priority: 84,
      action: { label: '10-minute session', to: `/study/start?chapter=${worstPostponed.chapter.id}&minutes=10` },
    });
  }

  if (input.neglectedSubject && input.neglectedSubject.days >= 10) {
    messages.push({
      id: 'neglected-subject',
      text: `${input.neglectedSubject.subject.name} hasn't been studied for ${input.neglectedSubject.days} days. Mastery decays from here.`,
      tone: 'warn',
      priority: 66,
      action: { label: 'Open subject', to: `/library/subjects/${input.neglectedSubject.subject.id}` },
    });
  }

  /* ---------------------------- overdue chapters -------------------------- */
  if (input.overdueChapters.length > 0) {
    const first = input.overdueChapters[0];
    messages.push({
      id: 'chapters-overdue',
      text:
        input.overdueChapters.length === 1
          ? `${first.name} is past its target date. Decide now: recover, or move the date deliberately.`
          : `${input.overdueChapters.length} chapters are past their target dates. Rescope them rather than leaving them to rot.`,
      tone: 'warn',
      priority: 78,
      action: { label: 'Adjust timeline', to: '/plan/timeline' },
    });
  }

  /* ---------------------------- roadmap ----------------------------------- */
  const roadmap = input.roadmap;
  if (roadmap) {
    if (!roadmap.achievable) {
      messages.push({
        id: 'roadmap-unachievable',
        text: `Finishing the current scope needs ${formatMinutes(
          roadmap.requiredMinutesPerDay,
        )} every remaining day. That is not sustainable — cut scope or move dates.`,
        tone: 'warn',
        priority: 94,
        action: { label: 'Review roadmap', to: '/plan/roadmap' },
      });
    } else if (roadmap.health.state === 'on_track') {
      messages.push({
        id: 'roadmap-ok',
        text: `Roadmap on track — ${roadmap.completion}% complete with ${roadmap.clock.remainingDays} days left.`,
        tone: 'good',
        priority: 25,
      });
    } else if (roadmap.health.state !== 'completed') {
      messages.push({
        id: 'roadmap-behind',
        text: roadmap.health.message,
        tone: roadmap.health.state === 'critical' ? 'warn' : 'push',
        priority: roadmap.health.state === 'critical' ? 82 : 64,
        action: { label: 'Review roadmap', to: '/plan/roadmap' },
      });
    }
  }

  /* ---------------------------- monthly goals ----------------------------- */
  const criticalMonthly = input.monthlyGoals
    .filter((g) => !g.done && (g.health.state === 'critical' || g.health.state === 'at_risk'))
    .sort((a, b) => a.health.ratio - b.health.ratio)[0];
  if (criticalMonthly) {
    messages.push({
      id: 'monthly-risk',
      text: `"${criticalMonthly.goal.title}" is ${criticalMonthly.health.state === 'critical' ? 'critical' : 'at risk'}: ${criticalMonthly.currentLabel} of ${criticalMonthly.targetLabel} with ${criticalMonthly.daysRemaining} days left.`,
      tone: 'push',
      priority: 72,
      action: { label: 'Open month', to: '/plan/month' },
    });
  } else if (input.monthlyGoals.length && input.monthlyGoals.every((g) => g.health.state === 'on_track' || g.done)) {
    messages.push({
      id: 'monthly-ok',
      text: 'Every monthly goal is on pace.',
      tone: 'good',
      priority: 22,
    });
  }

  /* ---------------------------- streaks & recovery ------------------------ */
  if (input.streaks.daysSinceStudy >= 2) {
    messages.push({
      id: 'gap',
      text: `${input.streaks.daysSinceStudy} days without focused study. The roadmap is still recoverable — start with 10 minutes.`,
      tone: 'push',
      priority: 89,
      action: { label: '10 minutes', to: '/study/start?minutes=10' },
    });
  } else if (input.streaks.studyStreak >= 7) {
    messages.push({
      id: 'streak',
      text: `${input.streaks.studyStreak} consecutive study days.`,
      tone: 'good',
      priority: 20,
    });
  }

  /* ---------------------------- emergency conversion ---------------------- */
  const ec = input.emergencyConversion;
  if (ec && ec.started >= 5) {
    const rate = Math.round((ec.continued / ec.started) * 100);
    if (rate >= 60) {
      messages.push({
        id: 'emergency-works',
        text: `${rate}% of your 10-minute emergency sessions turn into real study. When you don't feel like it, start one.`,
        tone: 'neutral',
        priority: 30,
      });
    }
  }

  return messages.sort((a, b) => b.priority - a.priority);
}

/** The one-line summary used in the header of the dashboard. */
export function statusLine(input: {
  focusedToday: number;
  settings: Settings;
  roadmapHealth?: Health;
}): string {
  const { focusedToday, settings } = input;
  if (focusedToday >= settings.dailyExcellentMinutes) return 'Excellent day.';
  if (focusedToday >= settings.dailyTargetMinutes) return 'Target reached.';
  if (focusedToday >= settings.dailyMinimumMinutes) return 'Minimum cleared — keep going.';
  if (focusedToday > 0) return 'Started. Below your minimum.';
  return 'Nothing recorded yet today.';
}

/**
 * The abandon-session prompt. Deliberately offers a third option — admitting
 * avoidance — because naming it is what makes the 10-minute rescue work.
 */
export const ABANDON_PROMPT = {
  question: 'Are you actually finished, or are you avoiding the task?',
  options: [
    { key: 'finished' as const, label: "I'm finished", detail: 'Record what you accomplished.' },
    { key: 'break' as const, label: 'I need a short break', detail: 'Pause the timer and come back.' },
    { key: 'avoiding' as const, label: 'I am avoiding it', detail: 'Switch to a 10-minute minimum session.' },
  ],
};

/** Copy for the "I don't feel like studying" intervention. */
export function resistanceCopy(minutes = 10) {
  return {
    title: "Okay. Don't commit to three hours.",
    body: `Commit to ${minutes} minutes. If you want to stop after that, stop.`,
    cta: `Start ${minutes} minutes`,
  };
}

export function todayIs(): DateKey {
  return todayKey();
}
