import { useNavigate } from 'react-router-dom';
import { Button, Card, EmptyState } from './ui/primitives';
import { Icon } from './ui/Icon';
import { cn } from '@/lib/cn';
import { formatMinutes, sessionTypeLabel } from '@/lib/format';
import type { Candidate } from '@/domain/planner';
import type { PlanTask, Subject } from '@/db/types';

/**
 * "What should I study now?"
 *
 * The most prominent thing on the dashboard, and deliberately singular: one
 * action, sized, justified, with a single primary control. The reasons shown
 * are the same terms that produced the priority score — the recommendation is
 * always explainable, never a black box.
 */
export function NextActionCard({
  task,
  candidate,
  subject,
  className,
}: {
  task?: PlanTask;
  candidate?: Candidate;
  subject?: Subject;
  className?: string;
}) {
  const navigate = useNavigate();

  const title = task?.title ?? candidate?.title;
  const minutes = task?.minutes ?? candidate?.minutes ?? 45;
  const reasons = task?.reasons ?? candidate?.reasons ?? [];
  const type = task?.sessionType ?? candidate?.sessionType ?? 'deep_study';
  const chapterId = task?.chapterId ?? candidate?.chapterId;
  const subtitle = candidate?.subtitle ?? subject?.name;

  if (!title) {
    return (
      <Card className={cn('overflow-hidden', className)} padded={false}>
        <EmptyState
          icon="target"
          title="Nothing is queued"
          body="Give your topics start and target dates, and the planner will always have a next action for you."
          action={
            <Button variant="primary" onClick={() => navigate('/plan/timeline')}>
              Set up your timeline
            </Button>
          }
        />
      </Card>
    );
  }

  const params = new URLSearchParams();
  if (chapterId) params.set('chapter', chapterId);
  params.set('minutes', String(minutes));
  params.set('type', type);
  if (task) params.set('task', task.id);

  return (
    <Card
      className={cn(
        'relative overflow-hidden border-accent/25 bg-gradient-to-b from-accent-soft/70 to-surface',
        className,
      )}
    >
      <div className="mb-3 flex items-center gap-2">
        <span className="text-[0.68rem] font-semibold uppercase tracking-[0.11em] text-accent">
          Your next action
        </span>
      </div>

      {subtitle ? (
        <div className="mb-1 text-[0.8rem] font-medium uppercase tracking-[0.05em] text-ink-3">
          {subtitle}
        </div>
      ) : null}
      <h2 className="text-[1.45rem] font-semibold leading-tight tracking-[-0.02em]">{title}</h2>

      <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[0.85rem] text-ink-2">
        <span className="tnum inline-flex items-center gap-1.5 font-medium text-ink">
          <Icon name="clock" size={15} />
          {formatMinutes(minutes)}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <Icon name="study" size={15} />
          {sessionTypeLabel(type)}
        </span>
      </div>

      {reasons.length ? (
        <ul className="mt-3.5 space-y-1">
          {reasons.map((reason) => (
            <li key={reason} className="flex items-start gap-2 text-[0.84rem] text-ink-2">
              <span className="mt-[0.45rem] h-1 w-1 shrink-0 rounded-full bg-accent" />
              {reason}
            </li>
          ))}
        </ul>
      ) : null}

      <div className="mt-4 flex gap-2">
        <Button
          variant="primary"
          size="lg"
          className="flex-1"
          icon="play"
          onClick={() => navigate(`/study/start?${params.toString()}`)}
        >
          Start
        </Button>
        {chapterId ? (
          <Button
            size="lg"
            aria-label="Open topic"
            onClick={() => navigate(`/library/chapters/${chapterId}`)}
          >
            <Icon name="chevronRight" size={18} />
          </Button>
        ) : null}
      </div>
    </Card>
  );
}
