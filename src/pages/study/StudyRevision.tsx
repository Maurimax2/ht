import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Badge, Button, Card, EmptyState, Sheet, useToast } from '@/components/ui/primitives';
import { Icon } from '@/components/ui/Icon';
import { Page, PageHeader } from '@/components/ui/layout';
import { formatDateKey, relativeDay, todayKey } from '@/lib/date';
import { plural } from '@/lib/format';
import { useChapters, useRevisions, useSettings, useSubjects } from '@/hooks/useData';
import { completeRevision } from '@/db/actions';
import { REVISION_QUALITIES, overdueDays } from '@/domain/revision';
import type { Revision, RevisionQuality } from '@/db/types';

/**
 * The revision queue.
 *
 * Overdue first, because a revision that has slipped is where retention is
 * being lost fastest. Grading a revision reschedules the next one and
 * recomputes the topic's mastery in the same operation, so the queue and the
 * mastery score can never disagree.
 */
export default function StudyRevision() {
  const navigate = useNavigate();
  const toast = useToast();
  const settings = useSettings();
  const subjects = useSubjects();
  const chapters = useChapters();
  const revisions = useRevisions();
  const [grading, setGrading] = useState<Revision | null>(null);

  const today = todayKey();

  const { due, upcoming } = useMemo(() => {
    const pending = revisions.filter((r) => !r.completedAt);
    return {
      due: pending
        .filter((r) => r.dueDate <= today)
        .sort((a, b) => a.dueDate.localeCompare(b.dueDate)),
      upcoming: pending
        .filter((r) => r.dueDate > today)
        .sort((a, b) => a.dueDate.localeCompare(b.dueDate))
        .slice(0, 12),
    };
  }, [revisions, today]);

  const grade = async (revision: Revision, quality: RevisionQuality) => {
    const result = await completeRevision(revision.id, quality);
    setGrading(null);
    if (result) {
      toast.push(`Next revision ${relativeDay(result.nextDate)}.`, 'ok');
    }
  };

  const chapterFor = (r: Revision) => chapters.find((c) => c.id === r.chapterId);

  return (
    <Page>
      <PageHeader
        back="/study"
        title="Revision"
        subtitle={
          due.length
            ? `${plural(due.length, 'topic')} due${
                due.filter((r) => r.dueDate < today).length
                  ? ` · ${due.filter((r) => r.dueDate < today).length} overdue`
                  : ''
              }`
            : 'Nothing due today'
        }
      />

      {due.length === 0 ? (
        <Card padded={false} className="mb-6">
          <EmptyState
            icon="check"
            title="Revision is clear"
            body={
              upcoming.length
                ? `Next one ${relativeDay(upcoming[0].dueDate)}. Use the time for new material instead.`
                : 'Finish a study session and schedule a revision to start building the queue.'
            }
            action={<Button variant="primary" onClick={() => navigate('/study')}>Back to study</Button>}
          />
        </Card>
      ) : (
        <div className="mb-6 space-y-2">
          {due.map((revision) => {
            const chapter = chapterFor(revision);
            if (!chapter) return null;
            const subject = subjects.find((s) => s.id === chapter.subjectId);
            const late = overdueDays(revision, today);
            return (
              <Card key={revision.id}>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="mb-1 flex items-center gap-1.5 text-[0.76rem] font-medium uppercase tracking-[0.05em] text-ink-3">
                      <span
                        className="h-2 w-2 rounded-full"
                        style={{ backgroundColor: subject?.color }}
                      />
                      {subject?.name}
                    </div>
                    <h3 className="text-[1rem] font-semibold">{chapter.name}</h3>
                    <p className="mt-1 text-[0.8rem] text-ink-3">
                      {chapter.mastery}% mastery · interval {revision.intervalDays}d
                    </p>
                  </div>
                  {late > 0 ? (
                    <Badge tone="danger">{plural(late, 'day')} late</Badge>
                  ) : (
                    <Badge tone="accent">Due</Badge>
                  )}
                </div>
                <div className="mt-3 flex gap-2">
                  <Button
                    className="flex-1"
                    variant="primary"
                    icon="check"
                    onClick={() => setGrading(revision)}
                  >
                    Review now
                  </Button>
                  <Button
                    icon="play"
                    onClick={() =>
                      navigate(`/study/start?chapter=${chapter.id}&type=revision&minutes=25`)
                    }
                    aria-label="Start a timed revision session"
                  >
                    Timed
                  </Button>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {upcoming.length ? (
        <section>
          <h2 className="mb-2 text-[0.72rem] font-semibold uppercase tracking-[0.09em] text-ink-3">
            Upcoming
          </h2>
          <Card padded={false} className="divide-y divide-line">
            {upcoming.map((revision) => {
              const chapter = chapterFor(revision);
              if (!chapter) return null;
              return (
                <div key={revision.id} className="flex items-center justify-between gap-3 px-3.5 py-2.5">
                  <span className="min-w-0 flex-1 truncate text-[0.88rem]">{chapter.name}</span>
                  <span className="shrink-0 text-[0.79rem] text-ink-3">
                    {formatDateKey(revision.dueDate, settings.dateFormat)} · {relativeDay(revision.dueDate)}
                  </span>
                </div>
              );
            })}
          </Card>
        </section>
      ) : null}

      <Sheet
        open={!!grading}
        onClose={() => setGrading(null)}
        title={grading ? chapterFor(grading)?.name ?? 'Review' : ''}
        description="Recall it first, then grade yourself honestly. Poor recall resets the interval — that is the point."
        size="sm"
      >
        <div className="space-y-2">
          {REVISION_QUALITIES.map((q) => (
            <button
              key={q.value}
              type="button"
              onClick={() => grading && void grade(grading, q.value)}
              className="flex w-full items-center justify-between gap-3 rounded-md border border-line p-3.5 text-left transition-colors hover:border-line-strong hover:bg-surface-2"
            >
              <span>
                <span className="block text-[0.95rem] font-medium">{q.label}</span>
                <span className="mt-0.5 block text-[0.82rem] text-ink-2">{q.hint}</span>
              </span>
              <Icon name="chevronRight" size={16} className="shrink-0 text-ink-3" />
            </button>
          ))}
        </div>
        <p className="mt-3 flex items-start gap-2 text-[0.78rem] leading-snug text-ink-3">
          <Icon name="info" size={13} className="mt-0.5" />
          Your MCQ accuracy on this topic adjusts the interval too — a confident grade with poor
          question performance will still bring it back sooner.
        </p>
      </Sheet>
    </Page>
  );
}
