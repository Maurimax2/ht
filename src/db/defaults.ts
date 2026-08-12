import { newId } from '@/lib/id';
import { SUBJECT_COLORS } from '@/lib/format';
import { addMonthsKey } from '@/lib/date';
import { DEGREE_LENGTH, DEGREE_YEAR } from './curriculum';
import type { Chapter, Goal, Settings, Subject } from './types';

/**
 * Defaults.
 *
 * Note what is deliberately *absent* here: any suggested or example subject
 * list. The student's real Year 2 curriculum lives in `curriculum.ts` and is
 * seeded on first launch, so there is nothing generic to offer and nothing for
 * the student to recreate.
 */
export const DEFAULT_SETTINGS: Settings = {
  id: 1,
  name: '',
  university: '',
  academicYear: '',
  degreeYear: DEGREE_YEAR,
  degreeLength: DEGREE_LENGTH,
  curriculumSeeded: false,
  summerTopicIds: [],
  themePref: 'system',
  firstDayOfWeek: 1,
  dateFormat: 'dmy',

  dailyMinimumMinutes: 60,
  dailyTargetMinutes: 180,
  dailyExcellentMinutes: 300,

  strictness: 'balanced',
  studyBlocks: [],

  defaultSessionMinutes: 45,
  breakMinutes: 10,
  sessionPresets: [10, 25, 45, 60, 90],
  tickSound: false,
  keepScreenAwake: true,

  longTermObjective: 'Become one of the top students in my promotion.',
  longTermNotes: '',

  notificationsEnabled: false,
  notifyRevisionDue: true,
  notifyDailyTarget: true,
  notifyWeeklyReview: true,

  onboardingCompleted: false,
  onboardingStep: 0,

  disciplineModeDefault: false,
  createdAt: 0,
  updatedAt: 0,
};

/** Starting availability blocks offered during onboarding; fully editable. */
export function defaultStudyBlocks() {
  return [
    { id: newId(), label: 'Morning', startMin: 8 * 60, endMin: 12 * 60, days: [] },
    { id: newId(), label: 'Afternoon', startMin: 14 * 60, endMin: 17 * 60, days: [] },
    { id: newId(), label: 'Evening', startMin: 20 * 60, endMin: 22 * 60, days: [] },
  ];
}

export function makeSubject(partial: Partial<Subject> & { name: string }): Subject {
  const now = Date.now();
  return {
    id: newId(),
    color: SUBJECT_COLORS[0],
    icon: 'book',
    semester: 1,
    year: DEGREE_YEAR,
    academicYear: '',
    importance: 3,
    difficulty: 3,
    targetMastery: 85,
    notes: '',
    archived: false,
    order: 0,
    createdAt: now,
    updatedAt: now,
    ...partial,
  };
}

export function makeChapter(
  partial: Partial<Chapter> & { subjectId: string; name: string },
): Chapter {
  const now = Date.now();
  return {
    id: newId(),
    kind: 'topic',
    description: '',
    importance: 3,
    difficulty: 3,
    estimatedHours: 6,
    targetMastery: 85,
    mastery: 0,
    selfRating: 0,
    selfRatingCount: 0,
    status: 'not_started',
    revisionIntervalDays: 0,
    revisionEase: 2.5,
    revisionCount: 0,
    postponeCount: 0,
    order: 0,
    tags: [],
    notes: '',
    archived: false,
    createdAt: now,
    updatedAt: now,
    ...partial,
  };
}

export function makeGoal(
  partial: Partial<Goal> & { title: string; periodKey: string; scope: Goal['scope'] },
): Goal {
  const now = Date.now();
  return {
    id: newId(),
    detail: '',
    category: 'academic',
    metric: 'manual',
    target: 1,
    unit: '',
    priority: 3,
    manualProgress: 0,
    manualDone: false,
    status: 'active',
    subjectIds: [],
    chapterIds: [],
    order: 0,
    createdAt: now,
    updatedAt: now,
    ...partial,
  };
}

/**
 * Monthly goal starters. These are *measurement templates*, not curriculum —
 * the student picks the target number, and chapter-linked goals are generated
 * from the topics they actually selected for the summer.
 */
export function monthlyGoalTemplates(monthKey: string) {
  return [
    {
      title: 'Focused hours this month',
      category: 'study' as const,
      metric: 'focus_minutes' as const,
      target: 90 * 60,
      unit: 'min',
      periodKey: monthKey,
    },
    {
      title: 'Study on at least 25 days',
      category: 'study' as const,
      metric: 'study_days' as const,
      target: 25,
      unit: 'days',
      periodKey: monthKey,
    },
    {
      title: 'Complete 500 MCQs',
      category: 'academic' as const,
      metric: 'questions_answered' as const,
      target: 500,
      unit: 'questions',
      periodKey: monthKey,
    },
    {
      title: 'Keep a consistent sleep and study schedule',
      category: 'personal' as const,
      metric: 'manual' as const,
      target: 1,
      unit: '',
      periodKey: monthKey,
    },
  ];
}

export function monthKeysBetween(startDate: string, endDate: string): string[] {
  const keys: string[] = [];
  let cursor = startDate;
  let guard = 0;
  while (cursor <= endDate && guard < 36) {
    keys.push(cursor.slice(0, 7));
    cursor = addMonthsKey(`${cursor.slice(0, 7)}-01`, 1);
    guard += 1;
  }
  return [...new Set(keys)];
}
