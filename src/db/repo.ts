/**
 * Repository layer — the *only* place that talks to Dexie.
 *
 * Pages and components never import `db` directly; they call these functions
 * or the hooks in `src/hooks`. That keeps storage concerns out of the UI and
 * makes every write a single, auditable place where invariants (cascades,
 * timestamps, validation) are enforced.
 */
import { db, withDb } from './db';
import { DEFAULT_SETTINGS } from './defaults';
import { newId } from '@/lib/id';
import { todayKey, toDateKey } from '@/lib/date';
import type {
  AcademicPeriod,
  Answer,
  BehaviourEvent,
  BehaviourKind,
  Chapter,
  ClinicalLog,
  Concept,
  ConceptLink,
  DailyPlan,
  DateKey,
  DayReview,
  Exam,
  ExamAttempt,
  Flashcard,
  Goal,
  ID,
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

const now = () => Date.now();

/* ========================================================================== *
 * Settings
 * ========================================================================== */

/**
 * Reads settings without ever writing.
 *
 * This distinction matters: Dexie live queries run their querier inside a
 * read-only transaction, so a "read, and create the row if missing" helper
 * throws the moment it is used from a hook. Reads merge over the defaults so a
 * missing row (or a row from an older version) still yields a complete object.
 */
export async function readSettings(): Promise<Settings> {
  const existing = await db.settings.get(1);
  return existing ? { ...DEFAULT_SETTINGS, ...existing, id: 1 } : { ...DEFAULT_SETTINGS };
}

/** Reads settings, creating the row on first launch. Never call from a hook. */
export async function getSettings(): Promise<Settings> {
  const existing = await db.settings.get(1);
  if (existing) return { ...DEFAULT_SETTINGS, ...existing, id: 1 };
  const fresh: Settings = { ...DEFAULT_SETTINGS, createdAt: now(), updatedAt: now() };
  await db.settings.put(fresh);
  return fresh;
}

export async function updateSettings(patch: Partial<Settings>): Promise<void> {
  await withDb(async () => {
    const current = await getSettings();
    await db.settings.put({ ...current, ...patch, id: 1, updatedAt: now() });
  });
}

/* ========================================================================== *
 * Academic periods
 * ========================================================================== */

export async function listPeriods(): Promise<AcademicPeriod[]> {
  const all = await db.periods.toArray();
  return all.sort((a, b) => a.startDate.localeCompare(b.startDate));
}

export async function getActivePeriod(): Promise<AcademicPeriod | undefined> {
  const all = await listPeriods();
  const today = todayKey();
  // An explicitly active period wins; otherwise fall back to date containment.
  return (
    all.find((p) => p.status === 'active' && p.startDate <= today && today <= p.endDate) ??
    all.find((p) => p.status === 'active') ??
    all.find((p) => p.startDate <= today && today <= p.endDate)
  );
}

export async function upsertPeriod(period: AcademicPeriod): Promise<void> {
  await withDb(() => db.periods.put({ ...period, updatedAt: now() }));
}

export async function createPeriod(data: Omit<AcademicPeriod, 'id' | 'createdAt' | 'updatedAt'>) {
  const period: AcademicPeriod = { ...data, id: newId(), createdAt: now(), updatedAt: now() };
  await withDb(() => db.periods.put(period));
  return period;
}

export async function setActivePeriod(id: ID): Promise<void> {
  await withDb(async () => {
    await db.transaction('rw', db.periods, async () => {
      const all = await db.periods.toArray();
      for (const p of all) {
        const status = p.id === id ? 'active' : p.status === 'active' ? 'upcoming' : p.status;
        if (status !== p.status) await db.periods.update(p.id, { status, updatedAt: now() });
      }
    });
  });
}

export async function deletePeriod(id: ID): Promise<void> {
  await withDb(() => db.periods.delete(id));
}

/* ========================================================================== *
 * Subjects
 * ========================================================================== */

export async function listSubjects(includeArchived = false): Promise<Subject[]> {
  const all = await db.subjects.toArray();
  return all
    .filter((s) => includeArchived || !s.archived)
    .sort((a, b) => a.order - b.order || a.name.localeCompare(b.name));
}

export async function getSubject(id: ID) {
  return db.subjects.get(id);
}

export async function createSubject(subject: Subject): Promise<Subject> {
  await withDb(() => db.subjects.put(subject));
  return subject;
}

export async function updateSubject(id: ID, patch: Partial<Subject>): Promise<void> {
  await withDb(() => db.subjects.update(id, { ...patch, updatedAt: now() }));
}

/**
 * Deleting a subject removes its chapters and detaches — never silently
 * deletes — every goal, note, question, flashcard and resource that pointed at
 * it. Losing a subject must not take a semester of notes with it.
 */
export async function deleteSubject(id: ID): Promise<void> {
  await withDb(async () => {
    await db.transaction(
      'rw',
      [
        db.subjects,
        db.chapters,
        db.goals,
        db.notes,
        db.questions,
        db.flashcards,
        db.resources,
        db.concepts,
        db.revisions,
        db.sessions,
        db.dailyPlans,
      ],
      async () => {
        const chapters = await db.chapters.where('subjectId').equals(id).toArray();
        const chapterIds = chapters.map((c) => c.id);
        for (const chapterId of chapterIds) await detachChapterReferences(chapterId);
        await db.chapters.bulkDelete(chapterIds);
        await db.subjects.delete(id);

        const goals = await db.goals.toArray();
        for (const goal of goals) {
          if (goal.subjectIds.includes(id) || goal.chapterIds.some((c) => chapterIds.includes(c))) {
            await db.goals.update(goal.id, {
              subjectIds: goal.subjectIds.filter((s) => s !== id),
              chapterIds: goal.chapterIds.filter((c) => !chapterIds.includes(c)),
              updatedAt: now(),
            });
          }
        }
        await db.notes.where('subjectId').equals(id).modify({ subjectId: undefined });
        await db.questions.where('subjectId').equals(id).modify({ subjectId: undefined });
        await db.flashcards.where('subjectId').equals(id).modify({ subjectId: undefined });
        await db.resources.where('subjectId').equals(id).modify({ subjectId: undefined });
        await db.concepts.where('subjectId').equals(id).modify({ subjectId: undefined });
        await db.sessions.where('subjectId').equals(id).modify({ subjectId: undefined });
      },
    );
  });
}

/* ========================================================================== *
 * Chapters
 * ========================================================================== */

export async function listChapters(includeArchived = false): Promise<Chapter[]> {
  const all = await db.chapters.toArray();
  return all
    .filter((c) => includeArchived || !c.archived)
    .sort((a, b) => a.order - b.order || a.name.localeCompare(b.name));
}

export async function listChaptersBySubject(subjectId: ID): Promise<Chapter[]> {
  const all = await db.chapters.where('subjectId').equals(subjectId).toArray();
  return all.filter((c) => !c.archived).sort((a, b) => a.order - b.order);
}

export async function getChapter(id: ID) {
  return db.chapters.get(id);
}

export async function createChapter(chapter: Chapter): Promise<Chapter> {
  await withDb(() => db.chapters.put(chapter));
  return chapter;
}

export async function createChapters(chapters: Chapter[]): Promise<void> {
  await withDb(() => db.chapters.bulkPut(chapters));
}

export async function updateChapter(id: ID, patch: Partial<Chapter>): Promise<void> {
  await withDb(() => db.chapters.update(id, { ...patch, updatedAt: now() }));
}

export async function deleteChapter(id: ID): Promise<void> {
  await withDb(async () => {
    await db.transaction(
      'rw',
      [db.chapters, db.goals, db.notes, db.questions, db.flashcards, db.resources, db.revisions, db.sessions, db.dailyPlans, db.concepts],
      async () => {
        await detachChapterReferences(id);
        await db.chapters.delete(id);
      },
    );
  });
}

/** Removes pointers to a chapter without destroying the pointing records. */
async function detachChapterReferences(chapterId: ID): Promise<void> {
  await db.revisions.where('chapterId').equals(chapterId).delete();

  const goals = await db.goals.toArray();
  for (const goal of goals) {
    if (goal.chapterIds.includes(chapterId)) {
      await db.goals.update(goal.id, {
        chapterIds: goal.chapterIds.filter((c) => c !== chapterId),
        updatedAt: now(),
      });
    }
  }

  // Records that merely *point at* the chapter keep existing; only the link is
  // cleared. Deleting a chapter must never take notes or questions with it.
  await db.notes.where('chapterId').equals(chapterId).modify({ chapterId: undefined });
  await db.questions.where('chapterId').equals(chapterId).modify({ chapterId: undefined });
  await db.flashcards.where('chapterId').equals(chapterId).modify({ chapterId: undefined });
  await db.resources.where('chapterId').equals(chapterId).modify({ chapterId: undefined });
  await db.concepts.where('chapterId').equals(chapterId).modify({ chapterId: undefined });
  await db.sessions.where('chapterId').equals(chapterId).modify({ chapterId: undefined });

  const plans = await db.dailyPlans.toArray();
  for (const plan of plans) {
    if (plan.tasks.some((t) => t.chapterId === chapterId)) {
      await db.dailyPlans.update(plan.id, {
        tasks: plan.tasks.filter((t) => t.chapterId !== chapterId),
        updatedAt: now(),
      });
    }
  }
}

/* ========================================================================== *
 * Goals
 * ========================================================================== */

export async function listGoals(): Promise<Goal[]> {
  const all = await db.goals.toArray();
  return all.sort((a, b) => b.priority - a.priority || a.order - b.order);
}

export async function listGoalsFor(scope: Goal['scope'], periodKey: string): Promise<Goal[]> {
  const all = await db.goals.where({ scope, periodKey }).toArray();
  return all.sort((a, b) => a.order - b.order || b.priority - a.priority);
}

export async function createGoal(goal: Goal): Promise<Goal> {
  await withDb(() => db.goals.put(goal));
  return goal;
}

export async function createGoals(goals: Goal[]): Promise<void> {
  await withDb(() => db.goals.bulkPut(goals));
}

export async function updateGoal(id: ID, patch: Partial<Goal>): Promise<void> {
  await withDb(() => db.goals.update(id, { ...patch, updatedAt: now() }));
}

export async function deleteGoal(id: ID): Promise<void> {
  await withDb(async () => {
    await db.transaction('rw', db.goals, async () => {
      const children = await db.goals.where('parentGoalId').equals(id).toArray();
      for (const child of children) await db.goals.update(child.id, { parentGoalId: undefined });
      await db.goals.delete(id);
    });
  });
}

export async function toggleGoalDone(goal: Goal): Promise<void> {
  const done = !goal.manualDone;
  await updateGoal(goal.id, {
    manualDone: done,
    manualProgress: done ? goal.target : goal.manualProgress,
    status: done ? 'completed' : 'active',
    completedAt: done ? now() : undefined,
  });
}

/* ========================================================================== *
 * Daily plans
 * ========================================================================== */

export async function getPlan(date: DateKey): Promise<DailyPlan | undefined> {
  return db.dailyPlans.where('date').equals(date).first();
}

export async function savePlan(plan: DailyPlan): Promise<void> {
  await withDb(() => db.dailyPlans.put({ ...plan, updatedAt: now() }));
}

export async function listPlans(): Promise<DailyPlan[]> {
  return db.dailyPlans.toArray();
}

/* ========================================================================== *
 * Study sessions
 * ========================================================================== */

export async function listSessions(): Promise<StudySession[]> {
  const all = await db.sessions.toArray();
  return all.sort((a, b) => b.startedAt - a.startedAt);
}

export async function listSessionsForDate(date: DateKey): Promise<StudySession[]> {
  return db.sessions.where('date').equals(date).toArray();
}

export async function getActiveSession(): Promise<StudySession | undefined> {
  return db.sessions.where('status').equals('active').first();
}

export async function putSession(session: StudySession): Promise<void> {
  await withDb(() => db.sessions.put({ ...session, updatedAt: now() }));
}

export async function updateSession(id: ID, patch: Partial<StudySession>): Promise<void> {
  await withDb(() => db.sessions.update(id, { ...patch, updatedAt: now() }));
}

export async function deleteSession(id: ID): Promise<void> {
  await withDb(() => db.sessions.delete(id));
}

/* ========================================================================== *
 * Revisions
 * ========================================================================== */

export async function listRevisions(): Promise<Revision[]> {
  return db.revisions.toArray();
}

export async function listDueRevisions(on: DateKey = todayKey()): Promise<Revision[]> {
  const all = await db.revisions.toArray();
  return all
    .filter((r) => !r.completedAt && r.dueDate <= on)
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
}

export async function putRevision(revision: Revision): Promise<void> {
  await withDb(() => db.revisions.put(revision));
}

export async function updateRevision(id: ID, patch: Partial<Revision>): Promise<void> {
  await withDb(() => db.revisions.update(id, patch));
}

/** Replaces any pending revision for a chapter so duplicates cannot pile up. */
export async function scheduleRevision(revision: Revision): Promise<void> {
  await withDb(async () => {
    await db.transaction('rw', db.revisions, async () => {
      const pending = await db.revisions.where('chapterId').equals(revision.chapterId).toArray();
      const stale = pending.filter((r) => !r.completedAt).map((r) => r.id);
      if (stale.length) await db.revisions.bulkDelete(stale);
      await db.revisions.put(revision);
    });
  });
}

/* ========================================================================== *
 * Flashcards
 * ========================================================================== */

export async function listFlashcards(): Promise<Flashcard[]> {
  return db.flashcards.toArray();
}

export async function putFlashcard(card: Flashcard): Promise<void> {
  await withDb(() => db.flashcards.put({ ...card, updatedAt: now() }));
}

export async function putFlashcards(cards: Flashcard[]): Promise<void> {
  await withDb(() => db.flashcards.bulkPut(cards));
}

export async function updateFlashcard(id: ID, patch: Partial<Flashcard>): Promise<void> {
  await withDb(() => db.flashcards.update(id, { ...patch, updatedAt: now() }));
}

export async function deleteFlashcard(id: ID): Promise<void> {
  await withDb(() => db.flashcards.delete(id));
}

/* ========================================================================== *
 * Questions, answers, mistakes
 * ========================================================================== */

export async function listQuestions(): Promise<Question[]> {
  return db.questions.toArray();
}

export async function putQuestion(question: Question): Promise<void> {
  await withDb(() => db.questions.put({ ...question, updatedAt: now() }));
}

export async function putQuestions(questions: Question[]): Promise<void> {
  await withDb(() => db.questions.bulkPut(questions));
}

export async function deleteQuestion(id: ID): Promise<void> {
  await withDb(async () => {
    await db.transaction('rw', [db.questions, db.mistakes, db.answers], async () => {
      await db.questions.delete(id);
      await db.mistakes.where('questionId').equals(id).delete();
      await db.answers.where('questionId').equals(id).delete();
    });
  });
}

export async function listAnswers(): Promise<Answer[]> {
  return db.answers.toArray();
}

export async function listMistakes(): Promise<Mistake[]> {
  return db.mistakes.toArray();
}

/**
 * Records an answer and keeps the mistake bank in sync: a wrong answer creates
 * or increments a mistake; a correct answer marks an existing one resolved.
 */
export async function recordAnswer(
  answer: Omit<Answer, 'id' | 'at' | 'date'>,
  question: Pick<Question, 'id' | 'subjectId' | 'chapterId'>,
): Promise<void> {
  await withDb(async () => {
    const at = now();
    const full: Answer = { ...answer, id: newId(), at, date: toDateKey(at) };
    await db.transaction('rw', [db.answers, db.mistakes], async () => {
      await db.answers.put(full);
      const existing = await db.mistakes.where('questionId').equals(question.id).first();
      if (!full.correct) {
        if (existing) {
          await db.mistakes.update(existing.id, {
            missCount: existing.missCount + 1,
            lastMissedAt: at,
            resolved: false,
            resolvedAt: undefined,
          });
        } else {
          await db.mistakes.put({
            id: newId(),
            questionId: question.id,
            subjectId: question.subjectId,
            chapterId: question.chapterId,
            missCount: 1,
            firstMissedAt: at,
            lastMissedAt: at,
            resolved: false,
            note: '',
          });
        }
      } else if (existing && !existing.resolved) {
        await db.mistakes.update(existing.id, { resolved: true, resolvedAt: at });
      }
    });
  });
}

export async function updateMistake(id: ID, patch: Partial<Mistake>): Promise<void> {
  await withDb(() => db.mistakes.update(id, patch));
}

export async function deleteMistake(id: ID): Promise<void> {
  await withDb(() => db.mistakes.delete(id));
}

/* ========================================================================== *
 * Exams
 * ========================================================================== */

export async function listExams(): Promise<Exam[]> {
  const all = await db.exams.toArray();
  return all.filter((e) => !e.archived).sort((a, b) => a.date.localeCompare(b.date));
}

export async function putExam(exam: Exam): Promise<void> {
  await withDb(() => db.exams.put({ ...exam, updatedAt: now() }));
}

export async function deleteExam(id: ID): Promise<void> {
  await withDb(() => db.exams.delete(id));
}

export async function listExamAttempts(): Promise<ExamAttempt[]> {
  const all = await db.examAttempts.toArray();
  return all.sort((a, b) => b.startedAt - a.startedAt);
}

export async function putExamAttempt(attempt: ExamAttempt): Promise<void> {
  await withDb(() => db.examAttempts.put(attempt));
}

export async function getExamAttempt(id: ID) {
  return db.examAttempts.get(id);
}

export async function deleteExamAttempt(id: ID): Promise<void> {
  await withDb(() => db.examAttempts.delete(id));
}

/* ========================================================================== *
 * Notes, concepts, resources, files, voice notes
 * ========================================================================== */

export async function listNotes(): Promise<Note[]> {
  const all = await db.notes.toArray();
  return all.sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updatedAt - a.updatedAt);
}

export async function putNote(note: Note): Promise<void> {
  await withDb(() => db.notes.put({ ...note, updatedAt: now() }));
}

export async function deleteNote(id: ID): Promise<void> {
  await withDb(() => db.notes.delete(id));
}

export async function listConcepts(): Promise<Concept[]> {
  const all = await db.concepts.toArray();
  return all.sort((a, b) => a.name.localeCompare(b.name));
}

export async function putConcept(concept: Concept): Promise<void> {
  await withDb(() => db.concepts.put({ ...concept, updatedAt: now() }));
}

export async function deleteConcept(id: ID): Promise<void> {
  await withDb(async () => {
    await db.transaction('rw', [db.concepts, db.conceptLinks], async () => {
      await db.concepts.delete(id);
      await db.conceptLinks.where('fromId').equals(id).delete();
      await db.conceptLinks.where('toId').equals(id).delete();
    });
  });
}

export async function listConceptLinks(): Promise<ConceptLink[]> {
  return db.conceptLinks.toArray();
}

export async function putConceptLink(link: ConceptLink): Promise<void> {
  await withDb(() => db.conceptLinks.put(link));
}

export async function deleteConceptLink(id: ID): Promise<void> {
  await withDb(() => db.conceptLinks.delete(id));
}

export async function listResources(): Promise<Resource[]> {
  const all = await db.resources.toArray();
  return all.sort((a, b) => b.createdAt - a.createdAt);
}

export async function putResource(resource: Resource): Promise<void> {
  await withDb(() => db.resources.put({ ...resource, updatedAt: now() }));
}

export async function deleteResource(id: ID): Promise<void> {
  await withDb(async () => {
    const resource = await db.resources.get(id);
    await db.transaction('rw', [db.resources, db.files], async () => {
      await db.resources.delete(id);
      if (resource?.fileId) await db.files.delete(resource.fileId);
    });
  });
}

export async function storeFile(file: File | Blob, name: string): Promise<StoredFile> {
  const record: StoredFile = {
    id: newId(),
    name,
    mime: file.type || 'application/octet-stream',
    size: file.size,
    blob: file,
    createdAt: now(),
  };
  await withDb(() => db.files.put(record));
  return record;
}

export async function getFile(id: ID) {
  return db.files.get(id);
}

export async function listVoiceNotes(): Promise<VoiceNote[]> {
  const all = await db.voiceNotes.toArray();
  return all.sort((a, b) => b.createdAt - a.createdAt);
}

export async function putVoiceNote(note: VoiceNote): Promise<void> {
  await withDb(() => db.voiceNotes.put({ ...note, updatedAt: now() }));
}

export async function deleteVoiceNote(id: ID): Promise<void> {
  await withDb(async () => {
    const note = await db.voiceNotes.get(id);
    await db.transaction('rw', [db.voiceNotes, db.files], async () => {
      await db.voiceNotes.delete(id);
      if (note?.fileId) await db.files.delete(note.fileId);
    });
  });
}

/* ========================================================================== *
 * Clinical logbook
 * ========================================================================== */

export async function listClinicalLogs(): Promise<ClinicalLog[]> {
  const all = await db.clinicalLogs.toArray();
  return all.sort((a, b) => b.date.localeCompare(a.date));
}

export async function putClinicalLog(log: ClinicalLog): Promise<void> {
  await withDb(() => db.clinicalLogs.put({ ...log, updatedAt: now() }));
}

export async function deleteClinicalLog(id: ID): Promise<void> {
  await withDb(() => db.clinicalLogs.delete(id));
}

/* ========================================================================== *
 * Behaviour events & reviews
 * ========================================================================== */

export async function recordBehaviour(
  kind: BehaviourKind,
  data: Partial<Omit<BehaviourEvent, 'id' | 'kind' | 'at' | 'date'>> = {},
): Promise<void> {
  const at = now();
  await withDb(() =>
    db.behaviour.put({
      id: newId(),
      kind,
      at,
      date: toDateKey(at),
      note: '',
      ...data,
    }),
  );
}

export async function listBehaviour(): Promise<BehaviourEvent[]> {
  return db.behaviour.toArray();
}

export async function listDayReviews(): Promise<DayReview[]> {
  const all = await db.dayReviews.toArray();
  return all.sort((a, b) => b.date.localeCompare(a.date));
}

export async function getDayReview(date: DateKey) {
  return db.dayReviews.where('date').equals(date).first();
}

export async function putDayReview(review: DayReview): Promise<void> {
  await withDb(async () => {
    const existing = await db.dayReviews.where('date').equals(review.date).first();
    await db.dayReviews.put({ ...review, id: existing?.id ?? review.id });
  });
}

export async function listPeriodicReviews(): Promise<PeriodicReview[]> {
  return db.periodicReviews.toArray();
}

export async function putPeriodicReview(review: PeriodicReview): Promise<void> {
  await withDb(async () => {
    const existing = await db.periodicReviews
      .where({ kind: review.kind, periodKey: review.periodKey })
      .first();
    await db.periodicReviews.put({ ...review, id: existing?.id ?? review.id });
  });
}

/* ========================================================================== *
 * Maintenance
 * ========================================================================== */

/** Wipes every table. Used by "reset app" and by import-with-replace. */
export async function clearAllData(): Promise<void> {
  await withDb(async () => {
    await db.transaction('rw', db.tables, async () => {
      await Promise.all(db.tables.map((t) => t.clear()));
    });
  });
}
