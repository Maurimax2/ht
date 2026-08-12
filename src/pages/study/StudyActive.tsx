import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Badge,
  Button,
  Field,
  IconButton,
  ProgressBar,
  Ring,
  Sheet,
  Textarea,
  useToast,
} from '@/components/ui/primitives';
import { Icon } from '@/components/ui/Icon';
import { cn } from '@/lib/cn';
import { formatDuration, formatMinutes, sessionTypeLabel } from '@/lib/format';
import { useActiveSession, useChapters, useSettings, useSubjects } from '@/hooks/useData';
import { useSessionRecovery, useSessionTimer, useWakeLock } from '@/hooks/useSessionTimer';
import {
  abandon,
  beginSession,
  completeSession,
  extend,
  noteDistraction,
  pause,
  resume,
} from '@/db/actions';
import { recordBehaviour } from '@/db/repo';
import { ABANDON_PROMPT } from '@/domain/coach';
import { REVISION_QUALITIES } from '@/domain/revision';
import type { CompletionLevel, RevisionQuality } from '@/db/types';

/**
 * The live session screen.
 *
 * Full-bleed by design — this route sits outside the app shell so there is no
 * navigation to drift into. The timer is the largest thing on screen, the
 * current task is always visible, and the only controls are the ones a person
 * mid-session actually needs.
 *
 * Every displayed number is derived from stored timestamps, so backgrounding
 * the app, locking the phone or killing the process changes nothing.
 */
export default function StudyActive() {
  const navigate = useNavigate();
  const toast = useToast();
  const session = useActiveSession();
  const settings = useSettings();
  const subjects = useSubjects();
  const chapters = useChapters();
  const timing = useSessionTimer(session);
  const { recovered, dismiss } = useSessionRecovery(session);

  const [showAbandon, setShowAbandon] = useState(false);
  const [showFinish, setShowFinish] = useState(false);
  const [onBreak, setOnBreak] = useState(false);

  useWakeLock(!!session && !!timing?.running, settings.keepScreenAwake);

  const chapter = session?.chapterId ? chapters.find((c) => c.id === session.chapterId) : undefined;
  const subject = chapter ? subjects.find((s) => s.id === chapter.subjectId) : undefined;

  /* No session? Nothing to show — go back rather than render an empty timer. */
  useEffect(() => {
    if (session === undefined) return;
    if (!session) navigate('/study', { replace: true });
  }, [session, navigate]);

  const overtimeNotified = useMemo(
    () => timing?.overtime && timing.running,
    [timing?.overtime, timing?.running],
  );

  if (!session || !timing) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-bg">
        <span className="text-[0.9rem] text-ink-3">Loading session…</span>
      </div>
    );
  }

  const ratio = session.plannedMinutes
    ? timing.focusedMs / (session.plannedMinutes * 60_000)
    : 0;

  return (
    <div
      className={cn(
        'flex min-h-dvh flex-col bg-bg',
        session.disciplineMode && 'bg-surface',
      )}
    >
      {/* ------------------------------ top bar -------------------------- */}
      <header className="flex items-center gap-2 px-4 pt-[max(0.75rem,env(safe-area-inset-top))]">
        {session.disciplineMode ? (
          <Badge tone="accent" icon="shield">
            Discipline mode
          </Badge>
        ) : (
          <IconButton
            icon="chevronDown"
            label="Minimise"
            size="sm"
            className="-ml-2"
            onClick={() => navigate(-1)}
          />
        )}
        <div className="flex-1" />
        <Badge tone={timing.running ? 'ok' : 'neutral'}>
          {timing.running ? 'Focusing' : 'Paused'}
        </Badge>
      </header>

      {recovered ? (
        <div className="mx-4 mt-3 flex items-start gap-2 rounded-md border border-warn/30 bg-warn/8 px-3 py-2.5">
          <Icon name="info" size={15} className="mt-0.5 text-warn" />
          <p className="flex-1 text-[0.82rem] leading-snug text-ink-2">
            The app was closed while this session was running. Focus was credited up to{' '}
            {formatMinutes(recovered.minutes)} rather than the full gap — we only count time you
            could plausibly have been studying.
          </p>
          <button
            type="button"
            onClick={dismiss}
            aria-label="Dismiss"
            className="text-ink-3 hover:text-ink"
          >
            <Icon name="x" size={15} />
          </button>
        </div>
      ) : null}

      {/* ------------------------------ task ----------------------------- */}
      <div className="px-6 pt-8 text-center">
        {subject ? (
          <div className="mb-1.5 flex items-center justify-center gap-2 text-[0.8rem] font-medium uppercase tracking-[0.06em] text-ink-3">
            <span className="h-2 w-2 rounded-full" style={{ backgroundColor: subject.color }} />
            {subject.name}
          </div>
        ) : null}
        <h1 className="text-[1.5rem] font-semibold leading-tight tracking-[-0.02em]">
          {session.title}
        </h1>
        <p className="mt-1.5 text-[0.85rem] text-ink-2">
          {sessionTypeLabel(session.type)}
          {session.purpose ? ` · ${session.purpose}` : ''}
        </p>
      </div>

      {/* ------------------------------ timer ---------------------------- */}
      <div className="flex flex-1 flex-col items-center justify-center px-6 py-6">
        <Ring
          value={Math.min(1, ratio)}
          size={244}
          stroke={10}
          tone={timing.overtime ? 'ok' : timing.running ? 'accent' : 'neutral'}
        >
          <span className="tnum text-[3.2rem] font-semibold leading-none tracking-[-0.03em]">
            {formatDuration(timing.focusedMs)}
          </span>
          <span className="mt-2 text-[0.82rem] text-ink-3">
            of {formatMinutes(session.plannedMinutes)} focused
          </span>
          {timing.pausedMs > 60_000 ? (
            <span className="tnum mt-1 text-[0.78rem] text-ink-3">
              {formatDuration(timing.pausedMs)} paused
            </span>
          ) : null}
        </Ring>

        {overtimeNotified ? (
          <p className="mt-5 text-center text-[0.88rem] font-medium text-ok">
            Target reached. Keep going or finish — both are fine.
          </p>
        ) : null}

        {onBreak ? (
          <p className="mt-5 text-center text-[0.88rem] text-ink-2">
            On a break. The clock is not counting.
          </p>
        ) : null}
      </div>

      {/* ------------------------------ meta ----------------------------- */}
      <div className="px-6">
        <div className="mb-4 grid grid-cols-3 gap-3 rounded-lg bg-surface-2 px-4 py-3 text-center">
          <div>
            <div className="tnum text-[1.05rem] font-semibold leading-none">
              {Math.round(timing.efficiency * 100)}%
            </div>
            <div className="mt-1 text-[0.7rem] text-ink-3">efficiency</div>
          </div>
          <div>
            <div className="tnum text-[1.05rem] font-semibold leading-none">
              {formatDuration(timing.elapsedMs)}
            </div>
            <div className="mt-1 text-[0.7rem] text-ink-3">elapsed</div>
          </div>
          <div>
            <div className="tnum text-[1.05rem] font-semibold leading-none">
              {session.distractions}
            </div>
            <div className="mt-1 text-[0.7rem] text-ink-3">distractions</div>
          </div>
        </div>
        <ProgressBar value={Math.min(1, ratio)} tone={timing.overtime ? 'ok' : 'accent'} />
      </div>

      {/* ------------------------------ controls ------------------------- */}
      <div className="px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-4">
        <div className="mb-2 flex gap-2">
          <Button
            size="lg"
            className="flex-1"
            icon={timing.running ? 'pause' : 'play'}
            variant={timing.running ? 'secondary' : 'primary'}
            onClick={() => {
              if (timing.running) {
                void pause(session);
                setOnBreak(true);
              } else {
                void resume(session);
                setOnBreak(false);
              }
            }}
          >
            {timing.running ? 'Pause' : 'Resume'}
          </Button>
          <Button
            size="lg"
            variant="primary"
            className="flex-1"
            icon="check"
            onClick={() => setShowFinish(true)}
          >
            Finish
          </Button>
        </div>

        <div className="flex gap-2">
          <Button
            size="sm"
            variant="ghost"
            className="flex-1"
            icon="alert"
            onClick={() => {
              void noteDistraction(session);
              toast.push('Distraction logged.', 'neutral');
            }}
          >
            Distracted
          </Button>
          <Button
            size="sm"
            variant="ghost"
            className="flex-1"
            icon="plus"
            onClick={() => void extend(session, 10)}
          >
            +10 min
          </Button>
          <Button
            size="sm"
            variant="ghost"
            className="flex-1"
            icon="x"
            onClick={() => setShowAbandon(true)}
          >
            Stop
          </Button>
        </div>
      </div>

      {/* --------------------------- abandon prompt ---------------------- */}
      <Sheet
        open={showAbandon}
        onClose={() => setShowAbandon(false)}
        title={ABANDON_PROMPT.question}
        size="sm"
      >
        <div className="space-y-2">
          {ABANDON_PROMPT.options.map((option) => (
            <button
              key={option.key}
              type="button"
              onClick={async () => {
                setShowAbandon(false);
                if (option.key === 'finished') {
                  setShowFinish(true);
                } else if (option.key === 'break') {
                  await pause(session);
                  setOnBreak(true);
                  await recordBehaviour('break_taken', { sessionId: session.id });
                } else {
                  await recordBehaviour('avoidance_admitted', {
                    sessionId: session.id,
                    chapterId: session.chapterId,
                  });
                  await abandon(session, 'Admitted avoidance');
                  await beginSession({
                    title: session.title,
                    type: session.type,
                    plannedMinutes: 10,
                    purpose: 'Ten minutes only',
                    chapterId: session.chapterId,
                    subjectId: session.subjectId,
                    emergency: true,
                    disciplineMode: session.disciplineMode,
                  });
                  toast.push('Ten minutes. You can stop after that.', 'neutral');
                }
              }}
              className="w-full rounded-md border border-line p-3.5 text-left transition-colors hover:border-line-strong hover:bg-surface-2"
            >
              <span className="block text-[0.95rem] font-medium">{option.label}</span>
              <span className="mt-0.5 block text-[0.82rem] text-ink-2">{option.detail}</span>
            </button>
          ))}
        </div>
      </Sheet>

      {/* --------------------------- finish flow ------------------------- */}
      <FinishSheet
        open={showFinish}
        onClose={() => setShowFinish(false)}
        sessionId={session.id}
        hasChapter={!!session.chapterId}
        focusedMs={timing.focusedMs}
        plannedMinutes={session.plannedMinutes}
      />
    </div>
  );
}

/* ========================================================================== *
 * Finish flow — accomplishment, mastery rating, recall, revision
 * ========================================================================== */

function FinishSheet({
  open,
  onClose,
  sessionId,
  hasChapter,
  focusedMs,
  plannedMinutes,
}: {
  open: boolean;
  onClose: () => void;
  sessionId: string;
  hasChapter: boolean;
  focusedMs: number;
  plannedMinutes: number;
}) {
  const navigate = useNavigate();
  const toast = useToast();
  const session = useActiveSession();
  const [stage, setStage] = useState<'completion' | 'rating' | 'recall' | 'revision'>('completion');
  const [completion, setCompletion] = useState<CompletionLevel>('completed');
  const [rating, setRating] = useState(3);
  const [recall, setRecall] = useState('');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) setStage('completion');
  }, [open]);

  const submit = async (quality?: RevisionQuality) => {
    if (!session || session.id !== sessionId) return;
    setSaving(true);
    try {
      const result = await completeSession(session, {
        completion,
        masteryRating: hasChapter ? rating : undefined,
        note,
        recallText: recall,
        revisionQuality: quality,
        skipRevision: !quality,
      });
      onClose();
      navigate('/study/complete', {
        replace: true,
        state: {
          focusedMinutes: result.focusedMinutes,
          plannedMinutes,
          masteryBefore: result.masteryBefore,
          masteryAfter: result.masteryAfter,
          nextRevision: result.nextRevision,
        },
      });
    } catch {
      toast.push("We couldn't save that session. Your data is safe — try again.", 'danger');
      setSaving(false);
    }
  };

  const efficiency = plannedMinutes
    ? Math.round((focusedMs / (plannedMinutes * 60_000)) * 100)
    : 0;

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={
        stage === 'completion'
          ? 'What did you actually accomplish?'
          : stage === 'rating'
            ? 'How well do you know this now?'
            : stage === 'recall'
              ? 'Close your notes.'
              : 'When should this come back?'
      }
      description={
        stage === 'completion'
          ? `${formatDuration(focusedMs)} focused of ${formatMinutes(plannedMinutes)} planned · ${efficiency}% efficiency`
          : stage === 'recall'
            ? 'Explain what you just learned, in your own words. This counts as objective evidence towards mastery.'
            : undefined
      }
    >
      {stage === 'completion' ? (
        <div className="space-y-2">
          {(
            [
              ['completed', 'Completed', 'I finished what I set out to do.'],
              ['partial', 'Partially completed', 'I made real progress but did not finish.'],
              ['not_completed', 'Did not complete', 'Very little got done.'],
            ] as const
          ).map(([value, label, detail]) => (
            <button
              key={value}
              type="button"
              onClick={() => {
                setCompletion(value);
                setStage(hasChapter ? 'rating' : 'completion');
                if (!hasChapter) void submit();
              }}
              className={cn(
                'w-full rounded-md border p-3.5 text-left transition-colors',
                completion === value ? 'border-accent bg-accent-soft' : 'border-line hover:bg-surface-2',
              )}
            >
              <span className="block text-[0.95rem] font-medium">{label}</span>
              <span className="mt-0.5 block text-[0.82rem] text-ink-2">{detail}</span>
            </button>
          ))}
          <Field className="pt-2" label="Note (optional)">
            <Textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
          </Field>
        </div>
      ) : null}

      {stage === 'rating' ? (
        <div>
          <div className="grid grid-cols-5 gap-1.5">
            {[1, 2, 3, 4, 5].map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => setRating(n)}
                className={cn(
                  'flex h-16 flex-col items-center justify-center rounded-md border text-[1.05rem] font-semibold transition-colors',
                  n <= rating ? 'border-accent bg-accent text-accent-ink' : 'border-line text-ink-3',
                )}
              >
                {n}
              </button>
            ))}
          </div>
          <div className="mt-1.5 flex justify-between text-[0.75rem] text-ink-3">
            <span>Barely</span>
            <span>Completely</span>
          </div>
          <p className="mt-4 text-[0.82rem] leading-relaxed text-ink-3">
            Self-assessment alone caps mastery at 70%. Answering questions, revising, or an
            active-recall attempt is what unlocks the range above it.
          </p>
          <div className="mt-4 flex gap-2">
            <Button block onClick={() => setStage('recall')}>
              Do a recall
            </Button>
            <Button block variant="primary" onClick={() => setStage('revision')}>
              Continue
            </Button>
          </div>
        </div>
      ) : null}

      {stage === 'recall' ? (
        <div>
          <Textarea
            rows={7}
            value={recall}
            onChange={(e) => setRecall(e.target.value)}
            placeholder="Without looking: what were the key mechanisms, values and relationships?"
            data-autofocus
          />
          <p className="mt-2 text-[0.78rem] text-ink-3">
            {recall.trim().length} characters — 20 or more counts as evidence.
          </p>
          <Button className="mt-4" block variant="primary" onClick={() => setStage('revision')}>
            Continue
          </Button>
        </div>
      ) : null}

      {stage === 'revision' ? (
        <div className="space-y-2">
          {REVISION_QUALITIES.map((q) => (
            <button
              key={q.value}
              type="button"
              disabled={saving}
              onClick={() => void submit(q.value)}
              className="flex w-full items-center justify-between gap-3 rounded-md border border-line p-3.5 text-left transition-colors hover:border-line-strong hover:bg-surface-2 disabled:opacity-50"
            >
              <span>
                <span className="block text-[0.95rem] font-medium">{q.label}</span>
                <span className="mt-0.5 block text-[0.82rem] text-ink-2">{q.hint}</span>
              </span>
              <span className="tnum shrink-0 text-[0.82rem] font-medium text-accent">
                {q.baseDays === 1 ? 'Tomorrow' : `${q.baseDays} days`}
              </span>
            </button>
          ))}
          <Button block variant="ghost" disabled={saving} onClick={() => void submit()}>
            Skip revision scheduling
          </Button>
        </div>
      ) : null}
    </Sheet>
  );
}
