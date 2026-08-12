import { useLiveQuery } from 'dexie-react-hooks';
import { useMemo } from 'react';
import { db } from '@/db/db';
import { DEFAULT_SETTINGS } from '@/db/defaults';
import { getActivePeriod, readSettings } from '@/db/repo';
import type {
  AcademicPeriod,
  Answer,
  BehaviourEvent,
  Chapter,
  DateKey,
  Flashcard,
  Goal,
  Question,
  Revision,
  Settings,
  StudySession,
  Subject,
} from '@/db/types';

/**
 * Live data hooks.
 *
 * `useLiveQuery` re-runs the query whenever the underlying tables change, so
 * every screen is reactive without a separate state library. The dataset for a
 * single student is small (thousands of rows at most), so loading whole tables
 * and deriving in memory is both simpler and faster than many indexed reads.
 */

export function useSettings(): Settings {
  // `readSettings` never writes — a live query runs in a read-only transaction.
  const settings = useLiveQuery(() => readSettings(), [], undefined);
  return settings ?? DEFAULT_SETTINGS;
}

export function useActivePeriod(): AcademicPeriod | undefined {
  return useLiveQuery(() => getActivePeriod(), [], undefined);
}

export function usePeriods(): AcademicPeriod[] {
  return useLiveQuery(() => db.periods.toArray(), [], []) ?? [];
}

export function useSubjects(): Subject[] {
  return (
    useLiveQuery(
      async () => (await db.subjects.toArray()).sort((a, b) => a.order - b.order || a.name.localeCompare(b.name)),
      [],
      [],
    ) ?? []
  );
}

export function useChapters(): Chapter[] {
  return (
    useLiveQuery(
      async () => (await db.chapters.toArray()).sort((a, b) => a.order - b.order || a.name.localeCompare(b.name)),
      [],
      [],
    ) ?? []
  );
}

export function useSessions(): StudySession[] {
  return useLiveQuery(() => db.sessions.toArray(), [], []) ?? [];
}

export function useGoals(): Goal[] {
  return useLiveQuery(() => db.goals.toArray(), [], []) ?? [];
}

export function useRevisions(): Revision[] {
  return useLiveQuery(() => db.revisions.toArray(), [], []) ?? [];
}

export function useFlashcards(): Flashcard[] {
  return useLiveQuery(() => db.flashcards.toArray(), [], []) ?? [];
}

export function useQuestions(): Question[] {
  return useLiveQuery(() => db.questions.toArray(), [], []) ?? [];
}

export function useAnswers(): Answer[] {
  return useLiveQuery(() => db.answers.toArray(), [], []) ?? [];
}

export function useMistakes() {
  return useLiveQuery(() => db.mistakes.toArray(), [], []) ?? [];
}

export function useExams() {
  return (
    useLiveQuery(
      async () => (await db.exams.toArray()).filter((e) => !e.archived).sort((a, b) => a.date.localeCompare(b.date)),
      [],
      [],
    ) ?? []
  );
}

export function useExamAttempts() {
  return useLiveQuery(() => db.examAttempts.toArray(), [], []) ?? [];
}

export function useBehaviour(): BehaviourEvent[] {
  return useLiveQuery(() => db.behaviour.toArray(), [], []) ?? [];
}

export function useNotes() {
  return (
    useLiveQuery(
      async () =>
        (await db.notes.toArray()).sort(
          (a, b) => Number(b.pinned) - Number(a.pinned) || b.updatedAt - a.updatedAt,
        ),
      [],
      [],
    ) ?? []
  );
}

export function useConcepts() {
  return (
    useLiveQuery(async () => (await db.concepts.toArray()).sort((a, b) => a.name.localeCompare(b.name)), [], []) ?? []
  );
}

export function useConceptLinks() {
  return useLiveQuery(() => db.conceptLinks.toArray(), [], []) ?? [];
}

export function useResources() {
  return useLiveQuery(async () => (await db.resources.toArray()).sort((a, b) => b.createdAt - a.createdAt), [], []) ?? [];
}

export function useVoiceNotes() {
  return useLiveQuery(async () => (await db.voiceNotes.toArray()).sort((a, b) => b.createdAt - a.createdAt), [], []) ?? [];
}

export function useClinicalLogs() {
  return useLiveQuery(async () => (await db.clinicalLogs.toArray()).sort((a, b) => b.date.localeCompare(a.date)), [], []) ?? [];
}

export function useDayReviews() {
  return useLiveQuery(() => db.dayReviews.toArray(), [], []) ?? [];
}

export function usePeriodicReviews() {
  return useLiveQuery(() => db.periodicReviews.toArray(), [], []) ?? [];
}

export function usePlan(date: DateKey) {
  return useLiveQuery(() => db.dailyPlans.where('date').equals(date).first(), [date], undefined);
}

export function useActiveSession(): StudySession | undefined {
  return useLiveQuery(() => db.sessions.where('status').equals('active').first(), [], undefined);
}

/** Chapters grouped by subject id — a very common lookup. */
export function useChaptersBySubject(chapters: Chapter[]) {
  return useMemo(() => {
    const map = new Map<string, Chapter[]>();
    for (const chapter of chapters) {
      const list = map.get(chapter.subjectId) ?? [];
      list.push(chapter);
      map.set(chapter.subjectId, list);
    }
    return map;
  }, [chapters]);
}

export function useSubjectMap(subjects: Subject[]) {
  return useMemo(() => new Map(subjects.map((s) => [s.id, s])), [subjects]);
}

export function useChapterMap(chapters: Chapter[]) {
  return useMemo(() => new Map(chapters.map((c) => [c.id, c])), [chapters]);
}

/** True once the first read of the settings row has resolved. */
export function useDbReady(): boolean {
  const settings = useLiveQuery(() => readSettings(), [], undefined);
  return settings !== undefined;
}
