import { useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import {
  Button,
  Card,
  ChipGroup,
  EmptyState,
  Field,
  Input,
  Sheet,
  useToast,
} from '@/components/ui/primitives';
import { Icon } from '@/components/ui/Icon';
import { Page, PageHeader } from '@/components/ui/layout';
import { PlanTabs } from './PlanToday';
import { cn } from '@/lib/cn';
import {
  addDaysKey,
  daysBetween,
  formatDateKey,
  fromDateKey,
  monthsBetweenKeys,
  todayKey,
} from '@/lib/date';
import { clamp } from '@/lib/format';
import { useActivePeriod, useChapters, useSettings, useSubjects } from '@/hooks/useData';
import { checkTimelineMove, moveChapterTimeline, type TimelineConflict } from '@/db/actions';
import { updateChapter } from '@/db/repo';
import { isChapterDone, isStudiable } from '@/domain/mastery';
import { autoScheduleChapters } from '@/domain/roadmap';
import type { Chapter } from '@/db/types';

/**
 * The chapter timeline.
 *
 * A horizontal calendar across the whole academic period with one draggable
 * bar per topic. Dragging the middle moves the window; dragging either edge
 * resizes it. Everything snaps to whole days.
 *
 * Two rules make this safe to use:
 *
 *  1. **Nothing is destroyed silently.** A move that would break a goal
 *     deadline, land in the past, or fall outside the period is checked
 *     *before* it is written, and the student is shown exactly what conflicts.
 *  2. **Precise editing is always available.** Dragging is convenient but
 *     imprecise on a phone, so every bar also opens a sheet with real date
 *     inputs. The drag is a shortcut, never the only way in.
 */

/** Pixels per day at each zoom level. */
const ZOOM = { compact: 6, normal: 12, wide: 24 } as const;
type Zoom = keyof typeof ZOOM;

export default function PlanTimeline() {
  const toast = useToast();
  const settings = useSettings();
  const period = useActivePeriod();
  const subjects = useSubjects();
  const chapters = useChapters();

  const [zoom, setZoom] = useState<Zoom>('normal');
  const [editing, setEditing] = useState<Chapter | null>(null);
  const [pendingConflicts, setPendingConflicts] = useState<{
    conflicts: TimelineConflict[];
    apply: () => Promise<void>;
  } | null>(null);

  const scrollRef = useRef<HTMLDivElement>(null);
  const today = todayKey();

  const rangeStart = period?.startDate ?? today;
  const rangeEnd = period?.endDate ?? addDaysKey(today, 90);
  const totalDays = Math.max(1, daysBetween(rangeStart, rangeEnd) + 1);
  const dayWidth = ZOOM[zoom];
  const width = totalDays * dayWidth;

  const scheduled = useMemo(
    () =>
      chapters
        .filter((c) => isStudiable(c) && c.startDate && c.targetDate)
        .sort((a, b) => (a.startDate ?? '').localeCompare(b.startDate ?? '')),
    [chapters],
  );
  const unscheduled = useMemo(
    () => chapters.filter((c) => isStudiable(c) && (!c.startDate || !c.targetDate)),
    [chapters],
  );

  const months = useMemo(() => monthsBetweenKeys(rangeStart, rangeEnd), [rangeStart, rangeEnd]);

  const commit = async (chapter: Chapter, start: string, target: string) => {
    const conflicts = await checkTimelineMove(chapter.id, start, target, period);
    const apply = async () => {
      await moveChapterTimeline(chapter.id, start, target);
      toast.push(`${chapter.name}: ${formatDateKey(start)} → ${formatDateKey(target)}`, 'neutral');
    };
    if (conflicts.length) setPendingConflicts({ conflicts, apply });
    else await apply();
  };

  const autoSpread = async () => {
    if (!period) return;
    const targets = chapters.filter((c) => isStudiable(c) && !isChapterDone(c));
    const plan = autoScheduleChapters(targets, period, today > period.startDate ? today : period.startDate);
    for (const item of plan) {
      await updateChapter(item.id, {
        startDate: item.startDate,
        targetDate: item.targetDate,
        status: 'planned',
      });
    }
    toast.push(`Spread ${plan.length} topics across the period.`, 'neutral');
  };

  if (!scheduled.length && !unscheduled.length) {
    return (
      <Page wide>
        <PageHeader title="Timeline" />
        <PlanTabs current="timeline" />
        <Card padded={false}>
          <EmptyState
            icon="calendar"
            title="No topics to schedule"
            body="Your curriculum loads with Year 2 topics. If this is empty, restore the curriculum from Settings → Data."
          />
        </Card>
      </Page>
    );
  }

  return (
    <Page wide>
      <PageHeader
        title="Timeline"
        subtitle={
          period
            ? `${formatDateKey(rangeStart, settings.dateFormat, true)} → ${formatDateKey(rangeEnd, settings.dateFormat, true)}`
            : undefined
        }
        actions={
          <Button size="sm" icon="refresh" onClick={() => void autoSpread()}>
            Auto-spread
          </Button>
        }
      />
      <PlanTabs current="timeline" />

      <div className="mb-3 flex items-center justify-between gap-3">
        <ChipGroup
          value={zoom}
          onChange={setZoom}
          options={[
            { value: 'compact', label: 'Compact' },
            { value: 'normal', label: 'Normal' },
            { value: 'wide', label: 'Wide' },
          ]}
        />
        <span className="hidden shrink-0 text-[0.78rem] text-ink-3 sm:block">
          Drag to move · drag an edge to resize
        </span>
      </div>

      {/* ------------------------------ the chart ------------------------ */}
      <Card padded={false} className="mb-5 overflow-hidden">
        <div ref={scrollRef} className="overflow-x-auto">
          <div style={{ width, minWidth: '100%' }}>
            {/* Month header */}
            <div className="sticky top-0 z-10 flex border-b border-line bg-surface">
              {months.map((month) => {
                const mStart = `${month}-01`;
                const mEndDate = new Date(
                  Number(month.slice(0, 4)),
                  Number(month.slice(5, 7)),
                  0,
                );
                const mEnd = `${month}-${String(mEndDate.getDate()).padStart(2, '0')}`;
                const from = mStart < rangeStart ? rangeStart : mStart;
                const to = mEnd > rangeEnd ? rangeEnd : mEnd;
                const days = Math.max(0, daysBetween(from, to) + 1);
                if (days <= 0) return null;
                return (
                  <div
                    key={month}
                    className="shrink-0 border-r border-line px-2 py-2 last:border-r-0"
                    style={{ width: days * dayWidth }}
                  >
                    <span className="text-[0.74rem] font-semibold uppercase tracking-[0.06em] text-ink-2">
                      {fromDateKey(mStart).toLocaleDateString('en-GB', { month: 'short' })}
                    </span>
                    <span className="ml-1.5 text-[0.7rem] text-ink-3">{days}d</span>
                  </div>
                );
              })}
            </div>

            {/* Rows */}
            <div className="relative">
              {/* Today marker */}
              {today >= rangeStart && today <= rangeEnd ? (
                <div
                  className="pointer-events-none absolute inset-y-0 z-10 w-px bg-accent"
                  style={{ left: daysBetween(rangeStart, today) * dayWidth }}
                  aria-hidden="true"
                >
                  <span className="absolute -top-0.5 left-0 h-1.5 w-1.5 -translate-x-1/2 rounded-full bg-accent" />
                </div>
              ) : null}

              {scheduled.map((chapter) => {
                const subject = subjects.find((s) => s.id === chapter.subjectId);
                return (
                  <TimelineRow
                    key={chapter.id}
                    chapter={chapter}
                    color={subject?.color ?? '#888'}
                    rangeStart={rangeStart}
                    rangeEnd={rangeEnd}
                    dayWidth={dayWidth}
                    today={today}
                    onCommit={(s, t) => void commit(chapter, s, t)}
                    onOpen={() => setEditing(chapter)}
                  />
                );
              })}
            </div>
          </div>
        </div>
      </Card>

      {/* ------------------------------ legend --------------------------- */}
      <div className="mb-6 flex flex-wrap gap-x-4 gap-y-2">
        {subjects
          .filter((s) => scheduled.some((c) => c.subjectId === s.id))
          .map((s) => (
            <span key={s.id} className="flex items-center gap-2 text-[0.8rem] text-ink-2">
              <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: s.color }} />
              {s.name}
              <span className="text-ink-3">S{s.semester}</span>
            </span>
          ))}
      </div>

      {/* --------------------------- unscheduled ------------------------- */}
      {unscheduled.length ? (
        <section>
          <h2 className="mb-2 text-[0.72rem] font-semibold uppercase tracking-[0.09em] text-ink-3">
            Not scheduled ({unscheduled.length})
          </h2>
          <Card padded={false} className="divide-y divide-line">
            {unscheduled.map((chapter) => {
              const subject = subjects.find((s) => s.id === chapter.subjectId);
              return (
                <button
                  key={chapter.id}
                  type="button"
                  onClick={() => setEditing(chapter)}
                  className="flex w-full items-center gap-3 px-3 py-3 text-left hover:bg-surface-2"
                >
                  <span
                    className="h-2.5 w-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: subject?.color }}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[0.9rem] font-medium">{chapter.name}</span>
                    <span className="text-[0.78rem] text-ink-3">
                      {subject?.name} · ~{chapter.estimatedHours}h
                    </span>
                  </span>
                  <Icon name="plus" size={16} className="shrink-0 text-ink-3" />
                </button>
              );
            })}
          </Card>
        </section>
      ) : null}

      {/* --------------------------- edit sheet -------------------------- */}
      <EditRangeSheet
        chapter={editing}
        onClose={() => setEditing(null)}
        rangeStart={rangeStart}
        rangeEnd={rangeEnd}
        onSave={async (start, target) => {
          if (!editing) return;
          await commit(editing, start, target);
          setEditing(null);
        }}
      />

      {/* --------------------------- conflicts --------------------------- */}
      <Sheet
        open={!!pendingConflicts}
        onClose={() => setPendingConflicts(null)}
        title="This change causes conflicts"
        description="Nothing has been changed yet. Review what would break."
        size="sm"
      >
        <ul className="space-y-2">
          {pendingConflicts?.conflicts.map((conflict, i) => (
            <li
              key={`${conflict.kind}-${i}`}
              className="flex items-start gap-2.5 rounded-md border border-warn/30 bg-warn/8 px-3 py-2.5"
            >
              <Icon name="alert" size={15} className="mt-0.5 text-warn" />
              <span className="text-[0.85rem] leading-snug text-ink-2">{conflict.message}</span>
            </li>
          ))}
        </ul>
        <div className="mt-5 flex gap-2">
          <Button block onClick={() => setPendingConflicts(null)}>
            Cancel
          </Button>
          <Button
            block
            variant="primary"
            onClick={async () => {
              await pendingConflicts?.apply();
              setPendingConflicts(null);
            }}
          >
            Apply anyway
          </Button>
        </div>
      </Sheet>
    </Page>
  );
}

/* ========================================================================== *
 * A draggable row
 * ========================================================================== */

type DragMode = 'move' | 'start' | 'end';

function TimelineRow({
  chapter,
  color,
  rangeStart,
  rangeEnd,
  dayWidth,
  today,
  onCommit,
  onOpen,
}: {
  chapter: Chapter;
  color: string;
  rangeStart: string;
  rangeEnd: string;
  dayWidth: number;
  today: string;
  onCommit: (start: string, target: string) => void;
  onOpen: () => void;
}) {
  const totalDays = daysBetween(rangeStart, rangeEnd) + 1;
  const baseOffset = daysBetween(rangeStart, chapter.startDate!);
  const baseSpan = Math.max(1, daysBetween(chapter.startDate!, chapter.targetDate!) + 1);

  /** Live drag offsets in days; null when not dragging. */
  const [draft, setDraft] = useState<{ offset: number; span: number } | null>(null);
  const drag = useRef<{ mode: DragMode; startX: number; offset: number; span: number } | null>(null);

  const offset = draft?.offset ?? baseOffset;
  const span = draft?.span ?? baseSpan;

  const overdue = !isChapterDone(chapter) && chapter.targetDate! < today;
  const done = isChapterDone(chapter);

  const onPointerDown = (mode: DragMode) => (event: ReactPointerEvent<HTMLElement>) => {
    event.preventDefault();
    event.stopPropagation();
    (event.target as HTMLElement).setPointerCapture(event.pointerId);
    drag.current = { mode, startX: event.clientX, offset: baseOffset, span: baseSpan };
    setDraft({ offset: baseOffset, span: baseSpan });
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLElement>) => {
    const state = drag.current;
    if (!state) return;
    const deltaDays = Math.round((event.clientX - state.startX) / dayWidth);
    if (state.mode === 'move') {
      const next = clamp(state.offset + deltaDays, 0, totalDays - state.span);
      setDraft({ offset: next, span: state.span });
    } else if (state.mode === 'start') {
      const rawOffset = clamp(state.offset + deltaDays, 0, state.offset + state.span - 1);
      setDraft({ offset: rawOffset, span: state.offset + state.span - rawOffset });
    } else {
      const nextSpan = clamp(state.span + deltaDays, 1, totalDays - state.offset);
      setDraft({ offset: state.offset, span: nextSpan });
    }
  };

  const onPointerUp = () => {
    const state = drag.current;
    drag.current = null;
    if (!state || !draft) {
      setDraft(null);
      return;
    }
    const changed = draft.offset !== baseOffset || draft.span !== baseSpan;
    const start = addDaysKey(rangeStart, draft.offset);
    const target = addDaysKey(rangeStart, draft.offset + draft.span - 1);
    setDraft(null);
    if (changed) onCommit(start, target);
  };

  const label = `${chapter.name}, ${formatDateKey(addDaysKey(rangeStart, offset))} to ${formatDateKey(addDaysKey(rangeStart, offset + span - 1))}`;

  return (
    <div className="relative h-11 border-b border-line last:border-b-0">
      <div
        role="button"
        tabIndex={0}
        aria-label={label}
        onKeyDown={(e) => {
          // Keyboard equivalent: arrows nudge, Enter opens precise editing.
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onOpen();
          } else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
            e.preventDefault();
            const delta = e.key === 'ArrowLeft' ? -1 : 1;
            const next = clamp(baseOffset + delta, 0, totalDays - baseSpan);
            onCommit(
              addDaysKey(rangeStart, next),
              addDaysKey(rangeStart, next + baseSpan - 1),
            );
          }
        }}
        onPointerDown={onPointerDown('move')}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onDoubleClick={onOpen}
        className={cn(
          'absolute top-1.5 flex h-8 cursor-grab touch-none select-none items-center overflow-hidden rounded-sm px-2 active:cursor-grabbing',
          draft && 'ring-2 ring-accent',
        )}
        style={{
          left: offset * dayWidth,
          width: Math.max(span * dayWidth, 26),
          backgroundColor: done ? `color-mix(in srgb, ${color} 22%, transparent)` : color,
          opacity: done ? 0.75 : 1,
        }}
      >
        {/* Resize handles — wide enough to hit with a thumb. */}
        <span
          onPointerDown={onPointerDown('start')}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          className="absolute inset-y-0 left-0 w-3 cursor-ew-resize touch-none"
          aria-hidden="true"
        />
        <span
          onPointerDown={onPointerDown('end')}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          className="absolute inset-y-0 right-0 w-3 cursor-ew-resize touch-none"
          aria-hidden="true"
        />
        <span
          className={cn(
            'pointer-events-none truncate text-[0.76rem] font-medium',
            done ? 'text-ink' : 'text-white',
          )}
        >
          {chapter.name}
        </span>
        {overdue ? (
          <span className="pointer-events-none ml-auto shrink-0 pl-1.5">
            <Icon name="alert" size={13} className="text-white" />
          </span>
        ) : null}
      </div>
    </div>
  );
}

/* ========================================================================== *
 * Precise editing
 * ========================================================================== */

function EditRangeSheet({
  chapter,
  onClose,
  onSave,
  rangeStart,
  rangeEnd,
}: {
  chapter: Chapter | null;
  onClose: () => void;
  onSave: (start: string, target: string) => Promise<void>;
  rangeStart: string;
  rangeEnd: string;
}) {
  const [start, setStart] = useState('');
  const [target, setTarget] = useState('');
  const [initialised, setInitialised] = useState<string | null>(null);

  if (chapter && initialised !== chapter.id) {
    setInitialised(chapter.id);
    setStart(chapter.startDate ?? todayKey());
    setTarget(chapter.targetDate ?? addDaysKey(todayKey(), 7));
  }

  const days = start && target ? daysBetween(start, target) + 1 : 0;
  const perDay = chapter && days > 0 ? (chapter.estimatedHours * 60) / days : 0;

  return (
    <Sheet
      open={!!chapter}
      onClose={onClose}
      title={chapter?.name ?? ''}
      description={chapter ? `About ${chapter.estimatedHours}h of work` : undefined}
      size="sm"
    >
      <div className="grid grid-cols-2 gap-3">
        <Field label="Start">
          <Input
            type="date"
            min={rangeStart}
            max={rangeEnd}
            value={start}
            onChange={(e) => setStart(e.target.value)}
          />
        </Field>
        <Field label="Target">
          <Input
            type="date"
            min={start || rangeStart}
            max={rangeEnd}
            value={target}
            onChange={(e) => setTarget(e.target.value)}
          />
        </Field>
      </div>

      {days > 0 ? (
        <div className="mt-3 rounded-md bg-surface-2 px-3 py-2.5">
          <p className="text-[0.85rem] text-ink-2">
            <span className="tnum font-semibold text-ink">{days}</span> days ·{' '}
            <span className="tnum font-semibold text-ink">{Math.round(perDay)}</span> min/day to
            finish on time
          </p>
          {perDay > 180 ? (
            <p className="mt-1 text-[0.8rem] text-warn">
              That is more than 3 hours a day on this topic alone. Consider a wider window.
            </p>
          ) : null}
        </div>
      ) : null}

      {target && start && target < start ? (
        <p className="mt-2 text-[0.82rem] text-danger">The target is before the start date.</p>
      ) : null}

      <div className="mt-5 flex gap-2">
        <Button block onClick={onClose}>
          Cancel
        </Button>
        <Button
          block
          variant="primary"
          disabled={!start || !target || target < start}
          onClick={() => void onSave(start, target)}
        >
          Save
        </Button>
      </div>
    </Sheet>
  );
}
