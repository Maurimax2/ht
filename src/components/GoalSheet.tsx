import { useEffect, useState } from 'react';
import {
  Badge,
  Button,
  Card,
  Checkbox,
  Field,
  Input,
  ProgressBar,
  Scale,
  Select,
  Sheet,
  Textarea,
} from './ui/primitives';
import { Icon } from './ui/Icon';
import { cn } from '@/lib/cn';
import { formatMinutes, healthLabel, healthTone, plural } from '@/lib/format';
import { defaultUnit, type GoalProgress } from '@/domain/goals';
import { makeGoal } from '@/db/defaults';
import { createGoal, deleteGoal, toggleGoalDone, updateGoal } from '@/db/repo';
import type { Chapter, Goal, GoalCategory, GoalMetric, Subject } from '@/db/types';

/**
 * Goal display and editing, shared by the month, week and day screens.
 *
 * The distinction that matters here: an *automatic* goal reads its progress
 * from real stored data every time it renders, so it cannot be gamed. Only
 * goals the app genuinely cannot observe are manual.
 */

const METRICS: Array<{ value: GoalMetric; label: string; hint: string }> = [
  { value: 'focus_minutes', label: 'Focused time', hint: 'Real focused minutes, pauses excluded' },
  { value: 'chapters_completed', label: 'Topics completed', hint: 'Counted from topic status' },
  { value: 'questions_answered', label: 'Questions answered', hint: 'From your MCQ practice' },
  { value: 'question_accuracy', label: 'Question accuracy', hint: 'Percentage correct' },
  { value: 'study_days', label: 'Study days', hint: 'Days with at least one session' },
  { value: 'sessions', label: 'Sessions', hint: 'Completed study sessions' },
  { value: 'revisions', label: 'Revisions', hint: 'Completed spaced repetitions' },
  { value: 'flashcards_reviewed', label: 'Flashcards reviewed', hint: 'Cards graded' },
  { value: 'mastery_average', label: 'Average mastery', hint: 'Across the linked topics' },
  { value: 'manual', label: 'Manual', hint: 'Ticked by hand — for things the app cannot see' },
];

export function GoalCard({
  progress,
  chapters,
  onEdit,
}: {
  progress: GoalProgress;
  chapters: Chapter[];
  onEdit: () => void;
}) {
  const { goal } = progress;
  const linked = chapters.filter((c) => goal.chapterIds.includes(c.id));

  return (
    <Card className={cn(progress.done && 'opacity-70')}>
      <div className="flex items-start gap-3">
        {goal.metric === 'manual' ? (
          <div className="min-w-0 flex-1">
            <Checkbox
              checked={progress.done}
              onChange={() => void toggleGoalDone(goal)}
              label={<span className="font-medium">{goal.title}</span>}
            />
          </div>
        ) : (
          <div className="min-w-0 flex-1">
            <div className="flex items-start justify-between gap-2">
              <h3 className="text-[0.95rem] font-medium leading-snug">{goal.title}</h3>
              <Badge tone={healthTone(progress.health.state)}>
                {healthLabel(progress.health.state)}
              </Badge>
            </div>
            <div className="mt-2 flex items-baseline justify-between text-[0.83rem]">
              <span className="tnum font-medium">
                {progress.currentLabel}
                <span className="text-ink-3"> / {progress.targetLabel}</span>
              </span>
              <span className="tnum text-ink-3">{Math.round(progress.ratio * 100)}%</span>
            </div>
            <ProgressBar
              className="mt-1.5"
              value={progress.ratio}
              marker={progress.daysElapsed / progress.daysTotal}
              tone={healthTone(progress.health.state)}
            />
            {!progress.done && progress.daysRemaining > 0 ? (
              <p className="mt-2 text-[0.8rem] text-ink-2">
                {progress.remainingLabel} left ·{' '}
                {goal.metric === 'focus_minutes'
                  ? `${formatMinutes(progress.requiredPerDay)}/day`
                  : `${progress.requiredPerDay.toFixed(1)}/day`}{' '}
                for {plural(progress.daysRemaining, 'day')}
              </p>
            ) : null}
          </div>
        )}
        <button
          type="button"
          onClick={onEdit}
          aria-label={`Edit ${goal.title}`}
          className="shrink-0 rounded-md p-2 text-ink-3 hover:bg-surface-2 hover:text-ink"
        >
          <Icon name="edit" size={15} />
        </button>
      </div>

      {goal.detail ? (
        <p className="mt-2 text-[0.82rem] leading-snug text-ink-3">{goal.detail}</p>
      ) : null}

      {linked.length ? (
        <div className="mt-2.5 flex flex-wrap gap-1.5">
          {linked.slice(0, 6).map((c) => (
            <span
              key={c.id}
              className={cn(
                'rounded-full px-2 py-0.5 text-[0.72rem]',
                c.status === 'completed' || c.status === 'mastered'
                  ? 'bg-ok/12 text-ok line-through'
                  : 'bg-surface-3 text-ink-2',
              )}
            >
              {c.name}
            </span>
          ))}
          {linked.length > 6 ? (
            <span className="text-[0.72rem] text-ink-3">+{linked.length - 6} more</span>
          ) : null}
        </div>
      ) : null}
    </Card>
  );
}

export function GoalSheet({
  open,
  onClose,
  scope,
  periodKey,
  goal,
  subjects,
  chapters,
}: {
  open: boolean;
  onClose: () => void;
  scope: Goal['scope'];
  periodKey: string;
  /** Present when editing; absent when creating. */
  goal?: Goal;
  subjects: Subject[];
  chapters: Chapter[];
}) {
  const [title, setTitle] = useState('');
  const [detail, setDetail] = useState('');
  const [metric, setMetric] = useState<GoalMetric>('focus_minutes');
  const [target, setTarget] = useState(600);
  const [category, setCategory] = useState<GoalCategory>('academic');
  const [priority, setPriority] = useState(3);
  const [deadline, setDeadline] = useState('');
  const [chapterIds, setChapterIds] = useState<string[]>([]);
  const [subjectIds, setSubjectIds] = useState<string[]>([]);

  useEffect(() => {
    if (!open) return;
    setTitle(goal?.title ?? '');
    setDetail(goal?.detail ?? '');
    setMetric(goal?.metric ?? 'focus_minutes');
    setTarget(goal?.target ?? 600);
    setCategory(goal?.category ?? 'academic');
    setPriority(goal?.priority ?? 3);
    setDeadline(goal?.deadline ?? '');
    setChapterIds(goal?.chapterIds ?? []);
    setSubjectIds(goal?.subjectIds ?? []);
  }, [open, goal]);

  const save = async () => {
    const payload = {
      title: title.trim(),
      detail,
      metric,
      target,
      unit: defaultUnit(metric),
      category,
      priority,
      deadline: deadline || undefined,
      chapterIds,
      subjectIds,
    };
    if (goal) await updateGoal(goal.id, payload);
    else await createGoal(makeGoal({ ...payload, scope, periodKey }));
    onClose();
  };

  const isTime = metric === 'focus_minutes';

  return (
    <Sheet open={open} onClose={onClose} title={goal ? 'Edit goal' : 'New goal'}>
      <Field label="Goal">
        <Input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="e.g. Complete Renal Physiology"
          data-autofocus
        />
      </Field>

      <Field className="mt-3" label="How is it measured?">
        <Select value={metric} onChange={(e) => setMetric(e.target.value as GoalMetric)}>
          {METRICS.map((m) => (
            <option key={m.value} value={m.value}>
              {m.label} — {m.hint}
            </option>
          ))}
        </Select>
      </Field>

      {metric !== 'manual' ? (
        <Field
          className="mt-3"
          label={isTime ? `Target — ${formatMinutes(target)}` : 'Target'}
          hint="Progress is read from your real data — you cannot tick this one by hand."
        >
          {isTime ? (
            <input
              type="range"
              min={60}
              max={12000}
              step={30}
              value={target}
              onChange={(e) => setTarget(Number(e.target.value))}
              className="h-11 w-full accent-[rgb(var(--c-accent))]"
            />
          ) : (
            <Input
              type="number"
              min={1}
              value={target}
              onChange={(e) => setTarget(Number(e.target.value))}
            />
          )}
        </Field>
      ) : null}

      <Field className="mt-3" label="Category">
        <div className="grid grid-cols-3 gap-1.5">
          {(['academic', 'study', 'personal'] as GoalCategory[]).map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setCategory(c)}
              className={cn(
                'rounded-md border px-3 py-2.5 text-[0.83rem] font-medium capitalize',
                c === category
                  ? 'border-accent bg-accent text-accent-ink'
                  : 'border-line text-ink-2 hover:border-line-strong',
              )}
            >
              {c}
            </button>
          ))}
        </div>
      </Field>

      <Field className="mt-3" label="Priority">
        <Scale value={priority} onChange={setPriority} labels={['Nice to have', 'Non-negotiable']} />
      </Field>

      <Field className="mt-3" label="Deadline (optional)">
        <Input type="date" value={deadline} onChange={(e) => setDeadline(e.target.value)} />
      </Field>

      {/* Linking is what makes the cascade real — a monthly goal built from
          topics drives the weekly plan and the daily plan beneath it. */}
      <details className="mt-3 rounded-md border border-line p-3">
        <summary className="cursor-pointer text-[0.88rem] font-medium">
          Link topics ({chapterIds.length})
        </summary>
        <p className="mt-1.5 text-[0.8rem] text-ink-3">
          Linked topics feed the planner and let this goal track completion automatically.
        </p>
        <div className="mt-2 max-h-56 space-y-3 overflow-y-auto">
          {subjects.map((subject) => {
            const own = chapters.filter((c) => c.subjectId === subject.id && c.kind !== 'section');
            if (!own.length) return null;
            return (
              <div key={subject.id}>
                <div className="mb-1 flex items-center gap-1.5 text-[0.76rem] font-semibold uppercase tracking-[0.05em] text-ink-3">
                  <span className="h-2 w-2 rounded-full" style={{ backgroundColor: subject.color }} />
                  {subject.name}
                </div>
                {own.map((c) => (
                  <Checkbox
                    key={c.id}
                    checked={chapterIds.includes(c.id)}
                    onChange={(v) =>
                      setChapterIds((prev) =>
                        v ? [...prev, c.id] : prev.filter((id) => id !== c.id),
                      )
                    }
                    label={c.name}
                  />
                ))}
              </div>
            );
          })}
        </div>
      </details>

      <details className="mt-2 rounded-md border border-line p-3">
        <summary className="cursor-pointer text-[0.88rem] font-medium">
          Limit to subjects ({subjectIds.length})
        </summary>
        <div className="mt-2">
          {subjects.map((subject) => (
            <Checkbox
              key={subject.id}
              checked={subjectIds.includes(subject.id)}
              onChange={(v) =>
                setSubjectIds((prev) =>
                  v ? [...prev, subject.id] : prev.filter((id) => id !== subject.id),
                )
              }
              label={`${subject.name} · S${subject.semester}`}
            />
          ))}
        </div>
      </details>

      <Field className="mt-3" label="Notes (optional)">
        <Textarea rows={2} value={detail} onChange={(e) => setDetail(e.target.value)} />
      </Field>

      <div className="mt-5 flex gap-2">
        {goal ? (
          <Button
            variant="ghost"
            className="text-danger"
            icon="trash"
            onClick={async () => {
              await deleteGoal(goal.id);
              onClose();
            }}
            aria-label="Delete goal"
          />
        ) : null}
        <Button block onClick={onClose}>
          Cancel
        </Button>
        <Button block variant="primary" disabled={!title.trim()} onClick={() => void save()}>
          {goal ? 'Save' : 'Create goal'}
        </Button>
      </div>
    </Sheet>
  );
}
