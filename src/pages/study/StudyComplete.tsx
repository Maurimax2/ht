import { useLocation, useNavigate } from 'react-router-dom';
import { Button, Card, ProgressBar, Stat } from '@/components/ui/primitives';
import { Icon } from '@/components/ui/Icon';
import { Page } from '@/components/ui/layout';
import { formatDateKey, relativeDay } from '@/lib/date';
import { formatMinutes, plural } from '@/lib/format';
import { useStudyEngine } from '@/hooks/useStudyEngine';
import { useSettings } from '@/hooks/useData';

interface CompleteState {
  focusedMinutes: number;
  plannedMinutes: number;
  masteryBefore: number;
  masteryAfter: number;
  nextRevision?: string;
}

/**
 * The post-session screen.
 *
 * Closes the loop out loud: what you actually did, what it moved, when this
 * material comes back, and what to do next. Every number here is read back
 * from what was just written to the database — nothing is passed through
 * unverified except the before/after mastery pair, which is the one value that
 * cannot be recovered after the write.
 */
export default function StudyComplete() {
  const navigate = useNavigate();
  const location = useLocation();
  const settings = useSettings();
  const engine = useStudyEngine();
  const state = (location.state ?? null) as CompleteState | null;

  if (!state) {
    // Reached by a refresh or a direct visit — send them somewhere useful.
    navigate('/study', { replace: true });
    return null;
  }

  const efficiency = state.plannedMinutes
    ? Math.round((state.focusedMinutes / state.plannedMinutes) * 100)
    : 0;
  const masteryDelta = state.masteryAfter - state.masteryBefore;

  return (
    <Page className="pt-8">
      <div className="mb-6 text-center">
        <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-ok/12 text-ok">
          <Icon name="check" size={24} strokeWidth={2} />
        </div>
        <h1 className="text-[1.5rem] font-semibold tracking-[-0.02em]">Session complete</h1>
        <p className="mt-1.5 text-[0.92rem] text-ink-2">
          {formatMinutes(state.focusedMinutes)} focused of {formatMinutes(state.plannedMinutes)}{' '}
          planned
        </p>
      </div>

      <Card className="mb-3">
        <div className="grid grid-cols-3 gap-3">
          <Stat label="Focused" value={formatMinutes(state.focusedMinutes)} />
          <Stat label="Planned" value={formatMinutes(state.plannedMinutes)} />
          <Stat
            label="Efficiency"
            value={`${efficiency}%`}
            tone={efficiency >= 85 ? 'ok' : efficiency >= 60 ? 'neutral' : 'warn'}
          />
        </div>
      </Card>

      {state.masteryAfter > 0 || masteryDelta !== 0 ? (
        <Card className="mb-3">
          <div className="mb-2 flex items-baseline justify-between">
            <span className="text-[0.72rem] font-semibold uppercase tracking-[0.09em] text-ink-3">
              Topic mastery
            </span>
            <span className="tnum text-[0.85rem] font-medium">
              {state.masteryBefore}% → <span className="text-accent">{state.masteryAfter}%</span>
              {masteryDelta > 0 ? (
                <span className="ml-1.5 text-ok">+{masteryDelta}</span>
              ) : null}
            </span>
          </div>
          <ProgressBar value={state.masteryAfter / 100} tone="accent" />
        </Card>
      ) : null}

      {state.nextRevision ? (
        <Card className="mb-3">
          <div className="flex items-center gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-accent-soft text-accent">
              <Icon name="refresh" size={17} />
            </span>
            <div className="min-w-0">
              <div className="text-[0.9rem] font-medium">Revision scheduled</div>
              <div className="text-[0.82rem] text-ink-3">
                {formatDateKey(state.nextRevision, settings.dateFormat, true)} ·{' '}
                {relativeDay(state.nextRevision)}
              </div>
            </div>
          </div>
        </Card>
      ) : null}

      {engine.weeklyFocusGoal ? (
        <Card className="mb-5">
          <div className="mb-2 flex items-baseline justify-between">
            <span className="text-[0.72rem] font-semibold uppercase tracking-[0.09em] text-ink-3">
              This week
            </span>
            <span className="tnum text-[0.85rem] font-medium">
              {engine.weeklyFocusGoal.currentLabel} / {engine.weeklyFocusGoal.targetLabel}
            </span>
          </div>
          <ProgressBar value={engine.weeklyFocusGoal.ratio} />
          <p className="mt-2 text-[0.82rem] text-ink-2">
            Today: {formatMinutes(engine.focusedToday)} of{' '}
            {formatMinutes(settings.dailyTargetMinutes)}.
          </p>
        </Card>
      ) : null}

      {/* ------------------------------ next ----------------------------- */}
      {engine.next.candidate ? (
        <Card className="mb-3 border-accent/25 bg-accent-soft/40">
          <div className="text-[0.68rem] font-semibold uppercase tracking-[0.11em] text-accent">
            Next
          </div>
          <div className="mt-1 text-[1.05rem] font-semibold">{engine.next.candidate.title}</div>
          <div className="mt-0.5 text-[0.83rem] text-ink-2">
            {engine.next.candidate.subtitle} · {formatMinutes(engine.next.candidate.minutes)}
          </div>
        </Card>
      ) : null}

      <div className="flex gap-2">
        <Button block size="lg" onClick={() => navigate('/')}>
          End study
        </Button>
        <Button
          block
          size="lg"
          variant="primary"
          icon="play"
          onClick={() => {
            const c = engine.next.candidate;
            const params = new URLSearchParams();
            if (c?.chapterId) params.set('chapter', c.chapterId);
            if (c) {
              params.set('minutes', String(c.minutes));
              params.set('type', c.sessionType);
            }
            navigate(`/study/start?${params.toString()}`);
          }}
        >
          Continue
        </Button>
      </div>

      {engine.dueRevisions > 0 || engine.dueFlashcards > 0 ? (
        <p className="mt-4 text-center text-[0.84rem] text-ink-2">
          {engine.dueRevisions > 0 ? plural(engine.dueRevisions, 'revision') + ' due' : ''}
          {engine.dueRevisions > 0 && engine.dueFlashcards > 0 ? ' · ' : ''}
          {engine.dueFlashcards > 0 ? plural(engine.dueFlashcards, 'flashcard') + ' due' : ''}
        </p>
      ) : null}
    </Page>
  );
}
