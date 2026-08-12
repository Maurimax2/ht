/**
 * ============================================================================
 * YEAR 2 CURRICULUM — 7-year medical degree
 * ============================================================================
 *
 * This is the student's **actual** curriculum, transcribed exactly as given.
 * It ships preloaded so the app is useful on first launch rather than being an
 * empty shell the student has to fill in by hand.
 *
 * ## Rules this file obeys
 *
 * 1. **Nothing is invented.** Every subject and topic below came from the
 *    student. No extra subjects, no guessed chapter lists, no reordering.
 * 2. **Semester 1 and Semester 2 are separate.** Anatomy and Physiology are
 *    taught in both, so each exists as its own subject record per semester —
 *    their topics, timelines and progress are genuinely independent.
 * 3. **Containers are marked, not faked.** Biochemistry is organised by
 *    professor and Embryology's "All Systems" is a broad area; both are
 *    `section` records that hold future lectures/systems rather than
 *    pretending to be studiable topics with fabricated sub-content.
 * 4. **Everything is editable.** `curriculumKey` exists so the app can still
 *    recognise a seeded item after the student renames, retimes or extends it,
 *    and so re-seeding never duplicates anything.
 *
 * Estimated hours are the one genuinely derived value here: they are a rough
 * default proportional to topic breadth, present only so the planner has
 * something to reason about on day one. They are editable and the UI says so.
 */
import type { ChapterKind, SemesterNumber } from './types';

export interface CurriculumTopic {
  key: string;
  name: string;
  kind?: ChapterKind;
  /** Nested items — lectures under a topic, or systems under a broad area. */
  children?: CurriculumTopic[];
  professor?: string;
  description?: string;
  estimatedHours?: number;
  difficulty?: number;
  importance?: number;
}

export interface CurriculumSubject {
  key: string;
  name: string;
  semester: SemesterNumber;
  /** Slot index into the validated categorical palette. */
  colorSlot: number;
  artKey: string;
  icon: string;
  importance: number;
  difficulty: number;
  /** Shown on the subject card when the topic list is deliberately open. */
  note?: string;
  topics: CurriculumTopic[];
}

export const DEGREE_YEAR = 2;
export const DEGREE_LENGTH = 7;

/* ========================================================================== *
 * SEMESTER 1
 * ========================================================================== */

const SEMESTER_1: CurriculumSubject[] = [
  {
    key: 'y2-s1-anatomy',
    name: 'Anatomy',
    semester: 1,
    colorSlot: 0,
    artKey: 'anatomy',
    icon: 'anatomy',
    importance: 5,
    difficulty: 4,
    topics: [
      { key: 'y2-s1-anatomy-neuroanatomy', name: 'Neuroanatomy', estimatedHours: 14, difficulty: 5 },
      { key: 'y2-s1-anatomy-head', name: 'Head', estimatedHours: 10, difficulty: 4 },
      { key: 'y2-s1-anatomy-neck', name: 'Neck', estimatedHours: 8, difficulty: 4 },
    ],
  },
  {
    key: 'y2-s1-physiology',
    name: 'Physiology',
    semester: 1,
    colorSlot: 1,
    artKey: 'physiology',
    icon: 'physiology',
    importance: 5,
    difficulty: 4,
    topics: [
      {
        key: 'y2-s1-physio-endocrine',
        name: 'Endocrine Physiology',
        estimatedHours: 12,
        difficulty: 4,
      },
      { key: 'y2-s1-physio-renal', name: 'Renal Physiology', estimatedHours: 12, difficulty: 4 },
    ],
  },
  {
    key: 'y2-s1-histology',
    name: 'Histology',
    semester: 1,
    colorSlot: 2,
    artKey: 'histology',
    icon: 'microscope',
    importance: 4,
    difficulty: 3,
    topics: [
      { key: 'y2-s1-histo-urinary', name: 'Urinary System', estimatedHours: 5 },
      {
        key: 'y2-s1-histo-accessory-glands',
        name: 'Digestive Accessory Glands',
        estimatedHours: 5,
      },
      { key: 'y2-s1-histo-respiratory', name: 'Respiratory System', estimatedHours: 5 },
      { key: 'y2-s1-histo-skin', name: 'Skin and Appendages', estimatedHours: 4 },
      { key: 'y2-s1-histo-digestive', name: 'Digestive System', estimatedHours: 6 },
      { key: 'y2-s1-histo-endocrine', name: 'Endocrine System', estimatedHours: 5 },
      { key: 'y2-s1-histo-lymphoid', name: 'Lymphoid System', estimatedHours: 5 },
    ],
  },
  {
    key: 'y2-s1-biochemistry',
    name: 'Biochemistry',
    semester: 1,
    colorSlot: 3,
    artKey: 'biochemistry',
    icon: 'molecule',
    importance: 4,
    difficulty: 4,
    note: 'Organised by professor. Add lectures under each section as the course runs.',
    topics: [
      {
        key: 'y2-s1-biochem-kebir',
        name: 'Prof. Kebir',
        kind: 'section',
        professor: 'Prof. Kebir',
        description: 'Biochemistry content taught by Prof. Kebir. Add lectures here.',
      },
      {
        key: 'y2-s1-biochem-khadjetou-ba',
        name: 'Prof. Khadjetou Ba',
        kind: 'section',
        professor: 'Prof. Khadjetou Ba',
        description: 'Biochemistry content taught by Prof. Khadjetou Ba. Add lectures here.',
      },
    ],
  },
  {
    key: 'y2-s1-module-sante',
    name: 'Module Santé',
    semester: 1,
    colorSlot: 4,
    artKey: 'publichealth',
    icon: 'shield',
    importance: 3,
    difficulty: 2,
    note: 'Course content is added as the module is delivered.',
    topics: [
      {
        key: 'y2-s1-module-sante-content',
        name: 'Course content',
        kind: 'section',
        description: 'Add the individual courses of Module Santé here as they are given.',
      },
    ],
  },
  {
    key: 'y2-s1-english',
    name: 'English',
    semester: 1,
    colorSlot: 5,
    artKey: 'language',
    icon: 'book',
    importance: 2,
    difficulty: 2,
    note: 'Expand with units, vocabulary and medical-English work as needed.',
    topics: [
      {
        key: 'y2-s1-english-content',
        name: 'Course content',
        kind: 'section',
        description: 'Add English units and materials here.',
      },
    ],
  },
];

/* ========================================================================== *
 * SEMESTER 2
 * ========================================================================== */

const SEMESTER_2: CurriculumSubject[] = [
  {
    key: 'y2-s2-anatomy',
    name: 'Anatomy',
    semester: 2,
    colorSlot: 0,
    artKey: 'anatomy',
    icon: 'anatomy',
    importance: 5,
    difficulty: 4,
    topics: [
      { key: 'y2-s2-anatomy-kidney', name: 'Kidney', estimatedHours: 8, difficulty: 4 },
      {
        key: 'y2-s2-anatomy-pelvis',
        name: 'Pelvis / Urogenital Anatomy',
        estimatedHours: 12,
        difficulty: 5,
      },
    ],
  },
  {
    key: 'y2-s2-physiology',
    name: 'Physiology',
    semester: 2,
    colorSlot: 1,
    artKey: 'physiology',
    icon: 'physiology',
    importance: 5,
    difficulty: 5,
    topics: [
      { key: 'y2-s2-physio-neuro', name: 'Neurophysiology', estimatedHours: 16, difficulty: 5 },
    ],
  },
  {
    key: 'y2-s2-embryology',
    name: 'Embryology',
    semester: 2,
    colorSlot: 6,
    artKey: 'embryology',
    icon: 'embryo',
    importance: 4,
    difficulty: 4,
    note: '"All Systems" is a broad area — add the individual systems inside it.',
    topics: [
      {
        key: 'y2-s2-embryo-all-systems',
        name: 'All Systems',
        kind: 'section',
        description:
          'Broad area covering the development of all systems. Add each system as a topic inside it.',
      },
    ],
  },
  {
    key: 'y2-s2-biophysics',
    name: 'Biophysics',
    semester: 2,
    colorSlot: 7,
    artKey: 'biophysics',
    icon: 'radioactive',
    importance: 3,
    difficulty: 4,
    topics: [
      {
        key: 'y2-s2-biophys-radioactivity',
        name: 'Radioactive Atoms / Radioactivity',
        estimatedHours: 10,
        difficulty: 4,
      },
    ],
  },
];

export const YEAR_2_CURRICULUM: CurriculumSubject[] = [...SEMESTER_1, ...SEMESTER_2];

export function curriculumForSemester(semester: SemesterNumber): CurriculumSubject[] {
  return YEAR_2_CURRICULUM.filter((s) => s.semester === semester);
}

/** Flat list of every studiable topic (sections excluded) for pickers. */
export function curriculumTopics(): Array<{ subject: CurriculumSubject; topic: CurriculumTopic }> {
  const out: Array<{ subject: CurriculumSubject; topic: CurriculumTopic }> = [];
  for (const subject of YEAR_2_CURRICULUM) {
    for (const topic of subject.topics) {
      if ((topic.kind ?? 'topic') === 'topic') out.push({ subject, topic });
    }
  }
  return out;
}

export function semesterLabel(semester: SemesterNumber): string {
  return `Semester ${semester}`;
}
