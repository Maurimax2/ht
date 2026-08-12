import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Badge, Card, EmptyState, IconButton, Tabs } from '@/components/ui/primitives';
import { Icon } from '@/components/ui/Icon';
import { Page, PageHeader } from '@/components/ui/layout';
import { PlanTabs } from './PlanToday';
import { WeekdayHeader } from '@/components/ui/charts';
import { cn } from '@/lib/cn';
import {
  addMonths,
  addDaysKey,
  daysBetween,
  formatDateKey,
  formatLongDate,
  fromDateKey,
  monthEnd,
  monthLabel,
  monthStart,
  todayKey,
  toMonthKey,
} from '@/lib/date';
import { formatMinutes, sessionTypeLabel } from '@/lib/format';
import {
  useChapters,
  useExams,
  useRevisions,
  useSessions,
  useSettings,
  useSubjects,
} from '@/hooks/useData';
import { focusByDate, focusedMinutesOf } from '@/domain/session';
import { isStudiable } from '@/domain/mastery';

type View = 'month' | 'agenda';

/**
 * The study calendar.
 *
 * Deliberately restrained: a day carries at most a small stack of markers, and
 * intensity is carried by a single accent tint rather than a rainbow of
 * category colours. Detail lives in the day panel below, not crammed into a
 * 40-pixel cell.
 */
export default function PlanCalendar() {
  const navigate = useNavigate();
  const settings = useSettings();
  const subjects = useSubjects();
  const chapters = useChapters();
  const sessions = useSessions();
  const revisions = useRevisions();
  const exams = useExams();

  const [view, setView] = useState<View>('month');
  const [monthKey, setMonthKey] = useState(() => toMonthKey(todayKey()));
  const [selected, setSelected] = useState(todayKey());

  const start = monthStart(monthKey);
  const end = monthEnd(monthKey);
  const focusMap = useMemo(() => focusByDate(sessions), [sessions]);

  /* Leading blanks so the first day lands under the right weekday column. */
  const leading = useMemo(() => {
    const firstDow = fromDateKey(start).getDay();
    return (firstDow - settings.firstDayOfWeek + 7) % 7;
  }, [start, settings.firstDayOfWeek]);

  const days = useMemo(() => {
    const total = daysBetween(start, end) + 1;
    return Array.from({ length: total }, (_, i) => addDaysKey(start, i));
  }, [start, end]);

  const markersFor = (date: string) => ({
    focus: focusMap.get(date) ?? 0,
    deadlines: chapters.filter((c) => isStudiable(c) && c.targetDate === date).length,
    revisions: revisions.filter((r) => !r.completedAt && r.dueDate === date).length,
    exams: exams.filter((e) => e.date === date).length,
  });

  const selectedDetail = useMemo(() => {
    const daySessions = sessions.filter((s) => s.date === selected);
    return {
      sessions: daySessions,
      focused: focusedMinutesOf(daySessions),
      deadlines: chapters.filter((c) => isStudiable(c) && c.targetDate === selected),
      revisions: revisions.filter((r) => !r.completedAt && r.dueDate === selected),
      exams: exams.filter((e) => e.date === selected),
    };
  }, [selected, sessions, chapters, revisions, exams]);

  const upcoming = useMemo(() => {
    const today = todayKey();
    const items: Array<{ date: string; kind: string; label: string; id: string }> = [];
    for (const c of chapters) {
      if (isStudiable(c) && c.targetDate && c.targetDate >= today)
        items.push({ date: c.targetDate, kind: 'Target', label: c.name, id: `c${c.id}` });
    }
    for (const r of revisions) {
      if (!r.completedAt && r.dueDate >= today) {
        const c = chapters.find((x) => x.id === r.chapterId);
        if (c) items.push({ date: r.dueDate, kind: 'Revision', label: c.name, id: `r${r.id}` });
      }
    }
    for (const e of exams) {
      if (e.date >= today) items.push({ date: e.date, kind: 'Exam', label: e.name, id: `e${e.id}` });
    }
    return items.sort((a, b) => a.date.localeCompare(b.date)).slice(0, 30);
  }, [chapters, revisions, exams]);

  return (
    <Page>
      <PageHeader
        title="Calendar"
        actions={
          <>
            <IconButton
              icon="chevronLeft"
              label="Previous month"
              size="sm"
              onClick={() => setMonthKey(addMonths(monthKey, -1))}
            />
            <IconButton
              icon="chevronRight"
              label="Next month"
              size="sm"
              onClick={() => setMonthKey(addMonths(monthKey, 1))}
            />
          </>
        }
      />
      <PlanTabs current="calendar" />

      <Tabs
        className="mb-4"
        value={view}
        onChange={setView}
        options={[
          { value: 'month' as View, label: 'Month' },
          { value: 'agenda' as View, label: 'Agenda' },
        ]}
      />

      {view === 'month' ? (
        <>
          <Card className="mb-4">
            <h2 className="mb-3 text-center text-[0.95rem] font-semibold">{monthLabel(monthKey)}</h2>
            <WeekdayHeader firstDayOfWeek={settings.firstDayOfWeek} />
            <div className="grid grid-cols-7 gap-1">
              {Array.from({ length: leading }, (_, i) => (
                <span key={`lead-${i}`} aria-hidden="true" />
              ))}
              {days.map((date) => {
                const m = markersFor(date);
                const isToday = date === todayKey();
                const isSelected = date === selected;
                const intensity = m.focus
                  ? Math.min(1, m.focus / Math.max(1, settings.dailyTargetMinutes))
                  : 0;
                return (
                  <button
                    key={date}
                    type="button"
                    onClick={() => setSelected(date)}
                    aria-label={`${formatLongDate(date)} — ${formatMinutes(m.focus)} focused`}
                    aria-current={isToday ? 'date' : undefined}
                    className={cn(
                      'relative flex aspect-square flex-col items-center justify-center rounded-md text-[0.8rem] transition-colors',
                      isSelected ? 'ring-2 ring-accent' : '',
                      isToday ? 'font-semibold text-accent' : 'text-ink-2',
                    )}
                    style={
                      intensity > 0
                        ? { backgroundColor: `rgb(var(--c-accent) / ${0.1 + intensity * 0.3})` }
                        : undefined
                    }
                  >
                    <span className="tnum">{Number(date.slice(8))}</span>
                    <span className="mt-0.5 flex h-1.5 gap-0.5">
                      {m.deadlines > 0 ? <span className="h-1.5 w-1.5 rounded-full bg-warn" /> : null}
                      {m.revisions > 0 ? <span className="h-1.5 w-1.5 rounded-full bg-info" /> : null}
                      {m.exams > 0 ? <span className="h-1.5 w-1.5 rounded-full bg-danger" /> : null}
                    </span>
                  </button>
                );
              })}
            </div>
            <div className="mt-3 flex flex-wrap justify-center gap-x-4 gap-y-1 border-t border-line pt-3 text-[0.74rem] text-ink-3">
              <span className="flex items-center gap-1.5">
                <span className="h-1.5 w-1.5 rounded-full bg-warn" /> Topic target
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-1.5 w-1.5 rounded-full bg-info" /> Revision due
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-1.5 w-1.5 rounded-full bg-danger" /> Exam
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-accent/30" /> Focused study
              </span>
            </div>
          </Card>

          {/* Selected day */}
          <Card>
            <h3 className="mb-1 text-[0.95rem] font-semibold">{formatLongDate(selected)}</h3>
            <p className="mb-3 text-[0.82rem] text-ink-3">
              {selectedDetail.focused > 0
                ? `${formatMinutes(selectedDetail.focused)} focused across ${selectedDetail.sessions.length} session(s)`
                : 'No study recorded'}
            </p>

            {selectedDetail.exams.map((exam) => (
              <DayRow key={exam.id} tone="danger" icon="target" label={exam.name} sub="Exam" />
            ))}
            {selectedDetail.deadlines.map((c) => (
              <DayRow
                key={c.id}
                tone="warn"
                icon="flag"
                label={c.name}
                sub={`Target · ${subjects.find((s) => s.id === c.subjectId)?.name ?? ''}`}
                onClick={() => navigate(`/library/chapters/${c.id}`)}
              />
            ))}
            {selectedDetail.revisions.map((r) => {
              const c = chapters.find((x) => x.id === r.chapterId);
              return (
                <DayRow
                  key={r.id}
                  tone="info"
                  icon="refresh"
                  label={c?.name ?? 'Revision'}
                  sub="Revision due"
                  onClick={() => navigate('/study/revision')}
                />
              );
            })}
            {selectedDetail.sessions.map((s) => (
              <DayRow
                key={s.id}
                tone="neutral"
                icon="study"
                label={s.title}
                sub={`${sessionTypeLabel(s.type)} · ${formatMinutes(focusedMinutesOf([s]))}`}
              />
            ))}

            {selectedDetail.exams.length === 0 &&
            selectedDetail.deadlines.length === 0 &&
            selectedDetail.revisions.length === 0 &&
            selectedDetail.sessions.length === 0 ? (
              <p className="py-2 text-[0.85rem] text-ink-3">Nothing scheduled or recorded.</p>
            ) : null}
          </Card>
        </>
      ) : (
        <Card padded={false}>
          {upcoming.length === 0 ? (
            <EmptyState
              icon="calendar"
              title="Nothing upcoming"
              body="Give your topics target dates and they will appear here."
            />
          ) : (
            <div className="divide-y divide-line">
              {upcoming.map((item) => (
                <div key={item.id} className="flex items-center gap-3 px-3.5 py-3">
                  <span className="tnum w-16 shrink-0 text-[0.79rem] text-ink-3">
                    {formatDateKey(item.date, settings.dateFormat)}
                  </span>
                  <span className="min-w-0 flex-1 truncate text-[0.9rem]">{item.label}</span>
                  <Badge
                    tone={item.kind === 'Exam' ? 'danger' : item.kind === 'Revision' ? 'info' : 'warn'}
                  >
                    {item.kind}
                  </Badge>
                </div>
              ))}
            </div>
          )}
        </Card>
      )}
    </Page>
  );
}

function DayRow({
  tone,
  icon,
  label,
  sub,
  onClick,
}: {
  tone: 'danger' | 'warn' | 'info' | 'neutral';
  icon: string;
  label: string;
  sub: string;
  onClick?: () => void;
}) {
  const toneClass = {
    danger: 'bg-danger/12 text-danger',
    warn: 'bg-warn/14 text-warn',
    info: 'bg-info/12 text-info',
    neutral: 'bg-surface-3 text-ink-2',
  }[tone];

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={!onClick}
      className="flex w-full items-center gap-2.5 rounded-md py-2 text-left disabled:cursor-default"
    >
      <span className={cn('flex h-7 w-7 shrink-0 items-center justify-center rounded-md', toneClass)}>
        <Icon name={icon} size={14} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[0.88rem] font-medium">{label}</span>
        <span className="block text-[0.76rem] text-ink-3">{sub}</span>
      </span>
      {onClick ? <Icon name="chevronRight" size={15} className="shrink-0 text-ink-3" /> : null}
    </button>
  );
}
