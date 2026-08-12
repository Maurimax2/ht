import { useMemo, useState } from 'react';
import {
  Button,
  Card,
  EmptyState,
  IconButton,
  SectionHeader,
  Stat,
} from '@/components/ui/primitives';
import { Page, PageHeader } from '@/components/ui/layout';
import { PlanTabs } from './PlanToday';
import { GoalCard, GoalSheet } from '@/components/GoalSheet';
import { Heatmap } from '@/components/ui/charts';
import { addMonths, monthEnd, monthLabel, monthStart, todayKey, toMonthKey } from '@/lib/date';
import { formatMinutes } from '@/lib/format';
import { computeGoalProgress, type GoalContext } from '@/domain/goals';
import { focusedMinutesOf } from '@/domain/session';
import { buildHeatmap } from '@/domain/analytics';
import {
  useAnswers,
  useChapters,
  useFlashcards,
  useGoals,
  useQuestions,
  useRevisions,
  useSessions,
  useSettings,
  useSubjects,
} from '@/hooks/useData';
import type { Goal } from '@/db/types';

/** The month: goals, consistency and what actually happened. */
export default function PlanMonth() {
  const settings = useSettings();
  const subjects = useSubjects();
  const chapters = useChapters();
  const sessions = useSessions();
  const goals = useGoals();
  const revisions = useRevisions();
  const flashcards = useFlashcards();
  const questions = useQuestions();
  const answers = useAnswers();

  const [monthKey, setMonthKey] = useState(() => toMonthKey(todayKey()));
  const [editing, setEditing] = useState<Goal | undefined>();
  const [sheetOpen, setSheetOpen] = useState(false);

  const start = monthStart(monthKey);
  const end = monthEnd(monthKey);

  const ctx: GoalContext = {
    sessions,
    chapters,
    answers,
    questions,
    revisions,
    flashcards,
    firstDayOfWeek: settings.firstDayOfWeek,
  };

  const monthGoals = useMemo(
    () =>
      goals
        .filter((g) => g.scope === 'month' && g.periodKey === monthKey && g.status !== 'abandoned')
        .map((g) => computeGoalProgress(g, ctx))
        .sort((a, b) => Number(a.done) - Number(b.done) || b.goal.priority - a.goal.priority),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [goals, monthKey, sessions, chapters, answers, questions, revisions, flashcards],
  );

  const monthSessions = sessions.filter((s) => s.date >= start && s.date <= end);
  const focused = focusedMinutesOf(monthSessions);
  const studyDays = new Set(monthSessions.map((s) => s.date)).size;
  const cells = buildHeatmap(sessions, start, end, settings);

  const byCategory = {
    academic: monthGoals.filter((g) => g.goal.category === 'academic'),
    study: monthGoals.filter((g) => g.goal.category === 'study'),
    personal: monthGoals.filter((g) => g.goal.category === 'personal'),
  };

  return (
    <Page>
      <PageHeader
        title={monthLabel(monthKey)}
        actions={
          <>
            <IconButton
              icon="chevronLeft"
              label="Previous month"
              size="sm"
              onClick={() => setMonthKey(addMonths(monthKey, -1))}
            />
            <IconButton
              icon="chevronRight"
              label="Next month"
              size="sm"
              onClick={() => setMonthKey(addMonths(monthKey, 1))}
            />
          </>
        }
      />
      <PlanTabs current="month" />

      <Card className="mb-4">
        <div className="mb-4 grid grid-cols-3 gap-3">
          <Stat label="Focused" value={formatMinutes(focused)} />
          <Stat label="Study days" value={String(studyDays)} />
          <Stat
            label="Daily average"
            value={studyDays ? formatMinutes(Math.round(focused / studyDays)) : '—'}
          />
        </div>
        <Heatmap cells={cells} columns={7} />
      </Card>

      {(['academic', 'study', 'personal'] as const).map((category) => (
        <section key={category} className="mb-5">
          <SectionHeader
            title={`${category} goals`}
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
          {byCategory[category].length === 0 ? (
            <Card padded={false}>
              <EmptyState
                icon="flag"
                title={`No ${category} goals for ${monthLabel(monthKey).split(' ')[0]}`}
                body={
                  category === 'academic'
                    ? 'Link topics to a goal and its progress tracks itself as you complete them.'
                    : category === 'study'
                      ? 'Focused hours, study days and question counts are all tracked automatically.'
                      : 'For habits the app cannot observe — sleep, avoiding wasted mornings.'
                }
              />
            </Card>
          ) : (
            <div className="space-y-2">
              {byCategory[category].map((progress) => (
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
      ))}

      <GoalSheet
        open={sheetOpen}
        onClose={() => setSheetOpen(false)}
        scope="month"
        periodKey={monthKey}
        goal={editing}
        subjects={subjects}
        chapters={chapters}
      />
    </Page>
  );
}
