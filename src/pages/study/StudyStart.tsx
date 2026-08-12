import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Button,
  Card,
  ChipGroup,
  Field,
  Input,
  Select,
  Switch,
  useToast,
} from '@/components/ui/primitives';
import { Icon } from '@/components/ui/Icon';
import { Page, PageHeader } from '@/components/ui/layout';
import { formatMinutes, sessionTypeLabel } from '@/lib/format';
import { SESSION_TYPES, type SessionType } from '@/db/types';
import { useChapters, useSessions, useSettings, useSubjects } from '@/hooks/useData';
import { beginSession } from '@/db/actions';
import { preferredSessionLength } from '@/domain/planner';
import { isStudiable } from '@/domain/mastery';

/**
 * Session setup.
 *
 * Three decisions, pre-filled from the planner so the common path is a single
 * tap on Start: what am I working on, for how long, and to what end. The
 * purpose field matters — a session with a stated intention ("understand +
 * active recall") is measurably easier to finish than an open-ended one.
 */
export default function StudyStart() {
  const navigate = useNavigate();
  const toast = useToast();
  const [params] = useSearchParams();
  const settings = useSettings();
  const subjects = useSubjects();
  const chapters = useChapters();
  const sessions = useSessions();

  const studiable = useMemo(() => chapters.filter(isStudiable), [chapters]);
  const suggestedLength = useMemo(
    () => preferredSessionLength(sessions, settings),
    [sessions, settings],
  );

  const [chapterId, setChapterId] = useState(params.get('chapter') ?? '');
  const [minutes, setMinutes] = useState(Number(params.get('minutes')) || suggestedLength);
  const [type, setType] = useState<SessionType>(
    (params.get('type') as SessionType) || 'deep_study',
  );
  const [purpose, setPurpose] = useState('Understand + active recall');
  const [customTitle, setCustomTitle] = useState('');
  const [discipline, setDiscipline] = useState(settings.disciplineModeDefault);
  const [starting, setStarting] = useState(false);

  const emergency = params.get('emergency') === '1';
  const taskId = params.get('task') ?? undefined;

  useEffect(() => {
    if (!params.get('minutes')) setMinutes(suggestedLength);
  }, [suggestedLength, params]);

  const chapter = studiable.find((c) => c.id === chapterId);
  const subject = chapter ? subjects.find((s) => s.id === chapter.subjectId) : undefined;
  const title = chapter?.name || customTitle.trim() || 'Study session';

  const start = async () => {
    setStarting(true);
    try {
      await beginSession({
        title,
        type,
        plannedMinutes: minutes,
        purpose,
        chapterId: chapter?.id,
        subjectId: chapter?.subjectId,
        planTaskId: taskId,
        emergency,
        disciplineMode: discipline,
      });
      navigate('/study/active', { replace: true });
    } catch {
      toast.push("We couldn't start that session. Your data is safe — try again.", 'danger');
      setStarting(false);
    }
  };

  const presets = settings.sessionPresets.length ? settings.sessionPresets : [10, 25, 45, 60, 90];

  return (
    <Page>
      <PageHeader
        back
        title={emergency ? 'Ten minutes. That is all.' : 'Start a session'}
        subtitle={
          emergency
            ? "Don't commit to three hours. Commit to ten minutes — you can stop after that."
            : undefined
        }
      />

      {/* --------------------------- what ------------------------------- */}
      <Card className="mb-3">
        <Field label="What are you working on?">
          <Select value={chapterId} onChange={(e) => setChapterId(e.target.value)}>
            <option value="">Something else (type it below)</option>
            {subjects.map((s) => {
              const own = studiable.filter((c) => c.subjectId === s.id);
              if (!own.length) return null;
              return (
                <optgroup key={s.id} label={`${s.name} · Semester ${s.semester}`}>
                  {own.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </optgroup>
              );
            })}
          </Select>
        </Field>

        {!chapterId ? (
          <Field className="mt-3" label="Session title">
            <Input
              value={customTitle}
              onChange={(e) => setCustomTitle(e.target.value)}
              placeholder="e.g. Review lecture slides"
            />
          </Field>
        ) : null}

        {chapter ? (
          <div className="mt-3 flex items-center gap-2.5 rounded-md bg-surface-2 px-3 py-2.5">
            <span
              className="h-2.5 w-2.5 shrink-0 rounded-full"
              style={{ backgroundColor: subject?.color }}
            />
            <span className="min-w-0 flex-1 text-[0.84rem] text-ink-2">
              {subject?.name} · {chapter.mastery}% mastery
              {chapter.targetDate ? ` · target ${chapter.targetDate}` : ''}
            </span>
          </div>
        ) : null}
      </Card>

      {/* --------------------------- how long --------------------------- */}
      <Card className="mb-3">
        <Field
          label="Target duration"
          hint={
            suggestedLength !== minutes && !params.get('minutes')
              ? `You usually finish ${formatMinutes(suggestedLength)} sessions.`
              : 'Based on the lengths you actually complete.'
          }
        >
          <ChipGroup
            value={minutes}
            onChange={setMinutes}
            options={presets.map((m) => ({ value: m, label: `${m} min` }))}
          />
        </Field>
        <div className="mt-3 flex items-center gap-3">
          <input
            type="range"
            min={5}
            max={180}
            step={5}
            value={minutes}
            onChange={(e) => setMinutes(Number(e.target.value))}
            className="h-11 flex-1 accent-[rgb(var(--c-accent))]"
            aria-label="Session length in minutes"
          />
          <span className="tnum w-20 text-right text-[1.05rem] font-semibold">
            {formatMinutes(minutes)}
          </span>
        </div>
      </Card>

      {/* --------------------------- how ------------------------------- */}
      <Card className="mb-3">
        <Field label="Session type">
          <div className="grid grid-cols-2 gap-1.5">
            {SESSION_TYPES.map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setType(t)}
                className={
                  t === type
                    ? 'rounded-md border border-accent bg-accent px-3 py-2.5 text-[0.83rem] font-medium text-accent-ink'
                    : 'rounded-md border border-line bg-surface px-3 py-2.5 text-[0.83rem] font-medium text-ink-2 hover:border-line-strong hover:text-ink'
                }
              >
                {sessionTypeLabel(t)}
              </button>
            ))}
          </div>
        </Field>
        <Field className="mt-3" label="Purpose" hint="A stated intention is easier to finish.">
          <Input
            value={purpose}
            onChange={(e) => setPurpose(e.target.value)}
            placeholder="Understand + active recall"
          />
        </Field>
      </Card>

      <Card className="mb-5">
        <Switch
          checked={discipline}
          onChange={setDiscipline}
          label="Discipline mode"
          hint="Full-screen, timer prominent, no navigation, and a confirmation before you can abandon."
        />
      </Card>

      <Button variant="primary" size="lg" block icon="play" loading={starting} onClick={() => void start()}>
        Start {formatMinutes(minutes)}
      </Button>

      <p className="mt-3 flex items-start gap-2 text-[0.8rem] leading-snug text-ink-3">
        <Icon name="info" size={14} className="mt-0.5" />
        Paused time is never counted as focus. Closing the app will not lose the session.
      </p>
    </Page>
  );
}
