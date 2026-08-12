/**
 * Domain types.
 *
 * Design rules followed throughout this file:
 *
 * 1. Dates that represent a *point in time* (when something happened) are
 *    stored as epoch milliseconds (`number`). Dates that represent a *calendar
 *    day* (a deadline, a plan, a log entry) are stored as `YYYY-MM-DD` strings
 *    so they are immune to timezone drift and device clock changes.
 * 2. Nothing derivable is stored. Focused minutes, accuracy, subject progress
 *    and study hours are all computed from sessions/answers by the domain
 *    layer. The only "computed" value that is persisted is chapter mastery,
 *    because it is a decaying, evidence-accumulating value whose history
 *    cannot be reconstructed from a single snapshot.
 * 3. No enums (the build uses `erasableSyntaxOnly`); unions + const maps.
 */

export type ID = string;

/** `YYYY-MM-DD` in the user's local calendar. */
export type DateKey = string;
/** `YYYY-MM` */
export type MonthKey = string;
/** `YYYY-Www` (ISO-like, but week start honours the user's setting). */
export type WeekKey = string;

/* ========================================================================== *
 * Profile & settings
 * ========================================================================== */

export type Strictness = 'gentle' | 'balanced' | 'strict';
export type ThemePref = 'light' | 'dark' | 'system';

export interface StudyBlock {
  id: ID;
  label: string;
  /** Minutes from midnight, e.g. 8:00 => 480. */
  startMin: number;
  endMin: number;
  /** 0 = Sunday … 6 = Saturday. Empty means every day. */
  days: number[];
}

export interface Settings {
  id: 1;
  name: string;
  university: string;
  academicYear: string;
  /** Current degree year (2) and programme length (7) — drives labelling. */
  degreeYear: number;
  degreeLength: number;
  /** True once the Year 2 curriculum has been seeded, so it seeds only once. */
  curriculumSeeded: boolean;
  /** Curriculum topics the student chose to cover during summer. */
  summerTopicIds: ID[];
  themePref: ThemePref;
  /** 0 = Sunday, 1 = Monday. */
  firstDayOfWeek: 0 | 1;
  dateFormat: 'dmy' | 'mdy' | 'iso';

  dailyMinimumMinutes: number;
  dailyTargetMinutes: number;
  dailyExcellentMinutes: number;

  strictness: Strictness;
  studyBlocks: StudyBlock[];

  defaultSessionMinutes: number;
  breakMinutes: number;
  /** Preferred session lengths offered in the picker. */
  sessionPresets: number[];
  tickSound: boolean;
  keepScreenAwake: boolean;

  longTermObjective: string;
  longTermNotes: string;

  notificationsEnabled: boolean;
  notifyRevisionDue: boolean;
  notifyDailyTarget: boolean;
  notifyWeeklyReview: boolean;

  onboardingCompleted: boolean;
  /** Last onboarding step reached, so a partial setup can be resumed. */
  onboardingStep: number;

  disciplineModeDefault: boolean;
  createdAt: number;
  updatedAt: number;
}

/* ========================================================================== *
 * Academic periods — drives the whole home-screen adaptation
 * ========================================================================== */

export type PeriodType = 'summer' | 'semester' | 'exam' | 'vacation';
export type PeriodStatus = 'upcoming' | 'active' | 'archived';

export interface AcademicPeriod {
  id: ID;
  type: PeriodType;
  name: string;
  startDate: DateKey;
  endDate: DateKey;
  /** For a summer period: when university actually resumes. */
  resumeDate?: DateKey;
  /** Optional precise semester start, if the student knows it. */
  semesterStartDate?: DateKey;
  /** Degree year this period belongs to (2 for Year 2). */
  year?: number;
  /** For `type: 'semester'`, which semester's curriculum this period teaches. */
  semester?: SemesterNumber;
  status: PeriodStatus;
  /** Snapshot written when the period is archived (see periods.ts). */
  summary?: PeriodSummary;
  createdAt: number;
  updatedAt: number;
}

export interface PeriodSummary {
  archivedAt: number;
  focusedMinutes: number;
  sessions: number;
  studyDays: number;
  chaptersCompleted: number;
  chaptersTotal: number;
  questionsAnswered: number;
  questionAccuracy: number;
  averageMastery: number;
  goalsCompleted: number;
  goalsTotal: number;
  weakAreas: string[];
}

/* ========================================================================== *
 * Subjects & chapters
 * ========================================================================== */

/** Semester 1 or Semester 2 of the academic year. */
export type SemesterNumber = 1 | 2;

export interface Subject {
  id: ID;
  name: string;
  color: string;
  icon: string;
  /**
   * Which semester this subject is taught in. A subject taught in both
   * semesters (Anatomy, Physiology) exists as two records, because its
   * topics, timeline, mastery and progress are genuinely per-semester —
   * that is also exactly how the curriculum screen presents them.
   */
  semester: SemesterNumber;
  /** Degree year, e.g. 2 for Year 2 of the 7-year programme. */
  year: number;
  /**
   * Stable identifier from the seeded curriculum (`y2-s1-anatomy`). Lets the
   * app recognise a curriculum subject after the student renames it, and keeps
   * re-seeding idempotent. Absent on subjects the student created themselves.
   */
  curriculumKey?: string;
  /** Artwork key resolved by `subjectArtFor` — never a photograph URL. */
  artKey?: string;
  academicYear: string;
  /** 1 (peripheral) … 5 (decisive for the promotion ranking). */
  importance: number;
  /** 1 (easy) … 5 (brutal). */
  difficulty: number;
  targetMastery: number;
  notes: string;
  archived: boolean;
  order: number;
  periodId?: ID;
  createdAt: number;
  updatedAt: number;
}

export type ChapterStatus =
  | 'not_started'
  | 'planned'
  | 'in_progress'
  | 'completed'
  | 'needs_revision'
  | 'mastered';

export const CHAPTER_STATUSES: ChapterStatus[] = [
  'not_started',
  'planned',
  'in_progress',
  'completed',
  'needs_revision',
  'mastered',
];

/**
 * What a chapter record represents.
 *
 * - `topic`    — a real study object with mastery, a timeline and revision.
 * - `section`  — an organisational container that is not itself studied
 *                (Biochemistry's professor sections; Embryology's "All
 *                Systems"). Sections are excluded from planning and from
 *                mastery averages until they contain topics.
 * - `lecture`  — a single lecture nested under a topic or section.
 */
export type ChapterKind = 'topic' | 'section' | 'lecture';

export interface Chapter {
  id: ID;
  subjectId: ID;
  name: string;
  kind: ChapterKind;
  /** Nesting: a lecture under a topic, or a topic under a professor section. */
  parentChapterId?: ID;
  /** Teaching staff, so Biochemistry content can be filed by professor. */
  professor?: string;
  /** Stable curriculum identifier; absent on student-created chapters. */
  curriculumKey?: string;
  description: string;
  importance: number;
  difficulty: number;
  estimatedHours: number;
  targetMastery: number;
  /** 0–100. Evidence driven — see domain/mastery.ts. Never set by hand. */
  mastery: number;
  /** Raw self-assessment average (1–5) kept separately as one evidence source. */
  selfRating: number;
  selfRatingCount: number;
  status: ChapterStatus;
  startDate?: DateKey;
  targetDate?: DateKey;
  completedDate?: DateKey;
  lastStudiedAt?: number;
  /** Spaced repetition state (see domain/revision.ts). */
  nextRevisionAt?: DateKey;
  revisionIntervalDays: number;
  revisionEase: number;
  revisionCount: number;
  /** Times the student pushed this chapter out of a daily plan. */
  postponeCount: number;
  lastPostponedAt?: number;
  order: number;
  tags: string[];
  notes: string;
  archived: boolean;
  createdAt: number;
  updatedAt: number;
}

/* ========================================================================== *
 * Concepts & the knowledge graph
 * ========================================================================== */

export interface Concept {
  id: ID;
  name: string;
  description: string;
  subjectId?: ID;
  chapterId?: ID;
  tags: string[];
  createdAt: number;
  updatedAt: number;
}

export interface ConceptLink {
  id: ID;
  fromId: ID;
  toId: ID;
  /** e.g. "converts to", "stimulates", "inhibits", "causes". */
  label: string;
  createdAt: number;
}

/* ========================================================================== *
 * Goals
 * ========================================================================== */

export type GoalScope = 'longterm' | 'month' | 'week' | 'day';
export type GoalCategory = 'academic' | 'study' | 'personal';
export type GoalStatus = 'active' | 'completed' | 'abandoned';

/**
 * How a goal's progress is measured. `manual` goals are ticked by hand;
 * everything else is recomputed from real stored data on every render, so a
 * goal can never drift away from what actually happened.
 */
export type GoalMetric =
  | 'manual'
  | 'focus_minutes'
  | 'chapters_completed'
  | 'questions_answered'
  | 'question_accuracy'
  | 'study_days'
  | 'sessions'
  | 'revisions'
  | 'flashcards_reviewed'
  | 'mastery_average';

export interface Goal {
  id: ID;
  scope: GoalScope;
  /** `2026-08` | `2026-W33` | `2026-08-12` | `longterm`. */
  periodKey: string;
  title: string;
  detail: string;
  category: GoalCategory;
  metric: GoalMetric;
  target: number;
  unit: string;
  deadline?: DateKey;
  /** 1 (nice to have) … 5 (non-negotiable). */
  priority: number;
  /** Only used when metric === 'manual'. */
  manualProgress: number;
  manualDone: boolean;
  status: GoalStatus;
  subjectIds: ID[];
  chapterIds: ID[];
  parentGoalId?: ID;
  order: number;
  createdAt: number;
  updatedAt: number;
  completedAt?: number;
}

/* ========================================================================== *
 * Daily plan
 * ========================================================================== */

export type TaskStatus = 'pending' | 'done' | 'postponed' | 'skipped';

export interface PlanTask {
  id: ID;
  chapterId?: ID;
  subjectId?: ID;
  /** Free-text tasks are allowed ("Review lecture slides"). */
  title: string;
  sessionType: SessionType;
  minutes: number;
  /** Human-readable justification produced by the planner. */
  reasons: string[];
  score: number;
  status: TaskStatus;
  isPrimary: boolean;
  sessionIds: ID[];
  order: number;
}

export interface DailyPlan {
  id: ID;
  date: DateKey;
  /** Minutes the student said they actually have today. */
  availableMinutes: number;
  tasks: PlanTask[];
  generatedAt: number;
  /** True once the student edited it — the planner then stops overwriting it. */
  customised: boolean;
  note: string;
  updatedAt: number;
}

/* ========================================================================== *
 * Study sessions — the heart of the system
 * ========================================================================== */

export type SessionType =
  | 'deep_study'
  | 'revision'
  | 'mcq'
  | 'flashcards'
  | 'reading'
  | 'active_recall'
  | 'mock_exam'
  | 'clinical_review';

export const SESSION_TYPES: SessionType[] = [
  'deep_study',
  'revision',
  'mcq',
  'flashcards',
  'reading',
  'active_recall',
  'mock_exam',
  'clinical_review',
];

export type SessionStatus = 'active' | 'completed' | 'abandoned';
export type CompletionLevel = 'completed' | 'partial' | 'not_completed';

/**
 * A contiguous stretch of *focused* work. Pauses are simply the gaps between
 * segments, which is what makes focused time impossible to fake by leaving a
 * timer running: nothing accrues while paused.
 */
export interface FocusSegment {
  start: number;
  /** Undefined while the segment is still running. */
  end?: number;
}

export interface StudySession {
  id: ID;
  chapterId?: ID;
  subjectId?: ID;
  planTaskId?: ID;
  title: string;
  type: SessionType;
  purpose: string;
  plannedMinutes: number;
  startedAt: number;
  endedAt?: number;
  segments: FocusSegment[];
  status: SessionStatus;
  completion?: CompletionLevel;
  /** 1–5 self-assessment captured at the end of the session. */
  masteryRating?: number;
  distractions: number;
  note: string;
  /** Free-text produced during the active-recall prompt. */
  recallText?: string;
  /** Started from the "I don't feel like studying" escape hatch. */
  emergency: boolean;
  /** The student chose to keep going after the emergency block elapsed. */
  continuedAfterEmergency: boolean;
  disciplineMode: boolean;
  date: DateKey;
  createdAt: number;
  updatedAt: number;
}

/* ========================================================================== *
 * Revision
 * ========================================================================== */

export type RevisionQuality = 'poor' | 'okay' | 'good' | 'very_good' | 'excellent';

export interface Revision {
  id: ID;
  chapterId: ID;
  dueDate: DateKey;
  completedAt?: number;
  quality?: RevisionQuality;
  intervalDays: number;
  ease: number;
  sessionId?: ID;
  createdAt: number;
}

/* ========================================================================== *
 * Flashcards
 * ========================================================================== */

export interface Flashcard {
  id: ID;
  front: string;
  back: string;
  subjectId?: ID;
  chapterId?: ID;
  conceptId?: ID;
  difficulty: number;
  /** 0–100 rolling confidence. */
  confidence: number;
  ease: number;
  intervalDays: number;
  dueDate: DateKey;
  lastReviewedAt?: number;
  reps: number;
  lapses: number;
  tags: string[];
  suspended: boolean;
  createdAt: number;
  updatedAt: number;
}

/* ========================================================================== *
 * Questions, answers, mistakes, exams
 * ========================================================================== */

export interface Question {
  id: ID;
  stem: string;
  options: string[];
  /** Indices of correct options — supports single and multiple answers. */
  correct: number[];
  explanation: string;
  subjectId?: ID;
  chapterId?: ID;
  conceptId?: ID;
  difficulty: number;
  tags: string[];
  source: string;
  createdAt: number;
  updatedAt: number;
}

export interface Answer {
  id: ID;
  questionId: ID;
  selected: number[];
  correct: boolean;
  timeMs: number;
  attemptId?: ID;
  sessionId?: ID;
  date: DateKey;
  at: number;
}

export interface Mistake {
  id: ID;
  questionId: ID;
  subjectId?: ID;
  chapterId?: ID;
  missCount: number;
  firstMissedAt: number;
  lastMissedAt: number;
  resolved: boolean;
  resolvedAt?: number;
  note: string;
}

export type ExamKind = 'real' | 'mock';

export interface Exam {
  id: ID;
  name: string;
  kind: ExamKind;
  date: DateKey;
  subjectIds: ID[];
  chapterIds: ID[];
  importance: number;
  durationMinutes: number;
  questionCount: number;
  note: string;
  archived: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface ExamAttempt {
  id: ID;
  examId?: ID;
  name: string;
  questionIds: ID[];
  /** questionId -> selected option indices. */
  responses: Record<ID, number[]>;
  flagged: ID[];
  /** questionId -> ms spent. */
  timePerQuestion: Record<ID, number>;
  startedAt: number;
  endedAt?: number;
  durationMinutes: number;
  submitted: boolean;
  score: number;
  total: number;
  date: DateKey;
}

/* ========================================================================== *
 * Notes, resources, files, voice notes
 * ========================================================================== */

export interface Note {
  id: ID;
  title: string;
  /** Sanitised HTML from the rich text editor. */
  html: string;
  /** Plain-text mirror, kept for fast global search. */
  text: string;
  subjectId?: ID;
  chapterId?: ID;
  conceptId?: ID;
  tags: string[];
  pinned: boolean;
  createdAt: number;
  updatedAt: number;
}

export type ResourceType = 'pdf' | 'image' | 'video' | 'youtube' | 'document' | 'audio' | 'link';

export interface Resource {
  id: ID;
  title: string;
  type: ResourceType;
  url?: string;
  fileId?: ID;
  subjectId?: ID;
  chapterId?: ID;
  conceptId?: ID;
  note: string;
  tags: string[];
  createdAt: number;
  updatedAt: number;
}

/** Binary payloads live in their own table so record reads stay cheap. */
export interface StoredFile {
  id: ID;
  name: string;
  mime: string;
  size: number;
  blob: Blob;
  createdAt: number;
}

export interface VoiceNote {
  id: ID;
  title: string;
  fileId: ID;
  durationMs: number;
  subjectId?: ID;
  chapterId?: ID;
  conceptId?: ID;
  createdAt: number;
  updatedAt: number;
}

/* ========================================================================== *
 * Clinical logbook
 * ========================================================================== */

export interface ClinicalLog {
  id: ID;
  date: DateKey;
  location: string;
  department: string;
  supervisor: string;
  hours: number;
  activities: string;
  skillsObserved: string[];
  skillsPerformed: string[];
  notes: string;
  reflection: string;
  createdAt: number;
  updatedAt: number;
}

/* ========================================================================== *
 * Behavioural events & reviews
 * ========================================================================== */

export type BehaviourKind =
  | 'postponed'
  | 'abandoned'
  | 'emergency_started'
  | 'emergency_continued'
  | 'emergency_stopped'
  | 'avoidance_admitted'
  | 'break_taken'
  | 'plan_regenerated'
  | 'recovery_accepted';

export interface BehaviourEvent {
  id: ID;
  kind: BehaviourKind;
  at: number;
  date: DateKey;
  chapterId?: ID;
  subjectId?: ID;
  sessionId?: ID;
  taskId?: ID;
  note: string;
}

export interface DayReview {
  id: ID;
  date: DateKey;
  plannedMinutes: number;
  focusedMinutes: number;
  goalsCompleted: number;
  goalsTotal: number;
  bestSubjectId?: ID;
  weakestSubjectId?: ID;
  mostPostponed?: string;
  tomorrowPriority?: string;
  gaveBest?: boolean;
  note: string;
  createdAt: number;
}

export interface PeriodicReview {
  id: ID;
  kind: 'week' | 'month';
  /** WeekKey or MonthKey. */
  periodKey: string;
  acknowledgedAt: number;
  note: string;
  /** Priorities the student accepted for the next period. */
  nextPriorities: string[];
}

/* ========================================================================== *
 * Cross-cutting helpers
 * ========================================================================== */

export type HealthState = 'on_track' | 'slightly_behind' | 'at_risk' | 'critical' | 'completed';

export interface Health {
  state: HealthState;
  /** 0–1, where 1 is exactly on or ahead of the required pace. */
  ratio: number;
  message: string;
}
