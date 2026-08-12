import { useMemo, useState } from 'react';
import {
  Button,
  Card,
  Field,
  ProgressBar,
  SectionHeader,
  Sheet,
  Textarea,
  useToast,
} from '@/components/ui/primitives';
import { Icon } from '@/components/ui/Icon';
import { Page, PageHeader } from '@/components/ui/layout';
import { GoalCard, GoalSheet } from '@/components/GoalSheet';
import { clamp01 } from '@/lib/format';
import {
  useAnswers,
  useChapters,
  useDayReviews,
  useFlashcards,
  useGoals,
  useQuestions,
  useRevisions,
  useSessions,
  useSettings,
  useSubjects,
} from '@/hooks/useData';
import { updateSettings } from '@/db/repo';
import { longTermIndicators } from '@/domain/analytics';
import { computeGoalProgress, type GoalContext } from '@/domain/goals';
import type { Goal } from '@/db/types';

/**
 * The long-term objective.
 *
 * "Become one of the top students in my promotion" is not collapsed into a
 * single percentage — that would be a number with no meaning and no action
 * attached. It is decomposed into seven independently measurable indicators,
 * each with its own target, so the student can see *which* dimension is
 * lagging and what to do about it.
 */
export default function LongTerm() {
  const toast = useToast();
  const settings = useSettings();
  const subjects = useSubjects();
  const chapters = useChapters();
  const sessions = useSessions();
  const answers = useAnswers();
  const questions = useQuestions();
  const revisions = useRevisions();
  const flashcards = useFlashcards();
  const reviews = useDayReviews();
  const goals = useGoals();

  const [editing, setEditing] = useState<Goal | undefined>();
  const [sheetOpen, setSheetOpen] = useState(false);
  const [showObjective, setShowObjective] = useState(false);
  const [objective, setObjective] = useState(settings.longTermObjective);
  const [notes, setNotes] = useState(settings.longTermNotes);

  const indicators = useMemo(
    () =>
      longTermIndicators({
        chapters,
        sessions,
        answers,
        revisions,
        flashcards,
        reviews,
        settings,
      }),
    [chapters, sessions, answers, revisions, flashcards, reviews, settings],
  );

  const ctx: GoalContext = {
    sessions,
    chapters,
    answers,
    questions,
    revisions,
    flashcards,
    firstDayOfWeek: settings.firstDayOfWeek,
  };
  const longTermGoals = goals
    .filter((g) => g.scope === 'longterm' && g.status !== 'abandoned')
    .map((g) => computeGoalProgress(g, ctx));

  return (
    <Page>
      <PageHeader back="/progress" title="Your objective" />

      <Card className="mb-5">
        <div className="flex items-start gap-3">
          <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-accent-soft text-accent">
            <Icon name="target" size={18} />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[1.05rem] font-semibold leading-snug">
              {settings.longTermObjective || 'No objective set'}
            </p>
            {settings.longTermNotes ? (
              <p className="mt-2 whitespace-pre-wrap text-[0.86rem] leading-relaxed text-ink-2">
                {settings.longTermNotes}
              </p>
            ) : null}
          </div>
          <button
            type="button"
            aria-label="Edit objective"
            onClick={() => setShowObjective(true)}
            className="shrink-0 rounded-md p-2 text-ink-3 hover:bg-surface-2 hover:text-ink"
          >
            <Icon name="edit" size={15} />
          </button>
        </div>
      </Card>

      <section className="mb-6">
        <SectionHeader
          title="Indicators"
          hint="Seven measurable dimensions. A single score would hide which one is failing."
        />
        <div className="space-y-2">
          {indicators.map((indicator) => {
            // "Weak chapters" is the one indicator where lower is better.
            const inverted = indicator.key === 'weakness';
            const ratio = inverted
              ? indicator.value === 0
                ? 1
                : clamp01(1 - indicator.value / 10)
              : indicator.target > 0
                ? clamp01(indicator.value / indicator.target)
                : 0;
            const met = inverted ? indicator.value <= indicator.target : indicator.value >= indicator.target;
            return (
              <Card key={indicator.key}>
                <div className="flex items-baseline justify-between gap-3">
                  <span className="text-[0.92rem] font-medium">{indicator.label}</span>
                  <span className="tnum shrink-0 text-[0.95rem] font-semibold">
                    {indicator.value}
                    {indicator.unit}
                    <span className="ml-1.5 text-[0.78rem] font-normal text-ink-3">
                      target {indicator.target}
                      {indicator.unit}
                    </span>
                  </span>
                </div>
                <ProgressBar
                  className="mt-2"
                  value={ratio}
                  tone={met ? 'ok' : ratio >= 0.7 ? 'accent' : 'warn'}
                />
                <p className="mt-1.5 text-[0.78rem] text-ink-3">{indicator.hint}</p>
              </Card>
            );
          })}
        </div>
      </section>

      <section>
        <SectionHeader
          title="Long-term goals"
          action={
            <Button
              size="sm"
              variant="ghost"
              icon="plus"
              onClick={() => {
                setEditing(undefined);
                setSheetOpen(true);
              }}
            >
              Add
            </Button>
          }
        />
        {longTermGoals.length === 0 ? (
          <Card>
            <p className="text-[0.88rem] leading-relaxed text-ink-2">
              Long-term goals sit above your monthly plan — things like reaching a mastery average
              across a subject, or a sustained question accuracy.
            </p>
            <Button
              className="mt-3"
              variant="primary"
              onClick={() => {
                setEditing(undefined);
                setSheetOpen(true);
              }}
            >
              Add a long-term goal
            </Button>
          </Card>
        ) : (
          <div className="space-y-2">
            {longTermGoals.map((progress) => (
              <GoalCard
                key={progress.goal.id}
                progress={progress}
                chapters={chapters}
                onEdit={() => {
                  setEditing(progress.goal);
                  setSheetOpen(true);
                }}
              />
            ))}
          </div>
        )}
      </section>

      <GoalSheet
        open={sheetOpen}
        onClose={() => setSheetOpen(false)}
        scope="longterm"
        periodKey="longterm"
        goal={editing}
        subjects={subjects}
        chapters={chapters}
      />

      <Sheet
        open={showObjective}
        onClose={() => setShowObjective(false)}
        title="Your long-term objective"
        size="sm"
      >
        <Field label="Objective">
          <Textarea rows={2} value={objective} onChange={(e) => setObjective(e.target.value)} />
        </Field>
        <Field className="mt-3" label="Why it matters">
          <Textarea rows={4} value={notes} onChange={(e) => setNotes(e.target.value)} />
        </Field>
        <Button
          className="mt-5"
          block
          variant="primary"
          onClick={async () => {
            await updateSettings({ longTermObjective: objective.trim(), longTermNotes: notes.trim() });
            toast.push('Saved.', 'neutral');
            setShowObjective(false);
          }}
        >
          Save
        </Button>
      </Sheet>
    </Page>
  );
}
