/**
 * Curriculum seeding.
 *
 * The Year 2 curriculum is written into the database on first launch so the
 * student never has to recreate it. Seeding is **idempotent**: every seeded
 * record carries a `curriculumKey`, and re-running only fills in what is
 * genuinely missing. Renames, retimed chapters, added lectures and edited
 * estimates are all preserved — the seeder never overwrites student edits.
 */
import { db, withDb } from './db';
import { newId } from '@/lib/id';
import { addDaysKey, addMonthsKey, todayKey } from '@/lib/date';
import { SUBJECT_COLORS } from '@/lib/format';
import {
  DEGREE_LENGTH,
  DEGREE_YEAR,
  YEAR_2_CURRICULUM,
  type CurriculumSubject,
  type CurriculumTopic,
} from './curriculum';
import type { AcademicPeriod, Chapter, DateKey, Subject } from './types';
import { getSettings, updateSettings } from './repo';

const now = () => Date.now();

/* -------------------------------------------------------------------------- *
 * Subjects & chapters
 * -------------------------------------------------------------------------- */

function toSubject(entry: CurriculumSubject, order: number, academicYear: string): Subject {
  const t = now();
  return {
    id: newId(),
    name: entry.name,
    color: SUBJECT_COLORS[entry.colorSlot] ?? SUBJECT_COLORS[0],
    icon: entry.icon,
    semester: entry.semester,
    year: DEGREE_YEAR,
    curriculumKey: entry.key,
    artKey: entry.artKey,
    academicYear,
    importance: entry.importance,
    difficulty: entry.difficulty,
    targetMastery: 85,
    notes: entry.note ?? '',
    archived: false,
    order,
    createdAt: t,
    updatedAt: t,
  };
}

function toChapter(
  topic: CurriculumTopic,
  subject: Subject,
  order: number,
  parentChapterId?: string,
): Chapter {
  const t = now();
  const kind = topic.kind ?? 'topic';
  return {
    id: newId(),
    subjectId: subject.id,
    name: topic.name,
    kind,
    parentChapterId,
    professor: topic.professor,
    curriculumKey: topic.key,
    description: topic.description ?? '',
    importance: topic.importance ?? subject.importance,
    difficulty: topic.difficulty ?? subject.difficulty,
    // Sections hold no study time of their own until topics are added inside.
    estimatedHours: kind === 'section' ? 0 : (topic.estimatedHours ?? 6),
    targetMastery: 85,
    mastery: 0,
    selfRating: 0,
    selfRatingCount: 0,
    status: 'not_started',
    revisionIntervalDays: 0,
    revisionEase: 2.5,
    revisionCount: 0,
    postponeCount: 0,
    order,
    tags: [],
    notes: '',
    archived: false,
    createdAt: t,
    updatedAt: t,
  };
}

/**
 * Writes any missing curriculum subjects/topics. Existing records are matched
 * by `curriculumKey` and left completely untouched.
 */
export async function seedCurriculum(academicYear: string): Promise<{
  subjectsAdded: number;
  chaptersAdded: number;
}> {
  return withDb(async () =>
    db.transaction('rw', [db.subjects, db.chapters], async () => {
      const existingSubjects = await db.subjects.toArray();
      const byKey = new Map(
        existingSubjects.filter((s) => s.curriculumKey).map((s) => [s.curriculumKey!, s]),
      );
      const existingChapters = await db.chapters.toArray();
      const chapterKeys = new Set(
        existingChapters.filter((c) => c.curriculumKey).map((c) => c.curriculumKey!),
      );

      let subjectsAdded = 0;
      let chaptersAdded = 0;
      const newSubjects: Subject[] = [];
      const newChapters: Chapter[] = [];

      YEAR_2_CURRICULUM.forEach((entry, index) => {
        let subject = byKey.get(entry.key);
        if (!subject) {
          subject = toSubject(entry, index, academicYear);
          newSubjects.push(subject);
          subjectsAdded += 1;
        }

        entry.topics.forEach((topic, topicIndex) => {
          if (chapterKeys.has(topic.key)) return;
          const chapter = toChapter(topic, subject!, topicIndex);
          newChapters.push(chapter);
          chaptersAdded += 1;

          for (const [childIndex, child] of (topic.children ?? []).entries()) {
            if (chapterKeys.has(child.key)) continue;
            newChapters.push(toChapter(child, subject!, childIndex, chapter.id));
            chaptersAdded += 1;
          }
        });
      });

      if (newSubjects.length) await db.subjects.bulkPut(newSubjects);
      if (newChapters.length) await db.chapters.bulkPut(newChapters);
      return { subjectsAdded, chaptersAdded };
    }),
  );
}

/* -------------------------------------------------------------------------- *
 * Academic periods
 * -------------------------------------------------------------------------- */

export interface PeriodSetup {
  summerStart: DateKey;
  /** When university resumes — the end of the summer period. */
  universityStart: DateKey;
  /** Optional precise Semester 1 start, if known. */
  semester1Start?: DateKey;
  semester1End?: DateKey;
  semester2Start?: DateKey;
  semester2End?: DateKey;
}

/**
 * The default academic calendar: summer runs until university resumes in early
 * October, Semester 1 runs to late January, Semester 2 from February to June.
 *
 * These are **defaults, not constants**. Nothing in the app hard-codes a
 * university start date; every boundary here is editable in onboarding and in
 * settings, and the roadmap recalculates from whatever the student enters.
 */
export function defaultPeriodSetup(): PeriodSetup {
  const today = todayKey();
  const year = Number(today.slice(0, 4));
  const month = Number(today.slice(5, 7));
  // Past early October already? Then the next resumption is next year.
  const resumeYear = month >= 10 ? year + 1 : year;
  const universityStart = `${resumeYear}-10-05`;
  return {
    summerStart: today,
    universityStart,
    semester1Start: universityStart,
    semester1End: `${resumeYear + 1}-01-31`,
    semester2Start: `${resumeYear + 1}-02-10`,
    semester2End: `${resumeYear + 1}-06-15`,
  };
}

/**
 * Creates the three periods the student's year is made of: the summer they are
 * in now, and the two Year 2 semesters that follow. Only summer is active —
 * the app must not behave as though classes have started.
 */
export async function seedPeriods(setup: PeriodSetup): Promise<AcademicPeriod[]> {
  const t = now();
  const s1Start = setup.semester1Start ?? setup.universityStart;
  const s1End = setup.semester1End ?? addMonthsKey(s1Start, 4);
  const s2Start = setup.semester2Start ?? addDaysKey(s1End, 10);
  const s2End = setup.semester2End ?? addMonthsKey(s2Start, 4);

  const periods: AcademicPeriod[] = [
    {
      id: newId(),
      type: 'summer',
      name: `Year ${DEGREE_YEAR} — Summer preparation`,
      startDate: setup.summerStart,
      endDate: addDaysKey(setup.universityStart, -1),
      resumeDate: setup.universityStart,
      semesterStartDate: setup.semester1Start,
      year: DEGREE_YEAR,
      status: 'active',
      createdAt: t,
      updatedAt: t,
    },
    {
      id: newId(),
      type: 'semester',
      name: `Year ${DEGREE_YEAR} — Semester 1`,
      startDate: s1Start,
      endDate: s1End,
      year: DEGREE_YEAR,
      semester: 1,
      status: 'upcoming',
      createdAt: t,
      updatedAt: t,
    },
    {
      id: newId(),
      type: 'semester',
      name: `Year ${DEGREE_YEAR} — Semester 2`,
      startDate: s2Start,
      endDate: s2End,
      year: DEGREE_YEAR,
      semester: 2,
      status: 'upcoming',
      createdAt: t,
      updatedAt: t,
    },
  ];

  await withDb(() => db.periods.bulkPut(periods));
  return periods;
}

/**
 * First-launch bootstrap. Safe to call repeatedly: it seeds the curriculum
 * only once and never disturbs existing periods.
 */
export async function ensureCurriculum(): Promise<void> {
  const settings = await getSettings();
  if (settings.curriculumSeeded) return;

  const academicYear = settings.academicYear || defaultAcademicYearLabel();
  await seedCurriculum(academicYear);

  const periodCount = await db.periods.count();
  if (periodCount === 0) await seedPeriods(defaultPeriodSetup());

  await updateSettings({
    curriculumSeeded: true,
    academicYear,
    degreeYear: DEGREE_YEAR,
    degreeLength: DEGREE_LENGTH,
  });
}

export function defaultAcademicYearLabel(): string {
  const today = todayKey();
  const year = Number(today.slice(0, 4));
  const month = Number(today.slice(5, 7));
  const start = month >= 9 ? year : year - 1;
  return `${start}/${start + 1}`;
}

/**
 * Re-applies the curriculum after the student has deleted parts of it, without
 * touching anything they still have. Exposed in Settings as "restore missing
 * curriculum items".
 */
export async function restoreCurriculum(): Promise<{ subjectsAdded: number; chaptersAdded: number }> {
  const settings = await getSettings();
  return seedCurriculum(settings.academicYear || defaultAcademicYearLabel());
}
