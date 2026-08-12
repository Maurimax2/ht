import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Field,
  SectionHeader,
  Stat,
  Tabs,
  Textarea,
  useToast,
} from '@/components/ui/primitives';
import { Icon } from '@/components/ui/Icon';
import { Page, PageHeader } from '@/components/ui/layout';
import { ColumnChart } from '@/components/ui/charts';
import { cn } from '@/lib/cn';
import {
  addDaysKey,
  addMonths,
  formatLongDate,
  monthEnd,
  monthLabel,
  monthStart,
  todayKey,
  toMonthKey,
  toWeekKey,
  weekDays,
  weekdayShort,
} from '@/lib/date';
import { formatMinutes, percent, plural } from '@/lib/format';
import { newId } from '@/lib/id';
import {
  useAnswers,
  useChapters,
  useDayReviews,
  useGoals,
  useFlashcards,
  usePeriodicReviews,
  useQuestions,
  useRevisions,
  useSessions,
  useSettings,
  useSubjects,
} from '@/hooks/useData';
import { putDayReview, putPeriodicReview } from '@/db/repo';
import { aggregate, focusedMinutesOf } from '@/domain/session';
import { computeGoalProgress, type GoalContext } from '@/domain/goals';
import { subjectStandings } from '@/domain/analytics';
import { isChapterDone } from '@/domain/mastery';

type Tab = 'day' | 'week' | 'month';

/**
 * Reviews.
 *
 * Accountability, not scoring. The daily question — "did you give today your
 * best?" — is recorded because a student who answers it honestly every evening
 * behaves differently from one who never asks. Nothing punishes a "no".
 */
export default function Reviews() {
  const [tab, setTab] = useState<Tab>('day');
  return (
    <Page>
      <PageHeader back="/progress" title="Reviews" />
      <Tabs
        className="mb-5"
        value={tab}
        onChange={setTab}
        options={[
          { value: 'day' as Tab, label: 'Daily' },
          { value: 'week' as Tab, label: 'Weekly' },
          { value: 'month' as Tab, label: 'Monthly' },
        ]}
      />
      {tab === 'day' ? <DailyReview /> : null}
      {tab === 'week' ? <WeeklyReview /> : null}
      {tab === 'month' ? <MonthlyReview /> : null}
    </Page>
  );
}

/* ========================================================================== *
 * Daily
 * ========================================================================== */

function DailyReview() {
  const toast = useToast();
  const settings = useSettings();
  const sessions = useSessions();
  const subjects = useSubjects();
  const chapters = useChapters();
  const goals = useGoals();
  const answers = useAnswers();
  const questions = useQuestions();
  const revisions = useRevisions();
  const flashcards = useFlashcards();
  const reviews = useDayReviews();

  const today = todayKey();
  const [note, setNote] = useState('');

  const existing = reviews.find((r) => r.date === today);
  const daySessions = sessions.filter((s) => s.date === today);
  const agg = aggregate(daySessions);

  const ctx: GoalContext = {
    sessions,
    chapters,
    answers,
    questions,
    revisions,
    flashcards,
    firstDayOfWeek: settings.firstDayOfWeek,
  };
  const dayGoals = goals
    .filter((g) => g.scope === 'day' && g.periodKey === today)
    .map((g) => computeGoalProgress(g, ctx));
  const goalsDone = dayGoals.filter((g) => g.done).length;

  const standings = subjectStandings({ subjects, chapters, sessions, answers, questions });
  const withData = standings.filter((s) => s.chapters > 0);
  const strongest = [...withData].sort((a, b) => b.mastery - a.mastery)[0];
  const weakest = [...withData].sort((a, b) => a.mastery - b.mastery)[0];
  const mostPostponed = [...chapters].sort((a, b) => b.postponeCount - a.postponeCount)[0];

  const record = async (gaveBest: boolean) => {
    await putDayReview({
      id: existing?.id ?? newId(),
      date: today,
      plannedMinutes: agg.plannedMinutes,
      focusedMinutes: agg.focusedMinutes,
      goalsCompleted: goalsDone,
      goalsTotal: dayGoals.length,
      bestSubjectId: strongest?.subject.id,
      weakestSubjectId: weakest?.subject.id,
      mostPostponed: mostPostponed?.postponeCount ? mostPostponed.name : undefined,
      tomorrowPriority: weakest?.subject.name,
      gaveBest,
      note,
      createdAt: Date.now(),
    });
    toast.push('Recorded. Tomorrow is a fresh day.', 'neutral');
  };

  return (
    <>
      <Card className="mb-4">
        <h2 className="mb-3 text-[0.95rem] font-semibold">{formatLongDate(today)}</h2>
        <div className="grid grid-cols-3 gap-3">
          <Stat label="Planned" value={formatMinutes(agg.plannedMinutes)} />
          <Stat label="Focused" value={formatMinutes(agg.focusedMinutes)} />
          <Stat
            label="Efficiency"
            value={agg.sessions ? percent(agg.efficiency) : '—'}
            tone={agg.efficiency >= 0.8 ? 'ok' : agg.efficiency >= 0.6 ? 'warn' : 'neutral'}
          />
        </div>
        <div className="mt-4 space-y-1.5 border-t border-line pt-3 text-[0.86rem]">
          <Line label="Goals" value={`${goalsDone}/${dayGoals.length || 0} completed`} />
          {strongest ? <Line label="Strongest subject" value={strongest.subject.name} /> : null}
          {weakest ? <Line label="Weakest subject" value={weakest.subject.name} /> : null}
          {mostPostponed?.postponeCount ? (
            <Line label="Most postponed" value={mostPostponed.name} />
          ) : null}
          {weakest ? <Line label="Tomorrow's priority" value={weakest.subject.name} /> : null}
        </div>
      </Card>

      <Card className="mb-4">
        <Field label="Anything worth remembering about today?">
          <Textarea
            rows={3}
            value={note || existing?.note || ''}
            onChange={(e) => setNote(e.target.value)}
            placeholder="What worked, what got in the way."
          />
        </Field>
      </Card>

      <Card className="mb-6">
        <p className="mb-3 text-[0.98rem] font-medium">Did you give today your best?</p>
        <div className="flex gap-2">
          <Button block variant="primary" onClick={() => void record(true)}>
            Yes
          </Button>
          <Button block onClick={() => void record(false)}>
            No
          </Button>
        </div>
        <p className="mt-3 text-[0.8rem] leading-snug text-ink-3">
          This is for accountability, not guilt. A "no" changes nothing except what you notice
          tomorrow.
        </p>
        {existing?.gaveBest !== undefined ? (
          <Badge className="mt-3" tone={existing.gaveBest ? 'ok' : 'neutral'}>
            Already answered: {existing.gaveBest ? 'yes' : 'no'}
          </Badge>
        ) : null}
      </Card>

      {reviews.length ? (
        <section>
          <SectionHeader title="Past days" />
          <Card padded={false} className="divide-y divide-line">
            {reviews.slice(0, 14).map((review) => (
              <div key={review.id} className="flex items-center gap-3 px-3.5 py-2.5">
                <span className="w-24 shrink-0 text-[0.82rem] text-ink-3">
                  {formatLongDate(review.date).split(',')[0]}
                </span>
                <span className="tnum min-w-0 flex-1 text-[0.86rem]">
                  {formatMinutes(review.focusedMinutes)}
                </span>
                {review.gaveBest !== undefined ? (
                  <Icon
                    name={review.gaveBest ? 'check' : 'minus'}
                    size={15}
                    className={review.gaveBest ? 'text-ok' : 'text-ink-3'}
                  />
                ) : null}
              </div>
            ))}
          </Card>
        </section>
      ) : null}
    </>
  );
}

/* ========================================================================== *
 * Weekly
 * ========================================================================== */

function WeeklyReview() {
  const navigate = useNavigate();
  const toast = useToast();
  const settings = useSettings();
  const sessions = useSessions();
  const subjects = useSubjects();
  const chapters = useChapters();
  const answers = useAnswers();
  const questions = useQuestions();
  const revisions = useRevisions();
  const periodic = usePeriodicReviews();

  const weekKey = toWeekKey(addDaysKey(todayKey(), -7), settings.firstDayOfWeek);
  const days = weekDays(weekKey, settings.firstDayOfWeek);
  const start = days[0];
  const end = days[6];

  const weekSessions = sessions.filter((s) => s.date >= start && s.date <= end);
  const agg = aggregate(weekSessions);
  const weekAnswers = answers.filter((a) => a.date >= start && a.date <= end);
  const completedRevisions = revisions.filter(
    (r) => r.completedAt && new Date(r.completedAt).toISOString().slice(0, 10) >= start,
  );

  const standings = subjectStandings({ subjects, chapters, sessions, answers, questions });
  const neglected = standings
    .filter((s) => s.chapters > 0)
    .sort((a, b) => (b.daysSinceStudied ?? 999) - (a.daysSinceStudied ?? 999))
    .slice(0, 3);
  const weakest = standings.filter((s) => s.chapters > 0).sort((a, b) => a.mastery - b.mastery).slice(0, 3);

  const acknowledged = periodic.find((p) => p.kind === 'week' && p.periodKey === weekKey);

  const priorities = useMemo(() => {
    const list: string[] = [];
    for (const s of weakest) list.push(`Lift ${s.subject.name} — currently ${s.mastery}% mastery`);
    for (const s of neglected.slice(0, 1)) {
      if ((s.daysSinceStudied ?? 0) > 7) list.push(`Return to ${s.subject.name} — untouched for ${s.daysSinceStudied} days`);
    }
    const overdue = chapters.filter(
      (c) => !isChapterDone(c) && c.targetDate && c.targetDate < todayKey() && c.kind !== 'section',
    );
    if (overdue.length) list.push(`Rescope or finish ${plural(overdue.length, 'overdue topic')}`);
    return list.slice(0, 4);
  }, [weakest, neglected, chapters]);

  if (!weekSessions.length) {
    return (
      <Card padded={false}>
        <EmptyState
          icon="calendar"
          title="No data for last week"
          body="Weekly reviews appear once you have a week of study behind you."
        />
      </Card>
    );
  }

  return (
    <>
      <Card className="mb-4">
        <h2 className="mb-3 text-[0.95rem] font-semibold">Week of {start}</h2>
        <div className="mb-4 grid grid-cols-2 gap-4 sm:grid-cols-4">
          <Stat label="Focused" value={formatMinutes(agg.focusedMinutes)} />
          <Stat label="Sessions" value={String(agg.sessions)} />
          <Stat label="Efficiency" value={percent(agg.efficiency)} />
          <Stat label="Questions" value={String(weekAnswers.length)} />
        </div>
        <ColumnChart
          data={days.map((d) => ({
            key: d,
            label: weekdayShort(d).slice(0, 2),
            value: focusedMinutesOf(sessions.filter((s) => s.date === d)),
            reference: settings.dailyTargetMinutes,
          }))}
          formatValue={(v) => formatMinutes(v)}
        />
        <div className="mt-4 space-y-1.5 border-t border-line pt-3 text-[0.86rem]">
          <Line label="Revisions completed" value={String(completedRevisions.length)} />
          <Line
            label="Question accuracy"
            value={
              weekAnswers.length
                ? percent(weekAnswers.filter((a) => a.correct).length / weekAnswers.length)
                : '—'
            }
          />
          <Line label="Abandoned sessions" value={String(agg.abandoned)} />
        </div>
      </Card>

      <Card className="mb-4">
        <h3 className="mb-2 text-[0.72rem] font-semibold uppercase tracking-[0.09em] text-ink-3">
          Weakest subjects
        </h3>
        {weakest.map((s) => (
          <div key={s.subject.id} className="flex items-center justify-between py-1.5">
            <span className="flex items-center gap-2 text-[0.88rem]">
              <span className="h-2 w-2 rounded-full" style={{ backgroundColor: s.subject.color }} />
              {s.subject.name}
            </span>
            <span className="tnum text-[0.86rem] font-medium">{s.mastery}%</span>
          </div>
        ))}
      </Card>

      <Card className="mb-4">
        <h3 className="mb-2 text-[0.72rem] font-semibold uppercase tracking-[0.09em] text-accent">
          Next week's priorities
        </h3>
        {priorities.length === 0 ? (
          <p className="text-[0.86rem] text-ink-2">Nothing is flagged — keep the current plan.</p>
        ) : (
          <ul className="space-y-1.5">
            {priorities.map((p) => (
              <li key={p} className="flex items-start gap-2 text-[0.88rem] text-ink-2">
                <span className="mt-[0.45rem] h-1 w-1 shrink-0 rounded-full bg-accent" />
                {p}
              </li>
            ))}
          </ul>
        )}
        <div className="mt-4 flex gap-2">
          <Button
            block
            variant="primary"
            disabled={!!acknowledged}
            onClick={async () => {
              await putPeriodicReview({
                id: newId(),
                kind: 'week',
                periodKey: weekKey,
                acknowledgedAt: Date.now(),
                note: '',
                nextPriorities: priorities,
              });
              toast.push('Priorities accepted.', 'ok');
            }}
          >
            {acknowledged ? 'Accepted' : 'Accept'}
          </Button>
          <Button block onClick={() => navigate('/plan/week')}>
            Edit the week
          </Button>
        </div>
      </Card>
    </>
  );
}

/* ========================================================================== *
 * Monthly
 * ========================================================================== */

function MonthlyReview() {
  const navigate = useNavigate();
  const settings = useSettings();
  const sessions = useSessions();
  const subjects = useSubjects();
  const chapters = useChapters();
  const answers = useAnswers();
  const questions = useQuestions();
  const goals = useGoals();
  const revisions = useRevisions();
  const flashcards = useFlashcards();

  const monthKey = addMonths(toMonthKey(todayKey()), -1);
  const start = monthStart(monthKey);
  const end = monthEnd(monthKey);

  const monthSessions = sessions.filter((s) => s.date >= start && s.date <= end);
  const agg = aggregate(monthSessions);
  const studyDays = new Set(monthSessions.map((s) => s.date)).size;
  const monthAnswers = answers.filter((a) => a.date >= start && a.date <= end);

  const ctx: GoalContext = {
    sessions,
    chapters,
    answers,
    questions,
    revisions,
    flashcards,
    firstDayOfWeek: settings.firstDayOfWeek,
  };
  const monthGoals = goals
    .filter((g) => g.scope === 'month' && g.periodKey === monthKey)
    .map((g) => computeGoalProgress(g, ctx));

  const standings = subjectStandings({ subjects, chapters, sessions, answers, questions }).filter(
    (s) => s.chapters > 0,
  );
  const best = [...standings].sort((a, b) => b.mastery - a.mastery)[0];
  const worst = [...standings].sort((a, b) => a.mastery - b.mastery)[0];

  const completedThisMonth = chapters.filter(
    (c) => isChapterDone(c) && c.completedDate && c.completedDate >= start && c.completedDate <= end,
  );
  const overdue = chapters.filter(
    (c) => !isChapterDone(c) && c.targetDate && c.targetDate < todayKey() && c.kind !== 'section',
  );

  if (!monthSessions.length) {
    return (
      <Card padded={false}>
        <EmptyState
          icon="calendar"
          title={`No data for ${monthLabel(monthKey)}`}
          body="Monthly reviews appear once a full month of study is behind you."
        />
      </Card>
    );
  }

  return (
    <>
      <Card className="mb-4">
        <h2 className="mb-3 text-[0.95rem] font-semibold">{monthLabel(monthKey)}</h2>
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          <Stat label="Focused" value={formatMinutes(agg.focusedMinutes)} />
          <Stat label="Study days" value={String(studyDays)} />
          <Stat
            label="Daily average"
            value={studyDays ? formatMinutes(Math.round(agg.focusedMinutes / studyDays)) : '—'}
          />
          <Stat label="Efficiency" value={percent(agg.efficiency)} />
        </div>
        <div className="mt-4 space-y-1.5 border-t border-line pt-3 text-[0.86rem]">
          <Line
            label="Goals completed"
            value={`${monthGoals.filter((g) => g.done).length}/${monthGoals.length}`}
          />
          <Line label="Topics completed" value={String(completedThisMonth.length)} />
          <Line label="Topics overdue" value={String(overdue.length)} />
          <Line
            label="Question accuracy"
            value={
              monthAnswers.length
                ? percent(monthAnswers.filter((a) => a.correct).length / monthAnswers.length)
                : '—'
            }
          />
          {best ? <Line label="Best subject" value={`${best.subject.name} (${best.mastery}%)`} /> : null}
          {worst ? (
            <Line label="Weakest subject" value={`${worst.subject.name} (${worst.mastery}%)`} />
          ) : null}
        </div>
      </Card>

      <Card>
        <h3 className="mb-2 text-[0.72rem] font-semibold uppercase tracking-[0.09em] text-accent">
          Next month
        </h3>
        <p className="text-[0.88rem] leading-relaxed text-ink-2">
          {worst
            ? `Put ${worst.subject.name} first — it is your weakest at ${worst.mastery}%. `
            : ''}
          {overdue.length
            ? `Rescope ${plural(overdue.length, 'overdue topic')} rather than carrying them forward silently. `
            : ''}
          {studyDays < 20
            ? `You studied on ${studyDays} days — consistency will move the needle more than longer sessions.`
            : `You studied on ${studyDays} days. Hold that.`}
        </p>
        <Button className="mt-4" block variant="primary" onClick={() => navigate('/plan/month')}>
          Set next month's goals
        </Button>
      </Card>
    </>
  );
}

function Line({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <span className="text-ink-3">{label}</span>
      <span className={cn('tnum font-medium text-ink')}>{value}</span>
    </div>
  );
}
