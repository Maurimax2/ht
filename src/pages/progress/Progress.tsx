import { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button, Card, ProgressBar, SectionHeader, Ring, Stat } from '@/components/ui/primitives';
import { Icon } from '@/components/ui/Icon';
import { Page, PageHeader, Row } from '@/components/ui/layout';
import { Heatmap, ColumnChart } from '@/components/ui/charts';
import { cn } from '@/lib/cn';
import { addDaysKey, todayKey } from '@/lib/date';
import { formatMinutes, masteryBand, plural } from '@/lib/format';
import {
  useAnswers,
  useChapters,
  useDayReviews,
  useFlashcards,
  useQuestions,
  useRevisions,
  useSessions,
  useSettings,
  useSubjects,
} from '@/hooks/useData';
import { useStudyEngine } from '@/hooks/useStudyEngine';
import {
  buildHeatmap,
  studyQualityScore,
  subjectStandings,
  weeklyTrend,
} from '@/domain/analytics';

/**
 * My progress.
 *
 * A performance centre, not a trophy cabinet. The headline is the study
 * quality score — which is deliberately *not* hours — followed by consistency,
 * the subjects that are drifting, and revision health.
 */
export default function Progress() {
  const navigate = useNavigate();
  const settings = useSettings();
  const subjects = useSubjects();
  const chapters = useChapters();
  const sessions = useSessions();
  const answers = useAnswers();
  const questions = useQuestions();
  const revisions = useRevisions();
  const flashcards = useFlashcards();
  const reviews = useDayReviews();
  const engine = useStudyEngine();

  const today = todayKey();
  const quality = useMemo(
    () => studyQualityScore({ sessions, answers, revisions, chapters, settings }),
    [sessions, answers, revisions, chapters, settings],
  );
  const heat = useMemo(
    () => buildHeatmap(sessions, addDaysKey(today, -83), today, settings),
    [sessions, today, settings],
  );
  const trend = useMemo(() => weeklyTrend(sessions, settings, 8), [sessions, settings]);
  const standings = useMemo(
    () => subjectStandings({ subjects, chapters, sessions, answers, questions }),
    [subjects, chapters, sessions, answers, questions],
  );

  const pendingRevisions = revisions.filter((r) => !r.completedAt);
  const revisionHealth = pendingRevisions.length
    ? Math.round((1 - pendingRevisions.filter((r) => r.dueDate < today).length / pendingRevisions.length) * 100)
    : 100;

  const weakest = [...standings].filter((s) => s.chapters > 0).sort((a, b) => a.mastery - b.mastery);

  return (
    <Page>
      <PageHeader title="My progress" subtitle="Measured from what actually happened, not what was planned." />

      {/* ------------------------------ quality -------------------------- */}
      <Card className="mb-4">
        <div className="flex items-center gap-5">
          <Ring
            value={quality.score / 100}
            size={92}
            stroke={9}
            tone={quality.score >= 75 ? 'ok' : quality.score >= 50 ? 'accent' : 'warn'}
          >
            <span className="tnum text-[1.5rem] font-semibold leading-none">{quality.score}</span>
          </Ring>
          <div className="min-w-0 flex-1">
            <h2 className="text-[1rem] font-semibold">Study quality</h2>
            <p className="mt-1 text-[0.83rem] leading-snug text-ink-2">
              Focus, completion, recall, accuracy and consistency over 30 days. Hours alone do not
              move this.
            </p>
          </div>
        </div>
        <div className="mt-4 space-y-2.5 border-t border-line pt-3">
          {quality.components.map((component) => (
            <div key={component.label}>
              <div className="flex items-baseline justify-between text-[0.82rem]">
                <span className="text-ink-2">{component.label}</span>
                <span className="tnum font-medium">{Math.round(component.value)}%</span>
              </div>
              <ProgressBar className="mt-1" value={component.value / 100} height="h-1" tone="neutral" />
              <p className="mt-0.5 text-[0.72rem] text-ink-3">{component.hint}</p>
            </div>
          ))}
        </div>
      </Card>

      {/* ------------------------------ streaks -------------------------- */}
      <Card className="mb-4">
        <div className="grid grid-cols-3 gap-3">
          <Stat
            label="Study streak"
            value={plural(engine.streaks.studyStreak, 'day')}
            sub={`best ${engine.streaks.bestStudyStreak}`}
          />
          <Stat
            label="Minimum streak"
            value={plural(engine.streaks.minimumStreak, 'day')}
            sub={`≥ ${formatMinutes(settings.dailyMinimumMinutes)}`}
          />
          <Stat
            label="Revision health"
            value={`${revisionHealth}%`}
            tone={revisionHealth >= 90 ? 'ok' : revisionHealth >= 70 ? 'warn' : 'danger'}
            sub={`${pendingRevisions.filter((r) => r.dueDate < today).length} overdue`}
          />
        </div>
        {engine.streaks.daysSinceStudy >= 2 ? (
          <p className="mt-3 rounded-md bg-surface-2 px-3 py-2 text-[0.83rem] text-ink-2">
            {engine.streaks.daysSinceStudy} days without focused study. A streak is a side effect,
            not the goal — start with ten minutes.
          </p>
        ) : null}
      </Card>

      {/* ------------------------------ consistency ---------------------- */}
      <section className="mb-6">
        <SectionHeader title="Consistency" hint="The last twelve weeks." />
        <Card>
          <Heatmap cells={heat} columns={7} onSelect={() => navigate('/progress/analytics')} />
        </Card>
      </section>

      {/* ------------------------------ trend ---------------------------- */}
      <section className="mb-6">
        <SectionHeader
          title="Focused time by week"
          action={
            <Button
              size="sm"
              variant="ghost"
              iconRight="chevronRight"
              onClick={() => navigate('/progress/analytics')}
            >
              Analytics
            </Button>
          }
        />
        <Card>
          <ColumnChart
            data={trend.map((point) => ({
              key: point.key,
              label: point.label,
              value: point.focusedMinutes,
            }))}
            formatValue={(v) => formatMinutes(v)}
          />
        </Card>
      </section>

      {/* ------------------------------ subjects ------------------------- */}
      <section className="mb-6">
        <SectionHeader title="Subject standing" hint="Weakest first — that is where the marks are." />
        <Card padded={false} className="divide-y divide-line">
          {weakest.map((standing) => {
            const band = masteryBand(standing.mastery);
            return (
              <Row
                key={standing.subject.id}
                to={`/library/subjects/${standing.subject.id}`}
                trailing={
                  <span className="shrink-0 text-right">
                    <span className={cn('tnum block text-[0.95rem] font-semibold')}>
                      {standing.mastery}%
                    </span>
                    <span className="block text-[0.72rem] text-ink-3">{band.label}</span>
                  </span>
                }
              >
                <span className="flex items-center gap-2.5">
                  <span
                    className="h-2.5 w-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: standing.subject.color }}
                  />
                  <span className="min-w-0">
                    <span className="block truncate text-[0.92rem] font-medium">
                      {standing.subject.name}
                    </span>
                    <span className="block text-[0.77rem] text-ink-3">
                      {standing.completed}/{standing.chapters} topics ·{' '}
                      {formatMinutes(standing.focusedMinutes)}
                      {standing.accuracy !== null
                        ? ` · ${Math.round(standing.accuracy * 100)}% accuracy`
                        : ''}
                      {standing.daysSinceStudied !== null && standing.daysSinceStudied > 10
                        ? ` · ${standing.daysSinceStudied}d untouched`
                        : ''}
                    </span>
                  </span>
                </span>
              </Row>
            );
          })}
        </Card>
      </section>

      <div className="grid gap-2 sm:grid-cols-3">
        <Button block icon="progress" onClick={() => navigate('/progress/analytics')}>
          Analytics
        </Button>
        <Button block icon="list" onClick={() => navigate('/progress/reviews')}>
          Reviews
          {reviews.length ? <span className="ml-1 text-ink-3">({reviews.length})</span> : null}
        </Button>
        <Button block icon="target" onClick={() => navigate('/progress/objective')}>
          Objective
        </Button>
      </div>

      <p className="mt-4 flex items-start gap-2 text-[0.79rem] leading-snug text-ink-3">
        <Icon name="info" size={13} className="mt-0.5" />
        {plural(flashcards.length, 'flashcard')} · {plural(questions.length, 'question')} ·{' '}
        {plural(sessions.length, 'session')} recorded.
      </p>
    </Page>
  );
}
