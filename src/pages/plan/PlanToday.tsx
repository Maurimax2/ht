import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Badge,
  Button,
  Card,
  Checkbox,
  ChipGroup,
  ConfirmDialog,
  EmptyState,
  Field,
  Input,
  ProgressBar,
  SectionHeader,
  Sheet,
  useToast,
} from '@/components/ui/primitives';
import { Icon } from '@/components/ui/Icon';
import { Page, PageHeader } from '@/components/ui/layout';
import { cn } from '@/lib/cn';
import { formatLongDate, todayKey } from '@/lib/date';
import { formatMinutes, healthTone, plural, sessionTypeLabel } from '@/lib/format';
import { useStudyEngine } from '@/hooks/useStudyEngine';
import { usePlan, useSettings, useSubjects } from '@/hooks/useData';
import {
  addPlanTask,
  postponeTask,
  regeneratePlan,
  removePlanTask,
  setAvailableMinutes,
  setTaskStatus,
} from '@/db/actions';
import { makeGoal } from '@/db/defaults';
import { createGoal, deleteGoal, toggleGoalDone } from '@/db/repo';
import type { PlanTask } from '@/db/types';

/**
 * Today's plan.
 *
 * One primary mission and a small number of secondary tasks — never a wall of
 * checkboxes. The "I only have X hours today" control is first-class: it
 * re-sizes the day rather than leaving the student to feel behind against a
 * target that was never achievable today.
 */
export default function PlanToday() {
  const navigate = useNavigate();
  const toast = useToast();
  const settings = useSettings();
  const subjects = useSubjects();
  const engine = useStudyEngine();
  const today = todayKey();
  const plan = usePlan(today);

  const [showTime, setShowTime] = useState(false);
  const [showAddTask, setShowAddTask] = useState(false);
  const [showAddGoal, setShowAddGoal] = useState(false);
  const [confirmRegen, setConfirmRegen] = useState(false);

  const tasks = plan?.tasks ?? [];
  const primary = tasks.find((t) => t.isPrimary && t.status === 'pending');
  const secondary = tasks.filter((t) => t.id !== primary?.id);
  const done = tasks.filter((t) => t.status === 'done').length;
  const plannedMinutes = tasks.reduce((s, t) => s + t.minutes, 0);

  const generate = async (available?: number) => {
    await regeneratePlan(engine.plannerInput, available ?? plan?.availableMinutes);
    toast.push('Plan rebuilt around what matters most now.', 'neutral');
  };

  const postpone = async (task: PlanTask) => {
    const count = await postponeTask(today, task.id);
    if (count >= 3) {
      toast.push(`That's ${count} postponements for this topic.`, 'warn');
    } else {
      toast.push('Postponed — it will come back higher in priority.', 'neutral');
    }
  };

  return (
    <Page>
      <PageHeader
        eyebrow={formatLongDate(today)}
        title="Today"
        subtitle={
          plan
            ? `${formatMinutes(plannedMinutes)} planned across ${plural(tasks.length, 'task')}`
            : 'No plan built yet.'
        }
        actions={
          <>
            <Button size="sm" icon="clock" onClick={() => setShowTime(true)}>
              {plan ? formatMinutes(plan.availableMinutes) : 'Time'}
            </Button>
          </>
        }
      />

      <PlanTabs current="today" />

      {/* --------------------------- progress --------------------------- */}
      <Card className="mb-5">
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
              {done}
              <span className="text-ink-3">/{tasks.length || '—'}</span>
            </div>
            <div className="mt-1 text-[0.8rem] text-ink-3">tasks done</div>
          </div>
        </div>
        <ProgressBar
          className="mt-3"
          value={engine.focusedToday / Math.max(1, settings.dailyTargetMinutes)}
          tone={engine.focusedToday >= settings.dailyMinimumMinutes ? 'accent' : 'warn'}
        />
      </Card>

      {/* --------------------------- main mission ------------------------ */}
      {tasks.length === 0 ? (
        <Card padded={false} className="mb-5">
          <EmptyState
            icon="target"
            title="No plan for today yet"
            body="The planner will pick your priorities from deadlines, weakness, revision debt and your goals."
            action={
              <Button variant="primary" icon="sparkle" onClick={() => void generate()}>
                Build today's plan
              </Button>
            }
          />
        </Card>
      ) : (
        <>
          {primary ? (
            <section className="mb-5">
              <SectionHeader title="Main mission" />
              <TaskCard
                task={primary}
                subjects={subjects}
                primary
                onStart={() => startTask(navigate, primary)}
                onDone={() => void setTaskStatus(today, primary.id, 'done')}
                onPostpone={() => void postpone(primary)}
                onRemove={() => void removePlanTask(today, primary.id)}
              />
            </section>
          ) : null}

          {secondary.length ? (
            <section className="mb-5">
              <SectionHeader
                title="Secondary tasks"
                action={
                  <Button size="sm" variant="ghost" icon="plus" onClick={() => setShowAddTask(true)}>
                    Add
                  </Button>
                }
              />
              <div className="space-y-2">
                {secondary.map((task) => (
                  <TaskCard
                    key={task.id}
                    task={task}
                    subjects={subjects}
                    onStart={() => startTask(navigate, task)}
                    onDone={() => void setTaskStatus(today, task.id, 'done')}
                    onPostpone={() => void postpone(task)}
                    onRemove={() => void removePlanTask(today, task.id)}
                  />
                ))}
              </div>
            </section>
          ) : null}

          <Button
            block
            variant="ghost"
            icon="refresh"
            className="mb-6"
            onClick={() => setConfirmRegen(true)}
          >
            Rebuild the plan
          </Button>
        </>
      )}

      {/* --------------------------- daily goals ------------------------- */}
      <section>
        <SectionHeader
          title="Daily goals"
          hint={
            engine.dailyGoals.length
              ? undefined
              : 'Optional. Use these for things the planner cannot see.'
          }
          action={
            <Button size="sm" variant="ghost" icon="plus" onClick={() => setShowAddGoal(true)}>
              Add
            </Button>
          }
        />
        {engine.dailyGoals.length ? (
          <Card padded={false} className="divide-y divide-line">
            {engine.dailyGoals.map((progress) => (
              <div key={progress.goal.id} className="flex items-center gap-2 px-3 py-1">
                <div className="min-w-0 flex-1">
                  <Checkbox
                    checked={progress.done}
                    onChange={() => void toggleGoalDone(progress.goal)}
                    label={
                      <span>
                        {progress.goal.title}
                        {progress.goal.metric !== 'manual' ? (
                          <span className="tnum ml-2 text-[0.78rem] text-ink-3">
                            {progress.currentLabel} / {progress.targetLabel}
                          </span>
                        ) : null}
                      </span>
                    }
                  />
                </div>
                <button
                  type="button"
                  aria-label={`Delete ${progress.goal.title}`}
                  onClick={() => void deleteGoal(progress.goal.id)}
                  className="shrink-0 rounded-md p-2 text-ink-3 hover:bg-surface-2 hover:text-danger"
                >
                  <Icon name="trash" size={15} />
                </button>
              </div>
            ))}
          </Card>
        ) : (
          <Card padded={false}>
            <EmptyState
              icon="check"
              title="No daily goals"
              body="Most days you don't need any — the plan above is enough."
              action={
                <Button size="sm" onClick={() => setShowAddGoal(true)}>
                  Add a daily goal
                </Button>
              }
            />
          </Card>
        )}
      </section>

      {/* --------------------------- sheets ------------------------------ */}
      <AvailableTimeSheet
        open={showTime}
        onClose={() => setShowTime(false)}
        current={plan?.availableMinutes ?? settings.dailyTargetMinutes}
        onApply={async (minutes) => {
          if (plan) await setAvailableMinutes(today, minutes);
          await generate(minutes);
          setShowTime(false);
        }}
      />

      <AddTaskSheet
        open={showAddTask}
        onClose={() => setShowAddTask(false)}
        onAdd={async (title, minutes) => {
          await addPlanTask(today, {
            title,
            minutes,
            sessionType: 'deep_study',
            reasons: ['Added by you'],
            score: 0,
            isPrimary: false,
          });
          setShowAddTask(false);
        }}
      />

      <AddDailyGoalSheet
        open={showAddGoal}
        onClose={() => setShowAddGoal(false)}
        onAdd={async (title) => {
          await createGoal(
            makeGoal({ scope: 'day', periodKey: today, title, category: 'study', metric: 'manual' }),
          );
          setShowAddGoal(false);
        }}
      />

      <ConfirmDialog
        open={confirmRegen}
        title="Rebuild today's plan?"
        body="Tasks you have already completed or postponed are kept. Only the pending ones are replaced."
        confirmLabel="Rebuild"
        destructive={false}
        onCancel={() => setConfirmRegen(false)}
        onConfirm={() => {
          void generate();
          setConfirmRegen(false);
        }}
      />
    </Page>
  );
}

function startTask(navigate: ReturnType<typeof useNavigate>, task: PlanTask) {
  const params = new URLSearchParams();
  if (task.chapterId) params.set('chapter', task.chapterId);
  params.set('minutes', String(task.minutes));
  params.set('type', task.sessionType);
  params.set('task', task.id);
  navigate(`/study/start?${params.toString()}`);
}

/* ========================================================================== *
 * Task card
 * ========================================================================== */

function TaskCard({
  task,
  subjects,
  primary,
  onStart,
  onDone,
  onPostpone,
  onRemove,
}: {
  task: PlanTask;
  subjects: ReturnType<typeof useSubjects>;
  primary?: boolean;
  onStart: () => void;
  onDone: () => void;
  onPostpone: () => void;
  onRemove: () => void;
}) {
  const subject = subjects.find((s) => s.id === task.subjectId);
  const finished = task.status === 'done';
  const postponed = task.status === 'postponed';

  return (
    <Card
      className={cn(
        primary && 'border-accent/25 bg-accent-soft/30',
        finished && 'opacity-60',
        postponed && 'opacity-70',
      )}
    >
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          {subject ? (
            <div className="mb-1 flex items-center gap-1.5 text-[0.76rem] font-medium uppercase tracking-[0.05em] text-ink-3">
              <span className="h-2 w-2 rounded-full" style={{ backgroundColor: subject.color }} />
              {subject.name}
            </div>
          ) : null}
          <h3
            className={cn(
              'font-semibold leading-snug',
              primary ? 'text-[1.2rem]' : 'text-[1rem]',
              finished && 'line-through',
            )}
          >
            {task.title}
          </h3>
          <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[0.82rem] text-ink-2">
            <span className="tnum font-medium">{formatMinutes(task.minutes)}</span>
            <span>{sessionTypeLabel(task.sessionType)}</span>
            {postponed ? <Badge tone="warn">Postponed</Badge> : null}
            {finished ? <Badge tone="ok">Done</Badge> : null}
          </div>
          {primary && task.reasons.length ? (
            <ul className="mt-2.5 space-y-1">
              {task.reasons.map((reason) => (
                <li key={reason} className="flex items-start gap-2 text-[0.82rem] text-ink-2">
                  <span className="mt-[0.45rem] h-1 w-1 shrink-0 rounded-full bg-accent" />
                  {reason}
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      </div>

      {!finished ? (
        <div className="mt-3 flex gap-2">
          <Button
            size={primary ? 'md' : 'sm'}
            variant="primary"
            className="flex-1"
            icon="play"
            onClick={onStart}
          >
            Start
          </Button>
          <Button size={primary ? 'md' : 'sm'} icon="check" onClick={onDone} aria-label="Mark done">
            Done
          </Button>
          {!postponed ? (
            <Button size={primary ? 'md' : 'sm'} variant="ghost" onClick={onPostpone}>
              Later
            </Button>
          ) : null}
          <Button
            size={primary ? 'md' : 'sm'}
            variant="ghost"
            aria-label="Remove task"
            onClick={onRemove}
          >
            <Icon name="x" size={16} />
          </Button>
        </div>
      ) : null}
    </Card>
  );
}

/* ========================================================================== *
 * Sheets
 * ========================================================================== */

function AvailableTimeSheet({
  open,
  onClose,
  current,
  onApply,
}: {
  open: boolean;
  onClose: () => void;
  current: number;
  onApply: (minutes: number) => Promise<void>;
}) {
  const [minutes, setMinutes] = useState(current);
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="How much time do you actually have today?"
      description="The plan is re-sized around this. A short day is still a real day."
      size="sm"
    >
      <ChipGroup
        value={minutes}
        onChange={setMinutes}
        options={[30, 60, 90, 120, 180, 240, 300].map((m) => ({
          value: m,
          label: formatMinutes(m),
        }))}
      />
      <div className="mt-4 flex items-center gap-3">
        <input
          type="range"
          min={15}
          max={600}
          step={15}
          value={minutes}
          onChange={(e) => setMinutes(Number(e.target.value))}
          className="h-11 flex-1 accent-[rgb(var(--c-accent))]"
          aria-label="Available minutes today"
        />
        <span className="tnum w-20 text-right text-[1.05rem] font-semibold">
          {formatMinutes(minutes)}
        </span>
      </div>
      <Button className="mt-5" block variant="primary" onClick={() => void onApply(minutes)}>
        Re-plan today
      </Button>
    </Sheet>
  );
}

function AddTaskSheet({
  open,
  onClose,
  onAdd,
}: {
  open: boolean;
  onClose: () => void;
  onAdd: (title: string, minutes: number) => Promise<void>;
}) {
  const [title, setTitle] = useState('');
  const [minutes, setMinutes] = useState(30);
  return (
    <Sheet open={open} onClose={onClose} title="Add a task" size="sm">
      <Field label="What is it?">
        <Input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="e.g. 20 MCQs on renal"
          data-autofocus
        />
      </Field>
      <Field className="mt-3" label="How long?">
        <ChipGroup
          value={minutes}
          onChange={setMinutes}
          options={[10, 15, 20, 30, 45, 60].map((m) => ({ value: m, label: `${m}m` }))}
        />
      </Field>
      <Button
        className="mt-5"
        block
        variant="primary"
        disabled={!title.trim()}
        onClick={() => {
          void onAdd(title.trim(), minutes);
          setTitle('');
        }}
      >
        Add to today
      </Button>
    </Sheet>
  );
}

function AddDailyGoalSheet({
  open,
  onClose,
  onAdd,
}: {
  open: boolean;
  onClose: () => void;
  onAdd: (title: string) => Promise<void>;
}) {
  const [title, setTitle] = useState('');
  return (
    <Sheet open={open} onClose={onClose} title="Add a daily goal" size="sm">
      <Field label="Goal" hint="Ticked by hand — for things the app cannot observe.">
        <Input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="e.g. No phone before the first session"
          data-autofocus
        />
      </Field>
      <Button
        className="mt-5"
        block
        variant="primary"
        disabled={!title.trim()}
        onClick={() => {
          void onAdd(title.trim());
          setTitle('');
        }}
      >
        Add
      </Button>
    </Sheet>
  );
}

/* ========================================================================== *
 * Shared plan navigation
 * ========================================================================== */

export function PlanTabs({ current }: { current: string }) {
  const navigate = useNavigate();
  const engine = useStudyEngine();
  return (
    <div className="mb-5">
      <ChipGroup
        value={current}
        onChange={(v) => navigate(v === 'today' ? '/plan' : `/plan/${v}`)}
        options={[
          { value: 'today', label: 'Today' },
          { value: 'week', label: 'Week' },
          { value: 'month', label: 'Month' },
          { value: 'roadmap', label: 'Roadmap' },
          { value: 'timeline', label: 'Timeline' },
          { value: 'calendar', label: 'Calendar' },
        ]}
      />
      {engine.roadmap && engine.roadmap.health.state !== 'on_track' && current !== 'roadmap' ? (
        <div className="mt-2">
          <Badge tone={healthTone(engine.roadmap.health.state)}>
            Roadmap {engine.roadmap.health.state.replace('_', ' ')}
          </Badge>
        </div>
      ) : null}
    </div>
  );
}
