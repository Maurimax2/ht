import Dexie, { type EntityTable } from 'dexie';
import type {
  AcademicPeriod,
  Answer,
  BehaviourEvent,
  Chapter,
  ClinicalLog,
  Concept,
  ConceptLink,
  DailyPlan,
  DayReview,
  Exam,
  ExamAttempt,
  Flashcard,
  Goal,
  Mistake,
  Note,
  PeriodicReview,
  Question,
  Resource,
  Revision,
  Settings,
  StoredFile,
  StudySession,
  Subject,
  VoiceNote,
} from './types';

/**
 * The local database.
 *
 * Everything lives in IndexedDB. There is no server in the critical path: the
 * timer, planner, goals, notes, flashcards, questions and analytics all read
 * and write here, which is what makes the app fully usable offline.
 *
 * Indexes are declared for exactly the access patterns the app uses — mostly
 * "by day", "by chapter" and "by due date". Compound indexes are avoided
 * unless a screen actually needs one, because every index costs write time.
 */
export class StudyDB extends Dexie {
  settings!: EntityTable<Settings, 'id'>;
  periods!: EntityTable<AcademicPeriod, 'id'>;
  subjects!: EntityTable<Subject, 'id'>;
  chapters!: EntityTable<Chapter, 'id'>;
  concepts!: EntityTable<Concept, 'id'>;
  conceptLinks!: EntityTable<ConceptLink, 'id'>;
  goals!: EntityTable<Goal, 'id'>;
  dailyPlans!: EntityTable<DailyPlan, 'id'>;
  sessions!: EntityTable<StudySession, 'id'>;
  revisions!: EntityTable<Revision, 'id'>;
  flashcards!: EntityTable<Flashcard, 'id'>;
  questions!: EntityTable<Question, 'id'>;
  answers!: EntityTable<Answer, 'id'>;
  mistakes!: EntityTable<Mistake, 'id'>;
  exams!: EntityTable<Exam, 'id'>;
  examAttempts!: EntityTable<ExamAttempt, 'id'>;
  notes!: EntityTable<Note, 'id'>;
  resources!: EntityTable<Resource, 'id'>;
  files!: EntityTable<StoredFile, 'id'>;
  voiceNotes!: EntityTable<VoiceNote, 'id'>;
  clinicalLogs!: EntityTable<ClinicalLog, 'id'>;
  behaviour!: EntityTable<BehaviourEvent, 'id'>;
  dayReviews!: EntityTable<DayReview, 'id'>;
  periodicReviews!: EntityTable<PeriodicReview, 'id'>;

  constructor() {
    super('anaja-study-v2');

    this.version(1).stores({
      settings: 'id',
      periods: 'id, type, status, startDate, endDate',
      subjects: 'id, name, archived, order, periodId',
      chapters:
        'id, subjectId, status, targetDate, startDate, nextRevisionAt, lastStudiedAt, archived, order',
      concepts: 'id, name, subjectId, chapterId',
      conceptLinks: 'id, fromId, toId',
      goals: 'id, scope, periodKey, status, deadline, parentGoalId, [scope+periodKey]',
      dailyPlans: 'id, &date',
      sessions: 'id, date, chapterId, subjectId, status, startedAt, type',
      revisions: 'id, chapterId, dueDate, completedAt',
      flashcards: 'id, chapterId, subjectId, conceptId, dueDate, suspended',
      questions: 'id, chapterId, subjectId, conceptId, difficulty',
      answers: 'id, questionId, date, attemptId, at',
      mistakes: 'id, &questionId, chapterId, subjectId, resolved',
      exams: 'id, date, kind, archived',
      examAttempts: 'id, examId, date, submitted',
      notes: 'id, chapterId, subjectId, conceptId, updatedAt, pinned',
      resources: 'id, chapterId, subjectId, conceptId, type',
      files: 'id',
      voiceNotes: 'id, chapterId, subjectId, conceptId, createdAt',
      clinicalLogs: 'id, date, department',
      behaviour: 'id, kind, date, chapterId, at',
      dayReviews: 'id, &date',
      periodicReviews: 'id, kind, periodKey, [kind+periodKey]',
    });
  }
}

export const db = new StudyDB();

/**
 * Wraps a write in a friendly error. IndexedDB failures (quota exceeded,
 * private-mode restrictions, a blocked upgrade) must never surface as raw
 * technical text — see the error handling rules in `lib/errors.ts`.
 */
export async function withDb<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (error) {
    throw toFriendlyDbError(error);
  }
}

export class FriendlyError extends Error {
  detail: string;
  constructor(message: string, detail = '') {
    super(message);
    this.name = 'FriendlyError';
    this.detail = detail;
  }
}

export function toFriendlyDbError(error: unknown): FriendlyError {
  const name = (error as { name?: string } | null)?.name ?? '';
  const detail = error instanceof Error ? error.message : String(error);

  if (name === 'QuotaExceededError') {
    return new FriendlyError(
      'Your device is out of storage space, so that change could not be saved. Your existing data is safe. Free some space and try again.',
      detail,
    );
  }
  if (name === 'VersionError' || name === 'UpgradeError') {
    return new FriendlyError(
      'This app was updated in another tab. Reload the page to continue — your data is safe.',
      detail,
    );
  }
  if (name === 'ConstraintError') {
    return new FriendlyError('That entry already exists.', detail);
  }
  if (name === 'InvalidStateError' || name === 'DatabaseClosedError') {
    return new FriendlyError(
      'The app lost its connection to local storage. Reload the page — your data is safe.',
      detail,
    );
  }
  if (error instanceof FriendlyError) return error;
  return new FriendlyError(
    "We couldn't save that change. Your existing data is safe. Try again.",
    detail,
  );
}
