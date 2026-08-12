import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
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
import { ColumnChart } from '@/components/ui/charts';
import {
  addWeeks,
  formatDateKey,
  todayKey,
  toWeekKey,
  weekDays,
  weekKeyToStart,
  weekdayShort,
} from '@/lib/date';
import { formatMinutes, plural } from '@/lib/format';
import { computeGoalProgress, type GoalContext } from '@/domain/goals';
import { focusedMinutesOf } from '@/domain/session';
import { isChapterDone, isStudiable } from '@/domain/mastery';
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

/**
 * The week.
 *
 * The number that matters is not "how much have I done" but "what does the
 * rest of the week now require of me per day". That figure is computed from
 * the real remaining days, and it rises honestly when the student falls
 * behind rather than being quietly reset.
 */
export default function PlanWeek() {
  const navigate = useNavigate();
  const settings = useSettings();
  const subjects = useSubjects();
  const chapters = useChapters();
  const sessions = useSessions();
  const goals = useGoals();
  const revisions = useRevisions();
  const flashcards = useFlashcards();
  const questions = useQuestions();
  const answers = useAnswers();

  const [weekKey, setWeekKey] = useState(() => toWeekKey(todayKey(), settings.firstDayOfWeek));
  const [editing, setEditing] = useState<Goal | undefined>();
  const [sheetOpen, setSheetOpen] = useState(false);

  const days = useMemo(() => weekDays(weekKey, settings.firstDayOfWeek), [weekKey, settings.firstDayOfWeek]);
  const start = weekKeyToStart(weekKey, settings.firstDayOfWeek);
  const end = days[days.length - 1];

  const ctx: GoalContext = {
    sessions,
    chapters,
    answers,
    questions,
    revisions,
    flashcards,
    firstDayOfWeek: settings.firstDayOfWeek,
  };

  const weekGoals = goals
    .filter((g) => g.scope === 'week' && g.periodKey === weekKey && g.status !== 'abandoned')
    .map((g) => computeGoalProgress(g, ctx))
    .sort((a, b) => Number(a.done) - Number(b.done) || b.goal.priority - a.goal.priority);

  const weekSessions = sessions.filter((s) => s.date >= start && s.date <= end);
  const focused = focusedMinutesOf(weekSessions);
  const studyDays = new Set(weekSessions.map((s) => s.date)).size;

  const dueThisWeek = chapters.filter(
    (c) => isStudiable(c) && !isChapterDone(c) && c.targetDate && c.targetDate >= start && c.targetDate <= end,
  );

  const chart = days.map((date) => ({
    key: date,
    label: weekdayShort(date).slice(0, 2),
    value: focusedMinutesOf(sessions.filter((s) => s.date === date)),
    reference: settings.dailyTargetMinutes,
  }));

  const isCurrent = weekKey === toWeekKey(todayKey(), settings.firstDayOfWeek);

  return (
    <Page>
      <PageHeader
        eyebrow={`${formatDateKey(start, settings.dateFormat)} – ${formatDateKey(end, settings.dateFormat, true)}`}
        title={isCurrent ? 'This week' : 'Week'}
        actions={
          <>
            <IconButton
              icon="chevronLeft"
              label="Previous week"
              size="sm"
              onClick={() => setWeekKey(addWeeks(weekKey, -1, settings.firstDayOfWeek))}
            />
            <IconButton
              icon="chevronRight"
              label="Next week"
              size="sm"
              onClick={() => setWeekKey(addWeeks(weekKey, 1, settings.firstDayOfWeek))}
            />
          </>
        }
      />
      <PlanTabs current="week" />

      <Card className="mb-4">
        <div className="mb-4 grid grid-cols-3 gap-3">
          <Stat label="Focused" value={formatMinutes(focused)} />
          <Stat label="Study days" value={`${studyDays}/7`} />
          <Stat label="Sessions" value={String(weekSessions.length)} />
        </div>
        <ColumnChart data={chart} formatValue={(v) => formatMinutes(v)} height={110} />
      </Card>

      <section className="mb-6">
        <SectionHeader
          title="Weekly goals"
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
        {weekGoals.length === 0 ? (
          <Card padded={false}>
            <EmptyState
              icon="target"
              title="No goals for this week"
              body="A weekly focus target turns your monthly plan into a daily pace."
              action={
                <Button
                  variant="primary"
                  onClick={() => {
                    setEditing(undefined);
                    setSheetOpen(true);
                  }}
                >
                  Set a weekly target
                </Button>
              }
            />
          </Card>
        ) : (
          <div className="space-y-2">
            {weekGoals.map((progress) => (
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

      <section>
        <SectionHeader title="Due this week" />
        {dueThisWeek.length === 0 ? (
          <Card padded={false}>
            <EmptyState icon="calendar" title="Nothing is due this week" />
          </Card>
        ) : (
          <Card padded={false} className="divide-y divide-line">
            {dueThisWeek.map((chapter) => {
              const subject = subjects.find((s) => s.id === chapter.subjectId);
              return (
                <button
                  key={chapter.id}
                  type="button"
                  onClick={() => navigate(`/library/chapters/${chapter.id}`)}
                  className="flex w-full items-center gap-3 px-3.5 py-3 text-left hover:bg-surface-2"
                >
                  <span
                    className="h-2.5 w-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: subject?.color }}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[0.92rem] font-medium">{chapter.name}</span>
                    <span className="text-[0.78rem] text-ink-3">
                      {subject?.name} · {chapter.mastery}% mastery
                    </span>
                  </span>
                  <span className="tnum shrink-0 text-[0.79rem] text-ink-3">
                    {formatDateKey(chapter.targetDate!, settings.dateFormat)}
                  </span>
                </button>
              );
            })}
          </Card>
        )}
        <p className="mt-3 px-1 text-[0.82rem] text-ink-3">
          {plural(dueThisWeek.length, 'topic')} targeted this week.
        </p>
      </section>

      <GoalSheet
        open={sheetOpen}
        onClose={() => setSheetOpen(false)}
        scope="week"
        periodKey={weekKey}
        goal={editing}
        subjects={subjects}
        chapters={chapters}
      />
    </Page>
  );
}
