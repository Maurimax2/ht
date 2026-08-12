/**
 * Mastery model.
 *
 * Mastery is deliberately **not** a slider the student can drag to 100%. It is
 * a weighted blend of evidence, and the weight of pure self-assessment is
 * capped, so a chapter cannot look mastered without objective proof.
 *
 * ## Evidence sources
 *
 * | source          | what it measures                          | cap |
 * |-----------------|-------------------------------------------|-----|
 * | coverage        | focused minutes vs the chapter estimate    | 100 |
 * | self-assessment | end-of-session 1–5 ratings (recency-weighted) | 70 |
 * | questions       | MCQ accuracy on this chapter               | 100 |
 * | recall          | completed active-recall attempts           | 100 |
 * | revision        | successful spaced repetitions              | 100 |
 *
 * The **self-assessment cap** is the important rule: with no questions
 * answered, no recall and no revision, the ceiling is 70 — "Functional".
 * Reaching "Strong" or "Mastered" requires evidence the student cannot simply
 * assert.
 *
 * ## Decay
 *
 * Neglected knowledge fades, so mastery decays after a grace period. Decay is
 * gradual (a fraction of a point per day, accelerating slightly with time) and
 * floored, so a chapter that was genuinely learned never collapses to zero
 * because of one busy fortnight.
 */
import type { Answer, Chapter, Revision, StudySession } from '@/db/types';
import { clamp } from '@/lib/format';
import { MS_DAY } from '@/lib/date';

/** Mastery cannot exceed this on self-assessment alone. */
export const SELF_ASSESSMENT_CAP = 70;
/** Days of neglect before decay starts. */
const DECAY_GRACE_DAYS = 10;
/** Base decay per day once the grace period is over. */
const DECAY_PER_DAY = 0.35;
/** Decay never takes a chapter below this fraction of its peak. */
const DECAY_FLOOR_RATIO = 0.55;

export interface MasteryEvidence {
  coverage: number;
  selfAssessment: number;
  questionAccuracy: number;
  questionCount: number;
  recallCount: number;
  revisionCount: number;
  daysSinceStudied: number | null;
}

export interface MasteryResult {
  score: number;
  /** Score before decay was applied — used to explain the drop. */
  rawScore: number;
  decay: number;
  evidence: MasteryEvidence;
  /** True when the self-assessment cap is what is holding the score down. */
  cappedBySelfAssessment: boolean;
  breakdown: Array<{ label: string; value: number; weight: number }>;
}

export interface MasteryInputs {
  chapter: Chapter;
  sessions: StudySession[];
  answers: Answer[];
  revisions: Revision[];
  focusedMinutes: number;
  at?: number;
}

/**
 * Computes mastery from scratch. This is intentionally a pure recomputation
 * rather than an incremental update: the value can always be rebuilt from the
 * stored evidence, so it can never drift out of sync with reality.
 */
export function computeMastery(input: MasteryInputs): MasteryResult {
  const at = input.at ?? Date.now();
  const { chapter, sessions, answers, revisions, focusedMinutes } = input;

  /* ---- coverage: how much of the estimated work has actually been done ---- */
  const estimatedMinutes = Math.max(30, chapter.estimatedHours * 60);
  const coverage = clamp((focusedMinutes / estimatedMinutes) * 100, 0, 100);

  /* ---- self-assessment: recency-weighted mean of 1–5 ratings ------------- */
  const rated = sessions
    .filter((s) => typeof s.masteryRating === 'number' && s.status === 'completed')
    .sort((a, b) => a.startedAt - b.startedAt);
  let selfAssessment = 0;
  if (rated.length) {
    let weighted = 0;
    let weightSum = 0;
    rated.forEach((s, index) => {
      // Later ratings matter more; the most recent carries roughly 2x the
      // weight of the oldest in a long series.
      const weight = 1 + index / Math.max(1, rated.length - 1);
      weighted += ((s.masteryRating ?? 0) / 5) * 100 * weight;
      weightSum += weight;
    });
    selfAssessment = weighted / weightSum;
  }

  /* ---- questions --------------------------------------------------------- */
  const questionCount = answers.length;
  const correct = answers.filter((a) => a.correct).length;
  const rawAccuracy = questionCount ? (correct / questionCount) * 100 : 0;
  // A 100% score on three questions is not proof. Confidence ramps with volume.
  const questionConfidence = clamp(questionCount / 20, 0, 1);
  const questionAccuracy = rawAccuracy;

  /* ---- active recall ----------------------------------------------------- */
  const recalls = sessions.filter(
    (s) => s.status === 'completed' && (s.recallText?.trim().length ?? 0) > 20,
  );
  const recallScore = clamp(recalls.length * 25, 0, 100);

  /* ---- revision ---------------------------------------------------------- */
  const goodRevisions = revisions.filter(
    (r) => r.completedAt && r.quality && r.quality !== 'poor',
  ).length;
  const revisionScore = clamp(goodRevisions * 22, 0, 100);

  /* ---- blend ------------------------------------------------------------- */
  // Weights are relative; each source only contributes if it has evidence, and
  // the remaining weight is redistributed so an unused source is not a penalty.
  const parts: Array<{ label: string; value: number; weight: number }> = [
    { label: 'Coverage', value: coverage, weight: 0.3 },
    { label: 'Self-assessment', value: selfAssessment, weight: rated.length ? 0.22 : 0 },
    { label: 'Questions', value: questionAccuracy, weight: 0.28 * questionConfidence },
    { label: 'Active recall', value: recallScore, weight: recalls.length ? 0.1 : 0 },
    { label: 'Revision', value: revisionScore, weight: goodRevisions ? 0.1 : 0 },
  ];

  const totalWeight = parts.reduce((sum, p) => sum + p.weight, 0);
  const rawScore =
    totalWeight > 0 ? parts.reduce((sum, p) => sum + p.value * p.weight, 0) / totalWeight : 0;

  /* ---- self-assessment ceiling ------------------------------------------- */
  const hasObjectiveEvidence = questionCount >= 5 || goodRevisions > 0 || recalls.length > 0;
  const ceiling = hasObjectiveEvidence ? 100 : SELF_ASSESSMENT_CAP;
  const capped = Math.min(rawScore, ceiling);

  /* ---- decay ------------------------------------------------------------- */
  const lastStudied = chapter.lastStudiedAt ?? lastSessionAt(sessions);
  const daysSinceStudied = lastStudied ? Math.floor((at - lastStudied) / MS_DAY) : null;
  let decay = 0;
  if (daysSinceStudied !== null && daysSinceStudied > DECAY_GRACE_DAYS) {
    const neglected = daysSinceStudied - DECAY_GRACE_DAYS;
    // Slightly super-linear, but bounded: 30 days of neglect ≈ 9 points.
    decay = DECAY_PER_DAY * neglected * (1 + neglected / 120);
    decay = Math.min(decay, capped * (1 - DECAY_FLOOR_RATIO));
  }

  const score = clamp(Math.round(capped - decay), 0, 100);

  return {
    score,
    rawScore: Math.round(capped),
    decay: Math.round(decay),
    cappedBySelfAssessment: !hasObjectiveEvidence && rawScore > ceiling,
    evidence: {
      coverage: Math.round(coverage),
      selfAssessment: Math.round(selfAssessment),
      questionAccuracy: Math.round(questionAccuracy),
      questionCount,
      recallCount: recalls.length,
      revisionCount: goodRevisions,
      daysSinceStudied,
    },
    breakdown: parts.filter((p) => p.weight > 0).map((p) => ({ ...p, value: Math.round(p.value) })),
  };
}

function lastSessionAt(sessions: StudySession[]): number | undefined {
  let latest: number | undefined;
  for (const s of sessions) {
    const t = s.endedAt ?? s.startedAt;
    if (!latest || t > latest) latest = t;
  }
  return latest;
}

/** Weighted subject mastery: harder/more important chapters count for more. */
export function subjectMastery(all: Chapter[]): number {
  const chapters = all.filter(isStudiable);
  if (!chapters.length) return 0;
  let weighted = 0;
  let weight = 0;
  for (const c of chapters) {
    const w = Math.max(1, c.estimatedHours) * (0.6 + c.importance / 10);
    weighted += c.mastery * w;
    weight += w;
  }
  return weight ? Math.round(weighted / weight) : 0;
}

/**
 * Subject progress is *not* the same as mastery: it answers "how far through
 * the material am I", counting a chapter as done when it reaches its own
 * target mastery.
 */
export function subjectProgress(all: Chapter[]): number {
  // Sections are containers, not work — counting them would make a subject
  // organised by professor (Biochemistry) look permanently half-finished.
  const chapters = all.filter(isStudiable);
  if (!chapters.length) return 0;
  const done = chapters.reduce((sum, c) => {
    if (c.status === 'mastered') return sum + 1;
    if (c.status === 'completed') return sum + 0.85;
    return sum + clamp(c.mastery / Math.max(1, c.targetMastery), 0, 1) * 0.8;
  }, 0);
  return Math.round((done / chapters.length) * 100);
}

export function isChapterDone(chapter: Chapter): boolean {
  return chapter.status === 'completed' || chapter.status === 'mastered';
}

/**
 * Whether a chapter is real study work.
 *
 * `section` records (Biochemistry's professor sections, Embryology's "All
 * Systems") are organisational containers. They must never be recommended by
 * the planner, counted in roadmap completion, or dragged into a mastery
 * average — otherwise an empty container would read as a chapter the student
 * is behind on.
 */
export function isStudiable(chapter: Chapter): boolean {
  return !chapter.archived && chapter.kind !== 'section';
}

/**
 * Suggests the status a chapter should move to given its evidence. The student
 * can always override; this only drives the "mark as…" suggestion.
 */
export function suggestedStatus(chapter: Chapter, focusedMinutes: number): Chapter['status'] {
  if (chapter.status === 'mastered') return 'mastered';
  if (chapter.mastery >= chapter.targetMastery && chapter.revisionCount >= 2) return 'mastered';
  if (chapter.mastery >= chapter.targetMastery) return 'completed';
  const estimated = Math.max(30, chapter.estimatedHours * 60);
  if (focusedMinutes >= estimated * 0.9 && chapter.mastery < chapter.targetMastery)
    return 'needs_revision';
  if (focusedMinutes > 0) return 'in_progress';
  if (chapter.startDate) return 'planned';
  return 'not_started';
}
