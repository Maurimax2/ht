import { useNavigate } from 'react-router-dom';
import {
  Badge,
  Button,
  Card,
  ProgressBar,
  SectionHeader,
  Stat,
} from '@/components/ui/primitives';
import { Icon } from '@/components/ui/Icon';
import { Page, Row } from '@/components/ui/layout';
import { NextActionCard } from '@/components/NextActionCard';
import { CoachStrip } from '@/components/CoachStrip';
import { cn } from '@/lib/cn';
import { formatDateKey, greeting, relativeDay } from '@/lib/date';
import { formatMinutes, healthTone, plural } from '@/lib/format';
import { useStudyEngine } from '@/hooks/useStudyEngine';
import { useActivePeriod, useChapters, useSettings, useSubjects } from '@/hooks/useData';
import { isChapterDone } from '@/domain/mastery';

/**
 * The dashboard.
 *
 * Deliberately short. It answers, in order: where am I, what do I do next, how
 * is today going, how is the roadmap, and what is urgent. Anything that is not
 * one of those five things lives a tap away, because a dashboard that shows
 * everything makes the student organise instead of study.
 *
 * The section *order and emphasis* adapt to the academic period — summer leads
 * with the roadmap and preparation; a semester leads with lectures, exams and
 * revision; an exam block leads with the countdown.
 */
export default function Dashboard() {
  const navigate = useNavigate();
  const settings = useSettings();
  const period = useActivePeriod();
  const subjects = useSubjects();
  const chapters = useChapters();
  const engine = useStudyEngine();

  const subject = engine.next.candidate?.subjectId
    ? subjects.find((s) => s.id === engine.next.candidate?.subjectId)
    : undefined;

  const dailyRatio = settings.dailyTargetMinutes
    ? engine.focusedToday / settings.dailyTargetMinutes
    : 0;

  const mode = period?.type ?? 'summer';
  const daysToUniversity = period?.resumeDate
    ? Math.max(0, Math.round((new Date(period.resumeDate).getTime() - Date.now()) / 86_400_000))
    : null;

  const upcoming = chapters
    .filter((c) => !c.archived && c.kind !== 'section' && !isChapterDone(c) && c.targetDate)
    .sort((a, b) => (a.targetDate ?? '').localeCompare(b.targetDate ?? ''))
    .slice(0, 3);

  const dailyGoalsDone = engine.dailyGoals.filter((g) => g.done).length;

  return (
    <Page>
      {/* ------------------------------ header --------------------------- */}
      <header className="mb-5">
        <h1 className="text-[1.6rem] font-semibold leading-tight tracking-[-0.025em]">
          {greeting()}
          {settings.name ? `, ${settings.name.split(' ')[0]}` : ''}
        </h1>
        <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[0.88rem] text-ink-2">
          <span>Year {settings.degreeYear} Medical School</span>
          <span className="text-ink-3">·</span>
          <span>{periodLabel(mode)}</span>
        </div>
        {daysToUniversity !== null && mode === 'summer' ? (
          <p className="mt-2 text-[0.92rem]">
            <span className="tnum text-[1.15rem] font-semibold text-accent">{daysToUniversity}</span>
            <span className="ml-1.5 text-ink-2">
              {daysToUniversity === 1 ? 'day' : 'days'} until university
            </span>
          </p>
        ) : null}
      </header>

      {/* --------------------------- next action -------------------------
          This sits above everything else — including the coach — because the
          whole product promise is that opening the app tells you what to do,
          not what to read. */}
      <NextActionCard
        task={engine.next.task}
        candidate={engine.next.candidate}
        subject={subject}
        className="mb-4"
      />

      <CoachStrip messages={engine.coach} className="mb-6" limit={1} />

      {/* ------------------------------ today ---------------------------- */}
      <section className="mb-6">
        <SectionHeader
          title="Today"
          action={
            <Button size="sm" variant="ghost" iconRight="chevronRight" onClick={() => navigate('/plan')}>
              Plan
            </Button>
          }
        />
        <Card>
          <div className="flex items-end justify-between gap-4">
            <div>
              <div className="tnum text-[1.7rem] font-semibold leading-none">
                {formatMinutes(engine.focusedToday)}
              </div>
              <div className="mt-1 text-[0.8rem] text-ink-3">
                of {formatMinutes(settings.dailyTargetMinutes)} target
              </div>
            </div>
            <div className="text-right">
              <div className="tnum text-[1.7rem] font-semibold leading-none">
                {dailyGoalsDone}
                <span className="text-ink-3">/{engine.dailyGoals.length || '—'}</span>
              </div>
              <div className="mt-1 text-[0.8rem] text-ink-3">daily goals</div>
            </div>
          </div>
          <ProgressBar
            className="mt-3"
            value={dailyRatio}
            tone={
              engine.focusedToday >= settings.dailyTargetMinutes
                ? 'ok'
                : engine.focusedToday >= settings.dailyMinimumMinutes
                  ? 'accent'
                  : 'warn'
            }
          />
          <div className="mt-2 flex justify-between text-[0.75rem] text-ink-3">
            <span>Minimum {formatMinutes(settings.dailyMinimumMinutes)}</span>
            <span>Excellent {formatMinutes(settings.dailyExcellentMinutes)}</span>
          </div>
          {engine.sessionsToday > 0 ? (
            <div className="mt-3 border-t border-line pt-3 text-[0.82rem] text-ink-2">
              {plural(engine.sessionsToday, 'session')} · {Math.round(engine.efficiencyToday * 100)}%
              focus efficiency
            </div>
          ) : null}
        </Card>
      </section>

      {/* ------------------------------ roadmap -------------------------- */}
      {engine.roadmap ? (
        <section className="mb-6">
          <SectionHeader
            title={mode === 'summer' ? 'Summer roadmap' : 'Semester roadmap'}
            action={
              <Button
                size="sm"
                variant="ghost"
                iconRight="chevronRight"
                onClick={() => navigate('/plan/roadmap')}
              >
                Open
              </Button>
            }
          />
          <Card>
            <div className="flex items-center justify-between gap-4">
              <div className="tnum text-[1.7rem] font-semibold leading-none">
                {engine.roadmap.completion}%
              </div>
              <Badge tone={healthTone(engine.roadmap.health.state)}>
                {engine.roadmap.health.state === 'on_track'
                  ? 'On track'
                  : engine.roadmap.health.state === 'slightly_behind'
                    ? 'Slightly behind'
                    : engine.roadmap.health.state === 'at_risk'
                      ? 'At risk'
                      : engine.roadmap.health.state === 'critical'
                        ? 'Critical'
                        : 'Complete'}
              </Badge>
            </div>
            <ProgressBar
              className="mt-3"
              value={engine.roadmap.completion / 100}
              marker={engine.roadmap.clock.timeRatio}
              tone={healthTone(engine.roadmap.health.state)}
            />
            <p className="mt-2.5 text-[0.84rem] leading-snug text-ink-2">
              {engine.roadmap.health.message}
            </p>
            <div className="mt-3 grid grid-cols-3 gap-3 border-t border-line pt-3">
              <Stat
                label="Topics"
                value={`${engine.roadmap.chaptersCompleted}/${engine.roadmap.chaptersTotal}`}
              />
              <Stat label="Focused" value={formatMinutes(engine.roadmap.focusedMinutes)} />
              <Stat label="Days left" value={String(engine.roadmap.clock.remainingDays)} />
            </div>
          </Card>
        </section>
      ) : null}

      {/* ------------------------------ urgent --------------------------- */}
      {engine.overdueRevisions > 0 || engine.overdueChapters.length > 0 || engine.openMistakes >= 5 ? (
        <section className="mb-6">
          <SectionHeader title="Urgent" />
          <Card padded={false} className="divide-y divide-line">
            {engine.overdueRevisions > 0 ? (
              <Row
                to="/study/revision"
                trailing={<Icon name="chevronRight" size={16} className="text-ink-3" />}
              >
                <span className="flex items-center gap-2.5">
                  <span className="flex h-8 w-8 items-center justify-center rounded-md bg-danger/12 text-danger">
                    <Icon name="refresh" size={16} />
                  </span>
                  <span>
                    <span className="block text-[0.92rem] font-medium">
                      {plural(engine.overdueRevisions, 'overdue revision')}
                    </span>
                    <span className="text-[0.79rem] text-ink-3">
                      Retention decays fastest right here
                    </span>
                  </span>
                </span>
              </Row>
            ) : null}
            {engine.overdueChapters.length > 0 ? (
              <Row
                to="/plan/timeline"
                trailing={<Icon name="chevronRight" size={16} className="text-ink-3" />}
              >
                <span className="flex items-center gap-2.5">
                  <span className="flex h-8 w-8 items-center justify-center rounded-md bg-warn/14 text-warn">
                    <Icon name="alert" size={16} />
                  </span>
                  <span>
                    <span className="block text-[0.92rem] font-medium">
                      {plural(engine.overdueChapters.length, 'topic')} past target date
                    </span>
                    <span className="truncate text-[0.79rem] text-ink-3">
                      {engine.overdueChapters
                        .slice(0, 2)
                        .map((c) => c.name)
                        .join(', ')}
                    </span>
                  </span>
                </span>
              </Row>
            ) : null}
            {engine.openMistakes >= 5 ? (
              <Row
                to="/library/mistakes"
                trailing={<Icon name="chevronRight" size={16} className="text-ink-3" />}
              >
                <span className="flex items-center gap-2.5">
                  <span className="flex h-8 w-8 items-center justify-center rounded-md bg-info/12 text-info">
                    <Icon name="question" size={16} />
                  </span>
                  <span>
                    <span className="block text-[0.92rem] font-medium">
                      {plural(engine.openMistakes, 'unresolved mistake')}
                    </span>
                    <span className="text-[0.79rem] text-ink-3">Your highest-yield revision</span>
                  </span>
                </span>
              </Row>
            ) : null}
          </Card>
        </section>
      ) : null}

      {/* ------------------------------ this week ------------------------ */}
      {engine.weeklyFocusGoal ? (
        <section className="mb-6">
          <SectionHeader
            title="This week"
            action={
              <Button
                size="sm"
                variant="ghost"
                iconRight="chevronRight"
                onClick={() => navigate('/plan/week')}
              >
                Open
              </Button>
            }
          />
          <Card>
            <div className="flex items-baseline justify-between gap-3">
              <span className="tnum text-[1.35rem] font-semibold leading-none">
                {engine.weeklyFocusGoal.currentLabel}
              </span>
              <span className="text-[0.88rem] text-ink-3">
                of {engine.weeklyFocusGoal.targetLabel}
              </span>
            </div>
            <ProgressBar
              className="mt-3"
              value={engine.weeklyFocusGoal.ratio}
              marker={engine.weeklyFocusGoal.daysElapsed / engine.weeklyFocusGoal.daysTotal}
              tone={healthTone(engine.weeklyFocusGoal.health.state)}
            />
            {engine.weeklyFocusGoal.daysRemaining > 0 && !engine.weeklyFocusGoal.done ? (
              <p className="mt-2.5 text-[0.84rem] text-ink-2">
                {formatMinutes(engine.weeklyFocusGoal.remaining)} remaining ·{' '}
                {formatMinutes(engine.weeklyFocusGoal.requiredPerDay)}/day for the last{' '}
                {plural(engine.weeklyFocusGoal.daysRemaining, 'day')}
              </p>
            ) : null}
          </Card>
        </section>
      ) : null}

      {/* ------------------------------ upcoming ------------------------- */}
      {upcoming.length ? (
        <section>
          <SectionHeader title="Upcoming" />
          <Card padded={false} className="divide-y divide-line">
            {upcoming.map((chapter) => {
              const s = subjects.find((x) => x.id === chapter.subjectId);
              const overdue = (chapter.targetDate ?? '') < engine.today;
              return (
                <Row
                  key={chapter.id}
                  to={`/library/chapters/${chapter.id}`}
                  trailing={
                    <span
                      className={cn(
                        'shrink-0 text-right text-[0.78rem]',
                        overdue ? 'text-danger' : 'text-ink-3',
                      )}
                    >
                      <span className="block font-medium">
                        {formatDateKey(chapter.targetDate!, settings.dateFormat)}
                      </span>
                      <span>{relativeDay(chapter.targetDate!)}</span>
                    </span>
                  }
                >
                  <span className="flex items-center gap-2.5">
                    <span
                      className="h-2.5 w-2.5 shrink-0 rounded-full"
                      style={{ backgroundColor: s?.color }}
                    />
                    <span className="min-w-0">
                      <span className="block truncate text-[0.92rem] font-medium">
                        {chapter.name}
                      </span>
                      <span className="text-[0.79rem] text-ink-3">
                        {s?.name} · {chapter.mastery}% mastery
                      </span>
                    </span>
                  </span>
                </Row>
              );
            })}
          </Card>
        </section>
      ) : null}
    </Page>
  );
}

function periodLabel(type: string): string {
  switch (type) {
    case 'summer':
      return 'Summer preparation';
    case 'semester':
      return 'Semester in progress';
    case 'exam':
      return 'Exam period';
    default:
      return 'Vacation';
  }
}
