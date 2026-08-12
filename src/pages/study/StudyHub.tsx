import { useNavigate } from 'react-router-dom';
import { Badge, Button, Card, SectionHeader, Stat } from '@/components/ui/primitives';
import { Icon, type IconName } from '@/components/ui/Icon';
import { Page, PageHeader, Row } from '@/components/ui/layout';
import { NextActionCard } from '@/components/NextActionCard';
import { cn } from '@/lib/cn';
import { formatMinutes, plural, sessionTypeLabel } from '@/lib/format';
import { formatDateKey } from '@/lib/date';
import { useStudyEngine } from '@/hooks/useStudyEngine';
import { useSessions, useSettings, useSubjects } from '@/hooks/useData';
import { focusedMinutesOf } from '@/domain/session';
import { resistanceCopy } from '@/domain/coach';

/**
 * The study hub.
 *
 * Two things above the fold: the one action the planner recommends, and the
 * escape hatch for when the student does not want to do it. Everything else —
 * revision, cards, questions — is a queue with a live count.
 */
export default function StudyHub() {
  const navigate = useNavigate();
  const settings = useSettings();
  const subjects = useSubjects();
  const sessions = useSessions();
  const engine = useStudyEngine();

  const recent = [...sessions].sort((a, b) => b.startedAt - a.startedAt).slice(0, 5);
  const resistance = resistanceCopy(10);

  const queues: Array<{
    to: string;
    icon: IconName;
    label: string;
    count: number;
    hint: string;
    tone: 'danger' | 'accent' | 'neutral';
  }> = [
    {
      to: '/study/revision',
      icon: 'refresh',
      label: 'Revision',
      count: engine.dueRevisions,
      hint: engine.overdueRevisions
        ? `${engine.overdueRevisions} overdue`
        : 'Spaced repetition queue',
      tone: engine.overdueRevisions > 0 ? 'danger' : engine.dueRevisions > 0 ? 'accent' : 'neutral',
    },
    {
      to: '/study/flashcards',
      icon: 'cards',
      label: 'Flashcards',
      count: engine.dueFlashcards,
      hint: 'Cards due today',
      tone: engine.dueFlashcards > 0 ? 'accent' : 'neutral',
    },
    {
      to: '/study/questions',
      icon: 'question',
      label: 'Questions',
      count: engine.openMistakes,
      hint: engine.openMistakes ? `${engine.openMistakes} unresolved mistakes` : 'Practise MCQs',
      tone: engine.openMistakes >= 5 ? 'accent' : 'neutral',
    },
  ];

  return (
    <Page>
      <PageHeader
        title="Study"
        subtitle={`${formatMinutes(engine.focusedToday)} focused today of ${formatMinutes(settings.dailyTargetMinutes)}`}
      />

      <NextActionCard
        task={engine.next.task}
        candidate={engine.next.candidate}
        subject={subjects.find((s) => s.id === engine.next.candidate?.subjectId)}
        className="mb-3"
      />

      <div className="mb-6 flex gap-2">
        <Button block size="lg" icon="timer" onClick={() => navigate('/study/start')}>
          Custom session
        </Button>
        <Button
          block
          size="lg"
          variant="quiet"
          onClick={() => navigate('/study/start?minutes=10&emergency=1')}
        >
          I don't feel like studying
        </Button>
      </div>

      <Card className="mb-6 border-line bg-surface-2">
        <p className="text-[0.9rem] font-medium">{resistance.title}</p>
        <p className="mt-1 text-[0.85rem] leading-relaxed text-ink-2">{resistance.body}</p>
      </Card>

      <section className="mb-6">
        <SectionHeader title="Queues" />
        <div className="grid gap-2 sm:grid-cols-3">
          {queues.map((queue) => (
            <button
              key={queue.to}
              type="button"
              onClick={() => navigate(queue.to)}
              className={cn(
                'flex items-center gap-3 rounded-lg border bg-surface p-3.5 text-left transition-colors',
                queue.tone === 'danger'
                  ? 'border-danger/30'
                  : queue.tone === 'accent'
                    ? 'border-accent/30'
                    : 'border-line hover:border-line-strong',
              )}
            >
              <span
                className={cn(
                  'flex h-9 w-9 shrink-0 items-center justify-center rounded-md',
                  queue.tone === 'danger'
                    ? 'bg-danger/12 text-danger'
                    : queue.tone === 'accent'
                      ? 'bg-accent/12 text-accent'
                      : 'bg-surface-2 text-ink-3',
                )}
              >
                <Icon name={queue.icon} size={17} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-baseline gap-2">
                  <span className="text-[0.92rem] font-medium">{queue.label}</span>
                  {queue.count > 0 ? (
                    <span className="tnum text-[0.95rem] font-semibold text-accent">
                      {queue.count}
                    </span>
                  ) : null}
                </span>
                <span className="block truncate text-[0.77rem] text-ink-3">{queue.hint}</span>
              </span>
            </button>
          ))}
        </div>
      </section>

      <section className="mb-6">
        <SectionHeader title="Today" />
        <Card>
          <div className="grid grid-cols-3 gap-3">
            <Stat label="Focused" value={formatMinutes(engine.focusedToday)} />
            <Stat label="Sessions" value={String(engine.sessionsToday)} />
            <Stat
              label="Efficiency"
              value={engine.sessionsToday ? `${Math.round(engine.efficiencyToday * 100)}%` : '—'}
            />
          </div>
        </Card>
      </section>

      <section>
        <SectionHeader title="Recent sessions" />
        {recent.length === 0 ? (
          <Card padded={false}>
            <div className="px-4 py-6 text-center text-[0.86rem] text-ink-3">
              No sessions yet. Your first one starts above.
            </div>
          </Card>
        ) : (
          <Card padded={false} className="divide-y divide-line">
            {recent.map((session) => (
              <Row
                key={session.id}
                onClick={() =>
                  session.chapterId ? navigate(`/library/chapters/${session.chapterId}`) : undefined
                }
                trailing={
                  <span className="tnum shrink-0 text-[0.85rem] font-medium">
                    {formatMinutes(focusedMinutesOf([session]))}
                  </span>
                }
              >
                <span className="min-w-0">
                  <span className="block truncate text-[0.9rem] font-medium">{session.title}</span>
                  <span className="flex flex-wrap gap-x-2 text-[0.77rem] text-ink-3">
                    <span>{formatDateKey(session.date, settings.dateFormat)}</span>
                    <span>· {sessionTypeLabel(session.type)}</span>
                    {session.status === 'abandoned' ? (
                      <Badge tone="warn">Abandoned</Badge>
                    ) : null}
                    {session.emergency ? <Badge tone="info">Emergency</Badge> : null}
                  </span>
                </span>
              </Row>
            ))}
          </Card>
        )}
        <p className="mt-3 px-1 text-[0.8rem] text-ink-3">
          {plural(sessions.length, 'session')} recorded in total.
        </p>
      </section>
    </Page>
  );
}
