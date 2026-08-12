import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ProgressBar,
  Ring,
  SectionHeader,
  Sheet,
  Stat,
  useToast,
} from '@/components/ui/primitives';
import { Icon } from '@/components/ui/Icon';
import { Page, PageHeader } from '@/components/ui/layout';
import { PlanTabs } from './PlanToday';
import { DistributionBar } from '@/components/ui/charts';
import { SubjectArt } from '@/components/SubjectArt';
import { formatDateKey, relativeDay, todayKey } from '@/lib/date';
import { formatMinutes, healthLabel, healthTone, plural } from '@/lib/format';
import { useActivePeriod, useChapters, useSessions, useSettings } from '@/hooks/useData';
import { useStudyEngine } from '@/hooks/useStudyEngine';
import { assessChapterPace, recoveryOptions, type PaceAssessment } from '@/domain/planner';
import { moveChapterTimeline } from '@/db/actions';

/**
 * The roadmap.
 *
 * The long view of the current academic period: how much is done, how much
 * time is left, and — the honest number — what finishing the current scope
 * would actually require per day from here.
 *
 * When a topic falls behind, three explicit recovery routes are offered. The
 * deadline is never moved automatically; that decision stays with the student.
 */
export default function PlanRoadmap() {
  const navigate = useNavigate();
  const toast = useToast();
  const settings = useSettings();
  const period = useActivePeriod();
  const chapters = useChapters();
  const sessions = useSessions();
  const engine = useStudyEngine();
  const [recovering, setRecovering] = useState<PaceAssessment | null>(null);

  const roadmap = engine.roadmap;
  const behind = assessChapterPace(chapters, sessions).filter((a) => a.behind).slice(0, 5);

  if (!roadmap || !period) {
    return (
      <Page>
        <PageHeader title="Roadmap" />
        <PlanTabs current="roadmap" />
        <Card padded={false}>
          <EmptyState
            icon="flag"
            title="No academic period set"
            body="Set your summer and semester dates to build a roadmap."
            action={<Button variant="primary" onClick={() => navigate('/settings')}>Open settings</Button>}
          />
        </Card>
      </Page>
    );
  }

  const tone = healthTone(roadmap.health.state);

  return (
    <Page>
      <PageHeader
        eyebrow={period.name}
        title="Roadmap"
        subtitle={`${formatDateKey(period.startDate, settings.dateFormat, true)} → ${formatDateKey(period.endDate, settings.dateFormat, true)}`}
      />
      <PlanTabs current="roadmap" />

      <Card className="mb-4">
        <div className="flex items-center gap-5">
          <Ring value={roadmap.completion / 100} size={96} stroke={9} tone={tone}>
            <span className="tnum text-[1.5rem] font-semibold leading-none">
              {roadmap.completion}%
            </span>
          </Ring>
          <div className="min-w-0 flex-1">
            <Badge tone={tone}>{healthLabel(roadmap.health.state)}</Badge>
            <p className="mt-2 text-[0.88rem] leading-snug text-ink-2">{roadmap.health.message}</p>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-4 border-t border-line pt-4 sm:grid-cols-4">
          <Stat label="Days left" value={String(roadmap.clock.remainingDays)} sub={`${roadmap.clock.remainingWeeks} weeks`} />
          <Stat label="Topics" value={`${roadmap.chaptersCompleted}/${roadmap.chaptersTotal}`} />
          <Stat label="Focused" value={formatMinutes(roadmap.focusedMinutes)} />
          <Stat
            label="Required/day"
            value={formatMinutes(roadmap.requiredMinutesPerDay)}
            tone={roadmap.achievable ? 'neutral' : 'danger'}
          />
        </div>

        {!roadmap.achievable ? (
          <div className="mt-3 flex items-start gap-2.5 rounded-md border border-danger/30 bg-danger/8 px-3 py-2.5">
            <Icon name="alert" size={15} className="mt-0.5 text-danger" />
            <p className="text-[0.84rem] leading-snug text-ink-2">
              This scope needs {formatMinutes(roadmap.requiredMinutesPerDay)} every remaining day.
              That is not sustainable — cut scope or push some target dates rather than planning to fail.
            </p>
          </div>
        ) : null}
      </Card>

      {/* --------------------------- where time went --------------------- */}
      <section className="mb-6">
        <SectionHeader title="Time by subject" />
        <Card>
          <DistributionBar
            slices={roadmap.subjects
              .filter((row) => row.focusedMinutes > 0)
              .map((row) => ({
                id: row.subject.id,
                label: row.subject.name,
                value: row.focusedMinutes,
                color: row.subject.color,
              }))}
            formatValue={(v) => formatMinutes(v)}
            emptyLabel="No focused study recorded in this period yet."
          />
        </Card>
      </section>

      {/* --------------------------- behind pace ------------------------- */}
      {behind.length ? (
        <section className="mb-6">
          <SectionHeader title="Behind pace" hint="Decide now rather than discovering it later." />
          <div className="space-y-2">
            {behind.map((assessment) => (
              <Card key={assessment.chapter.id}>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="truncate text-[0.95rem] font-medium">{assessment.chapter.name}</h3>
                    <p className="mt-1 text-[0.8rem] text-ink-3">
                      {Math.round(assessment.completionRatio * 100)}% done ·{' '}
                      {formatMinutes(assessment.remainingMinutes)} left ·{' '}
                      {plural(Math.max(0, assessment.daysLeft), 'day')} to target
                    </p>
                  </div>
                  <Badge tone="warn">Behind</Badge>
                </div>
                <ProgressBar className="mt-2.5" value={assessment.completionRatio} tone="warn" />
                <Button
                  className="mt-3"
                  size="sm"
                  variant="primary"
                  onClick={() => setRecovering(assessment)}
                >
                  Recovery options
                </Button>
              </Card>
            ))}
          </div>
        </section>
      ) : null}

      {/* --------------------------- subjects ---------------------------- */}
      <section className="mb-6">
        <SectionHeader title="Subjects" />
        <div className="space-y-2">
          {roadmap.subjects
            .filter((row) => row.total > 0)
            .map((row) => (
              <Card
                key={row.subject.id}
                padded={false}
                interactive
                className="cursor-pointer overflow-hidden"
                onClick={() => navigate(`/library/subjects/${row.subject.id}`)}
              >
                <div className="flex items-center gap-3 p-3.5">
                  <div
                    className="relative h-12 w-12 shrink-0 overflow-hidden rounded-md"
                    style={{ backgroundColor: `color-mix(in srgb, ${row.subject.color} 14%, transparent)` }}
                  >
                    <SubjectArt artKey={row.subject.artKey} color={row.subject.color} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="truncate text-[0.95rem] font-medium">{row.subject.name}</span>
                      <span className="tnum shrink-0 text-[0.9rem] font-semibold">{row.progress}%</span>
                    </div>
                    <ProgressBar className="mt-1.5" value={row.progress / 100} height="h-1.5" />
                    <p className="mt-1.5 text-[0.77rem] text-ink-3">
                      {row.completed}/{row.total} topics · {formatMinutes(row.focusedMinutes)}
                      {row.overdue ? ` · ${row.overdue} overdue` : ''}
                    </p>
                  </div>
                </div>
              </Card>
            ))}
        </div>
      </section>

      {/* --------------------------- upcoming ---------------------------- */}
      {roadmap.upcoming.length ? (
        <section>
          <SectionHeader title="Upcoming deadlines" />
          <Card padded={false} className="divide-y divide-line">
            {roadmap.upcoming.map((chapter) => (
              <button
                key={chapter.id}
                type="button"
                onClick={() => navigate(`/library/chapters/${chapter.id}`)}
                className="flex w-full items-center justify-between gap-3 px-3.5 py-3 text-left hover:bg-surface-2"
              >
                <span className="min-w-0">
                  <span className="block truncate text-[0.92rem] font-medium">{chapter.name}</span>
                  <span className="text-[0.78rem] text-ink-3">{chapter.mastery}% mastery</span>
                </span>
                <span
                  className={
                    (chapter.targetDate ?? '') < todayKey()
                      ? 'shrink-0 text-[0.8rem] font-medium text-danger'
                      : 'shrink-0 text-[0.8rem] text-ink-3'
                  }
                >
                  {relativeDay(chapter.targetDate!)}
                </span>
              </button>
            ))}
          </Card>
        </section>
      ) : null}

      {/* --------------------------- recovery sheet ---------------------- */}
      <Sheet
        open={!!recovering}
        onClose={() => setRecovering(null)}
        title={recovering ? `Recover ${recovering.chapter.name}` : ''}
        description={
          recovering
            ? `${formatMinutes(recovering.remainingMinutes)} of work left with ${plural(Math.max(0, recovering.daysLeft), 'day')} to the target date.`
            : undefined
        }
        size="sm"
      >
        {recovering
          ? recoveryOptions(recovering).map((option) => (
              <button
                key={option.key}
                type="button"
                onClick={async () => {
                  if (option.newTargetDate) {
                    await moveChapterTimeline(
                      recovering.chapter.id,
                      recovering.chapter.startDate ?? todayKey(),
                      option.newTargetDate,
                    );
                    toast.push(`Target moved to ${formatDateKey(option.newTargetDate)}.`, 'neutral');
                  } else {
                    toast.push(
                      `Plan for about ${option.extraMinutesPerDay} min/day on this topic.`,
                      'neutral',
                    );
                  }
                  setRecovering(null);
                }}
                className="mb-2 w-full rounded-md border border-line p-3.5 text-left transition-colors hover:border-line-strong hover:bg-surface-2"
              >
                <span className="block text-[0.95rem] font-medium">{option.title}</span>
                <span className="mt-0.5 block text-[0.83rem] text-ink-2">{option.detail}</span>
              </button>
            ))
          : null}
        <p className="mt-2 text-[0.8rem] text-ink-3">
          Nothing is changed unless you pick an option. Deadlines you set deliberately are never moved
          for you.
        </p>
      </Sheet>
    </Page>
  );
}
