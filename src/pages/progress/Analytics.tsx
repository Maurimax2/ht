import { useMemo, useState } from 'react';
import { Card, ChipGroup, EmptyState, SectionHeader, Stat } from '@/components/ui/primitives';
import { Icon } from '@/components/ui/Icon';
import { Page, PageHeader } from '@/components/ui/layout';
import { ColumnChart, DistributionBar, HourChart, LineChart } from '@/components/ui/charts';
import { cn } from '@/lib/cn';
import { formatMinutes, percent, plural } from '@/lib/format';
import {
  useAnswers,
  useBehaviour,
  useChapters,
  useQuestions,
  useSessions,
  useSettings,
  useSubjects,
} from '@/hooks/useData';
import { monthlyTrend, procrastinationReport, weeklyTrend } from '@/domain/analytics';
import { focusedMinutesOf } from '@/domain/session';
import { productiveHours } from '@/domain/planner';

type Range = 'week' | 'month';

/**
 * Analytics.
 *
 * Four questions, in order of usefulness: is the focused time real, when am I
 * actually good, what am I avoiding, and where is the time going. Nothing here
 * is decorative — every panel exists to change a scheduling decision.
 */
export default function Analytics() {
  const settings = useSettings();
  const sessions = useSessions();
  const subjects = useSubjects();
  const chapters = useChapters();
  const behaviour = useBehaviour();
  const answers = useAnswers();
  const questions = useQuestions();

  const [range, setRange] = useState<Range>('week');

  const trend = useMemo(
    () => (range === 'week' ? weeklyTrend(sessions, settings, 10) : monthlyTrend(sessions, 6)),
    [range, sessions, settings],
  );

  const report = useMemo(
    () => procrastinationReport({ behaviour, sessions, chapters, subjects, settings }),
    [behaviour, sessions, chapters, subjects, settings],
  );

  const hours = useMemo(() => productiveHours(sessions), [sessions]);

  const bySubject = useMemo(
    () =>
      subjects
        .map((subject) => ({
          id: subject.id,
          label: subject.name,
          color: subject.color,
          value: focusedMinutesOf(sessions.filter((s) => s.subjectId === subject.id)),
        }))
        .filter((s) => s.value > 0),
    [subjects, sessions],
  );

  if (sessions.length === 0) {
    return (
      <Page>
        <PageHeader back="/progress" title="Analytics" />
        <Card padded={false}>
          <EmptyState
            icon="progress"
            title="Nothing to analyse yet"
            body="Complete a few study sessions and this fills with your real patterns — productive hours, efficiency, and what you avoid."
          />
        </Card>
      </Page>
    );
  }

  const best = report.bestHours[0];
  const worst = report.worstHours[0];

  return (
    <Page>
      <PageHeader
        back="/progress"
        title="Analytics"
        subtitle={`${plural(sessions.length, 'session')} · ${formatMinutes(report.plannedVsActual.actual)} focused`}
      />

      {/* --------------------------- planned vs actual ------------------- */}
      <Card className="mb-4">
        <h2 className="mb-3 text-[0.72rem] font-semibold uppercase tracking-[0.09em] text-ink-3">
          Available vs actually studied
        </h2>
        <div className="grid grid-cols-3 gap-3">
          <Stat label="Planned" value={formatMinutes(report.plannedVsActual.planned)} />
          <Stat label="Focused" value={formatMinutes(report.plannedVsActual.actual)} />
          <Stat
            label="Efficiency"
            value={percent(report.plannedVsActual.ratio)}
            tone={
              report.plannedVsActual.ratio >= 0.8
                ? 'ok'
                : report.plannedVsActual.ratio >= 0.6
                  ? 'warn'
                  : 'danger'
            }
          />
        </div>
        <p className="mt-3 text-[0.83rem] leading-snug text-ink-2">
          Efficiency is focused time as a share of what you planned. Leaving a timer running lowers
          it; it never raises it.
        </p>
      </Card>

      {/* --------------------------- trend ------------------------------- */}
      <section className="mb-6">
        <SectionHeader title="Trend" />
        <ChipGroup
          className="mb-3"
          value={range}
          onChange={setRange}
          options={[
            { value: 'week' as Range, label: 'By week' },
            { value: 'month' as Range, label: 'By month' },
          ]}
        />
        <Card className="mb-3">
          <h3 className="mb-3 text-[0.8rem] font-medium text-ink-2">Focused time</h3>
          <ColumnChart
            data={trend.map((p) => ({ key: p.key, label: p.label, value: p.focusedMinutes }))}
            formatValue={(v) => formatMinutes(v)}
          />
        </Card>
        <Card>
          <h3 className="mb-3 text-[0.8rem] font-medium text-ink-2">Efficiency</h3>
          <LineChart
            data={trend.map((p) => ({
              key: p.key,
              label: p.label,
              value: Math.round(p.efficiency * 100),
            }))}
            max={100}
            formatValue={(v) => `${Math.round(v)}%`}
          />
        </Card>
      </section>

      {/* --------------------------- productive hours -------------------- */}
      <section className="mb-6">
        <SectionHeader title="When you actually focus" />
        <Card>
          <HourChart hours={hours} />
          {best ? (
            <p className="mt-3 text-[0.86rem] leading-snug text-ink-2">
              Your most productive period is{' '}
              <strong className="text-ink">
                {String(best.hour).padStart(2, '0')}:00–{String(best.hour + 1).padStart(2, '0')}:00
              </strong>
              {report.bestHours[1]
                ? ` (then ${String(report.bestHours[1].hour).padStart(2, '0')}:00)`
                : ''}
              . {worst ? `You get least done around ${String(worst.hour).padStart(2, '0')}:00.` : ''}
            </p>
          ) : null}
        </Card>
      </section>

      {/* --------------------------- procrastination --------------------- */}
      <section className="mb-6">
        <SectionHeader title="Procrastination" hint="Named so it can be changed." />
        <Card className="mb-3">
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            <Stat label="Postponements" value={String(report.postponements)} />
            <Stat label="Abandoned" value={String(report.abandonedSessions)} />
            <Stat
              label="Emergency starts"
              value={String(report.emergencyStarted)}
              sub={`${report.emergencyContinued} continued`}
            />
            <Stat
              label="Conversion"
              value={report.emergencyStarted ? percent(report.conversionRate) : '—'}
              tone={report.conversionRate >= 0.6 ? 'ok' : 'neutral'}
            />
          </div>
          {report.emergencyStarted >= 3 ? (
            <p className="mt-3 text-[0.84rem] leading-snug text-ink-2">
              {Math.round(report.conversionRate * 100)}% of your ten-minute emergency sessions turned
              into real study. When you don't feel like it, starting one is statistically the right
              move.
            </p>
          ) : null}
        </Card>

        <Card className="mb-3">
          <div className="grid grid-cols-2 gap-4">
            <Stat
              label="Delay before starting"
              value={report.averageStartDelayMinutes ? formatMinutes(report.averageStartDelayMinutes) : '—'}
              sub="after your first block opens"
            />
            <Stat
              label="Gap between sessions"
              value={report.averageGapMinutes ? formatMinutes(report.averageGapMinutes) : '—'}
              sub="median dead time"
            />
          </div>
        </Card>

        {report.mostPostponedChapters.length ? (
          <Card padded={false} className="mb-3 divide-y divide-line">
            <h3 className="px-3.5 pb-1 pt-3 text-[0.72rem] font-semibold uppercase tracking-[0.09em] text-ink-3">
              Most postponed
            </h3>
            {report.mostPostponedChapters.map((row) => (
              <div key={row.chapter.id} className="flex items-center justify-between gap-3 px-3.5 py-2.5">
                <span className="min-w-0 flex-1 truncate text-[0.88rem]">{row.chapter.name}</span>
                <span
                  className={cn(
                    'tnum shrink-0 text-[0.85rem] font-semibold',
                    row.count >= 3 ? 'text-danger' : 'text-warn',
                  )}
                >
                  ×{row.count}
                </span>
              </div>
            ))}
          </Card>
        ) : null}

        {report.mostAvoidedSubjects.length ? (
          <Card padded={false} className="divide-y divide-line">
            <h3 className="px-3.5 pb-1 pt-3 text-[0.72rem] font-semibold uppercase tracking-[0.09em] text-ink-3">
              Most avoided subjects
            </h3>
            {report.mostAvoidedSubjects.map((row) => (
              <div key={row.subject.id} className="flex items-center gap-3 px-3.5 py-2.5">
                <span
                  className="h-2.5 w-2.5 shrink-0 rounded-full"
                  style={{ backgroundColor: row.subject.color }}
                />
                <span className="min-w-0 flex-1 truncate text-[0.88rem]">{row.subject.name}</span>
                <span className="shrink-0 text-[0.78rem] text-ink-3">
                  {formatMinutes(row.minutes)}
                  {row.postponements ? ` · ×${row.postponements} postponed` : ''}
                </span>
              </div>
            ))}
          </Card>
        ) : null}
      </section>

      {/* --------------------------- distribution ------------------------ */}
      <section>
        <SectionHeader title="Where the time went" />
        <Card>
          <DistributionBar slices={bySubject} formatValue={(v) => formatMinutes(v)} />
        </Card>
      </section>

      <p className="mt-4 flex items-start gap-2 text-[0.79rem] leading-snug text-ink-3">
        <Icon name="info" size={13} className="mt-0.5" />
        {plural(answers.length, 'answer')} across {plural(questions.length, 'question')} feed the
        mastery model alongside your sessions.
      </p>
    </Page>
  );
}
