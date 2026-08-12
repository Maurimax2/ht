import { useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  Field,
  Input,
  KeyValue,
  ProgressBar,
  Scale,
  Sheet,
  Stat,
  Tabs,
  Textarea,
  useToast,
} from '@/components/ui/primitives';
import { Icon } from '@/components/ui/Icon';
import { Page, PageHeader } from '@/components/ui/layout';
import { AiPromptSheet } from '@/components/AiPromptSheet';
import { cn } from '@/lib/cn';
import { formatDateKey, relativeDay, timeOfDay } from '@/lib/date';
import { formatMinutes, masteryBand, plural, statusLabel, sessionTypeLabel } from '@/lib/format';
import {
  useAnswers,
  useChapters,
  useFlashcards,
  useNotes,
  useQuestions,
  useResources,
  useRevisions,
  useSessions,
  useSettings,
  useSubjects,
} from '@/hooks/useData';
import { deleteChapter, updateChapter } from '@/db/repo';
import { focusedMinutesOf } from '@/domain/session';
import { computeMastery } from '@/domain/mastery';
import { CHAPTER_STATUSES, type Chapter } from '@/db/types';

type Tab = 'overview' | 'notes' | 'cards' | 'questions' | 'history';

/**
 * A topic.
 *
 * Everything about one study object in one place: where it sits on the
 * timeline, how well it is known and *why the app believes that*, what
 * material is attached, and its full session and revision history.
 *
 * The mastery breakdown is deliberately exposed. A score the student cannot
 * interrogate is a score they will not trust.
 */
export default function ChapterDetail() {
  const { chapterId } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const settings = useSettings();
  const subjects = useSubjects();
  const chapters = useChapters();
  const sessions = useSessions();
  const revisions = useRevisions();
  const questions = useQuestions();
  const answers = useAnswers();
  const flashcards = useFlashcards();
  const notes = useNotes();
  const resources = useResources();

  const [tab, setTab] = useState<Tab>('overview');
  const [showEdit, setShowEdit] = useState(false);
  const [showPrompt, setShowPrompt] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const chapter = chapters.find((c) => c.id === chapterId);
  const subject = chapter ? subjects.find((s) => s.id === chapter.subjectId) : undefined;

  const own = useMemo(
    () => ({
      sessions: sessions.filter((s) => s.chapterId === chapterId),
      revisions: revisions.filter((r) => r.chapterId === chapterId),
      questions: questions.filter((q) => q.chapterId === chapterId),
      flashcards: flashcards.filter((f) => f.chapterId === chapterId),
      notes: notes.filter((n) => n.chapterId === chapterId),
      resources: resources.filter((r) => r.chapterId === chapterId),
      children: chapters.filter((c) => c.parentChapterId === chapterId),
    }),
    [chapterId, sessions, revisions, questions, flashcards, notes, resources, chapters],
  );

  const ownAnswers = useMemo(() => {
    const ids = new Set(own.questions.map((q) => q.id));
    return answers.filter((a) => ids.has(a.questionId));
  }, [answers, own.questions]);

  const focusMinutes = focusedMinutesOf(own.sessions);

  const evidence = useMemo(
    () =>
      chapter
        ? computeMastery({
            chapter,
            sessions: own.sessions,
            answers: ownAnswers,
            revisions: own.revisions,
            focusedMinutes: focusMinutes,
          })
        : null,
    [chapter, own.sessions, ownAnswers, own.revisions, focusMinutes],
  );

  if (!chapter) {
    return (
      <Page>
        <PageHeader back="/library" title="Topic not found" />
        <Card padded={false}>
          <EmptyState
            icon="alert"
            title="This topic no longer exists"
            action={<Button onClick={() => navigate('/library')}>Back to curriculum</Button>}
          />
        </Card>
      </Page>
    );
  }

  const band = masteryBand(chapter.mastery);
  const accuracy = ownAnswers.length
    ? Math.round((ownAnswers.filter((a) => a.correct).length / ownAnswers.length) * 100)
    : null;
  const pendingRevision = own.revisions.find((r) => !r.completedAt);

  const startParams = new URLSearchParams({
    chapter: chapter.id,
    minutes: String(settings.defaultSessionMinutes),
  });

  return (
    <Page>
      <PageHeader
        back={subject ? `/library/subjects/${subject.id}` : '/library'}
        eyebrow={subject?.name}
        title={chapter.name}
        actions={
          <Button size="sm" icon="edit" onClick={() => setShowEdit(true)}>
            Edit
          </Button>
        }
      />

      {/* ------------------------------ headline ------------------------- */}
      <Card className="mb-4">
        <div className="flex items-baseline justify-between gap-3">
          <div>
            <span className="tnum text-[1.9rem] font-semibold leading-none">
              {chapter.mastery}%
            </span>
            <span className="ml-2 text-[0.88rem] text-ink-2">mastery</span>
          </div>
          <Badge tone={band.tone}>{band.label}</Badge>
        </div>
        <ProgressBar
          className="mt-3"
          value={chapter.mastery / 100}
          marker={chapter.targetMastery / 100}
          tone={band.tone === 'danger' ? 'danger' : band.tone === 'warn' ? 'warn' : 'accent'}
        />
        <div className="mt-1.5 flex justify-between text-[0.75rem] text-ink-3">
          <span>{statusLabel(chapter.status)}</span>
          <span>Target {chapter.targetMastery}%</span>
        </div>

        <div className="mt-4 grid grid-cols-3 gap-3 border-t border-line pt-3">
          <Stat label="Study time" value={formatMinutes(focusMinutes)} />
          <Stat
            label="Questions"
            value={String(ownAnswers.length)}
            sub={accuracy === null ? 'none yet' : `${accuracy}% correct`}
          />
          <Stat
            label="Revision"
            value={pendingRevision ? relativeDay(pendingRevision.dueDate) : '—'}
            sub={pendingRevision ? formatDateKey(pendingRevision.dueDate, settings.dateFormat) : 'not scheduled'}
            tone={
              pendingRevision && pendingRevision.dueDate < formatDateKey(new Date().toISOString().slice(0, 10), 'iso')
                ? 'danger'
                : 'neutral'
            }
          />
        </div>
      </Card>

      <div className="mb-5 flex gap-2">
        <Button
          variant="primary"
          size="lg"
          className="flex-1"
          icon="play"
          onClick={() => navigate(`/study/start?${startParams.toString()}`)}
        >
          Start a session
        </Button>
        <Button size="lg" icon="sparkle" onClick={() => setShowPrompt(true)} aria-label="Prepare AI prompt">
          Prompt
        </Button>
      </div>

      <Tabs
        className="mb-4"
        value={tab}
        onChange={setTab}
        options={[
          { value: 'overview' as Tab, label: 'Overview' },
          { value: 'notes' as Tab, label: 'Notes', count: own.notes.length + own.resources.length },
          { value: 'cards' as Tab, label: 'Cards', count: own.flashcards.length },
          { value: 'questions' as Tab, label: 'MCQs', count: own.questions.length },
          { value: 'history' as Tab, label: 'History', count: own.sessions.length },
        ]}
      />

      {/* ------------------------------ overview ------------------------- */}
      {tab === 'overview' ? (
        <div className="space-y-4">
          {chapter.description ? (
            <Card>
              <p className="text-[0.9rem] leading-relaxed text-ink-2">{chapter.description}</p>
            </Card>
          ) : null}

          <Card>
            <h3 className="mb-2 text-[0.72rem] font-semibold uppercase tracking-[0.09em] text-ink-3">
              Timeline
            </h3>
            <KeyValue
              label="Start"
              value={chapter.startDate ? formatDateKey(chapter.startDate, settings.dateFormat, true) : 'Not set'}
            />
            <KeyValue
              label="Target"
              value={
                chapter.targetDate
                  ? `${formatDateKey(chapter.targetDate, settings.dateFormat, true)} · ${relativeDay(chapter.targetDate)}`
                  : 'Not set'
              }
            />
            <KeyValue label="Estimated work" value={`${chapter.estimatedHours}h`} />
            <KeyValue
              label="Remaining"
              value={formatMinutes(Math.max(0, chapter.estimatedHours * 60 - focusMinutes))}
            />
            <Button
              className="mt-2"
              size="sm"
              variant="ghost"
              icon="calendar"
              onClick={() => navigate('/plan/timeline')}
            >
              Adjust on the timeline
            </Button>
          </Card>

          {/* Mastery evidence — the score, explained. */}
          {evidence ? (
            <Card>
              <h3 className="mb-2 text-[0.72rem] font-semibold uppercase tracking-[0.09em] text-ink-3">
                Why this mastery score
              </h3>
              <div className="space-y-2.5">
                {evidence.breakdown.map((part) => (
                  <div key={part.label}>
                    <div className="flex items-baseline justify-between text-[0.83rem]">
                      <span className="text-ink-2">{part.label}</span>
                      <span className="tnum font-medium">
                        {part.value}%
                        <span className="ml-1.5 text-[0.75rem] text-ink-3">
                          ×{part.weight.toFixed(2)}
                        </span>
                      </span>
                    </div>
                    <ProgressBar className="mt-1" value={part.value / 100} height="h-1" tone="neutral" />
                  </div>
                ))}
              </div>
              {evidence.cappedBySelfAssessment ? (
                <p className="mt-3 rounded-md bg-warn/10 px-3 py-2 text-[0.8rem] leading-snug text-ink-2">
                  Capped at 70% — this score comes from self-assessment alone. Answer some questions,
                  complete a revision, or do an active-recall attempt to unlock the range above it.
                </p>
              ) : null}
              {evidence.decay > 0 ? (
                <p className="mt-2 text-[0.8rem] text-ink-3">
                  −{evidence.decay} points from {evidence.evidence.daysSinceStudied} days without study.
                </p>
              ) : null}
            </Card>
          ) : null}

          {own.children.length ? (
            <Card padded={false}>
              <h3 className="px-4 pb-1 pt-3.5 text-[0.72rem] font-semibold uppercase tracking-[0.09em] text-ink-3">
                Contains
              </h3>
              {own.children.map((child) => (
                <button
                  key={child.id}
                  type="button"
                  onClick={() => navigate(`/library/chapters/${child.id}`)}
                  className="flex w-full items-center gap-2 border-t border-line px-4 py-2.5 text-left hover:bg-surface-2"
                >
                  <span className="min-w-0 flex-1 truncate text-[0.88rem]">{child.name}</span>
                  <span className="tnum text-[0.78rem] text-ink-3">{child.mastery}%</span>
                  <Icon name="chevronRight" size={14} className="text-ink-3" />
                </button>
              ))}
            </Card>
          ) : null}

          {chapter.postponeCount > 0 ? (
            <Card className="border-warn/30 bg-warn/6">
              <div className="flex items-start gap-2.5">
                <Icon name="alert" size={16} className="mt-0.5 text-warn" />
                <p className="text-[0.86rem] leading-snug text-ink-2">
                  You've postponed this topic {plural(chapter.postponeCount, 'time')}. The planner
                  raises its priority rather than letting it sink.
                </p>
              </div>
              <Button
                className="mt-3"
                size="sm"
                variant="primary"
                onClick={() => navigate(`/study/start?chapter=${chapter.id}&minutes=10&emergency=1`)}
              >
                Start ten minutes now
              </Button>
            </Card>
          ) : null}

          {chapter.notes ? (
            <Card>
              <h3 className="mb-1.5 text-[0.72rem] font-semibold uppercase tracking-[0.09em] text-ink-3">
                Your notes
              </h3>
              <p className="whitespace-pre-wrap text-[0.88rem] leading-relaxed text-ink-2">
                {chapter.notes}
              </p>
            </Card>
          ) : null}

          <Button
            block
            variant="ghost"
            icon="trash"
            className="text-danger"
            onClick={() => setConfirmDelete(true)}
          >
            Delete topic
          </Button>
        </div>
      ) : null}

      {/* ------------------------------ notes ---------------------------- */}
      {tab === 'notes' ? (
        <div className="space-y-2">
          {own.notes.length === 0 && own.resources.length === 0 ? (
            <Card padded={false}>
              <EmptyState
                icon="note"
                title="No material attached"
                body="Notes and resources linked to this topic appear here."
                action={
                  <Button
                    variant="primary"
                    onClick={() => navigate(`/library/notes?chapter=${chapter.id}&new=1`)}
                  >
                    Write a note
                  </Button>
                }
              />
            </Card>
          ) : (
            <>
              {own.notes.map((note) => (
                <Card
                  key={note.id}
                  interactive
                  className="cursor-pointer"
                  onClick={() => navigate(`/library/notes/${note.id}`)}
                >
                  <div className="flex items-center gap-2">
                    <Icon name="note" size={15} className="shrink-0 text-ink-3" />
                    <span className="min-w-0 flex-1 truncate font-medium">{note.title}</span>
                    <Icon name="chevronRight" size={15} className="text-ink-3" />
                  </div>
                  {note.text ? (
                    <p className="mt-1.5 line-clamp-2 text-[0.83rem] text-ink-3">{note.text}</p>
                  ) : null}
                </Card>
              ))}
              {own.resources.map((resource) => (
                <Card key={resource.id}>
                  <div className="flex items-center gap-2">
                    <Icon name="archive" size={15} className="shrink-0 text-ink-3" />
                    <span className="min-w-0 flex-1 truncate font-medium">{resource.title}</span>
                    <Badge tone="neutral">{resource.type}</Badge>
                  </div>
                </Card>
              ))}
            </>
          )}
        </div>
      ) : null}

      {/* ------------------------------ cards ---------------------------- */}
      {tab === 'cards' ? (
        own.flashcards.length === 0 ? (
          <Card padded={false}>
            <EmptyState
              icon="cards"
              title="No flashcards yet"
              body="Cards linked to this topic show up here and join your review queue."
              action={
                <Button variant="primary" onClick={() => navigate(`/study/flashcards?chapter=${chapter.id}`)}>
                  Create cards
                </Button>
              }
            />
          </Card>
        ) : (
          <div className="space-y-2">
            {own.flashcards.map((card) => (
              <Card key={card.id}>
                <p className="text-[0.9rem] font-medium">{card.front}</p>
                <p className="mt-1 text-[0.85rem] text-ink-2">{card.back}</p>
                <div className="mt-2 flex gap-2 text-[0.75rem] text-ink-3">
                  <span>Due {relativeDay(card.dueDate)}</span>
                  <span>· {card.confidence}% confidence</span>
                </div>
              </Card>
            ))}
          </div>
        )
      ) : null}

      {/* ------------------------------ questions ------------------------ */}
      {tab === 'questions' ? (
        own.questions.length === 0 ? (
          <Card padded={false}>
            <EmptyState
              icon="question"
              title="No questions yet"
              body="MCQs on this topic are the fastest way to lift mastery past the self-assessment ceiling."
              action={
                <Button variant="primary" onClick={() => navigate(`/library/questions?chapter=${chapter.id}`)}>
                  Add questions
                </Button>
              }
            />
          </Card>
        ) : (
          <>
            <Button
              block
              variant="primary"
              className="mb-3"
              icon="play"
              onClick={() => navigate(`/study/questions?chapter=${chapter.id}`)}
            >
              Practise {plural(own.questions.length, 'question')}
            </Button>
            <div className="space-y-2">
              {own.questions.map((q) => (
                <Card key={q.id}>
                  <p className="text-[0.88rem]">{q.stem}</p>
                  <p className="mt-1 text-[0.78rem] text-ink-3">
                    {q.options.length} options · difficulty {q.difficulty}/5
                  </p>
                </Card>
              ))}
            </div>
          </>
        )
      ) : null}

      {/* ------------------------------ history -------------------------- */}
      {tab === 'history' ? (
        <div className="space-y-4">
          <div>
            <h3 className="mb-2 text-[0.72rem] font-semibold uppercase tracking-[0.09em] text-ink-3">
              Study sessions
            </h3>
            {own.sessions.length === 0 ? (
              <Card padded={false}>
                <EmptyState icon="study" title="No sessions yet" />
              </Card>
            ) : (
              <Card padded={false} className="divide-y divide-line">
                {[...own.sessions]
                  .sort((a, b) => b.startedAt - a.startedAt)
                  .map((session) => (
                    <div key={session.id} className="px-3.5 py-2.5">
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="text-[0.86rem] font-medium">
                          {formatDateKey(session.date, settings.dateFormat, true)}
                        </span>
                        <span className="tnum text-[0.86rem]">
                          {formatMinutes(focusedMinutesOf([session]))}
                        </span>
                      </div>
                      <div className="mt-0.5 flex flex-wrap gap-x-2 text-[0.76rem] text-ink-3">
                        <span>{timeOfDay(session.startedAt)}</span>
                        <span>· {sessionTypeLabel(session.type)}</span>
                        {session.completion ? <span>· {session.completion.replace('_', ' ')}</span> : null}
                        {session.masteryRating ? <span>· rated {session.masteryRating}/5</span> : null}
                        {session.status === 'abandoned' ? (
                          <span className="text-warn">· abandoned</span>
                        ) : null}
                      </div>
                    </div>
                  ))}
              </Card>
            )}
          </div>

          <div>
            <h3 className="mb-2 text-[0.72rem] font-semibold uppercase tracking-[0.09em] text-ink-3">
              Revisions
            </h3>
            {own.revisions.length === 0 ? (
              <Card padded={false}>
                <EmptyState icon="refresh" title="No revisions scheduled" />
              </Card>
            ) : (
              <Card padded={false} className="divide-y divide-line">
                {own.revisions.map((revision) => (
                  <div key={revision.id} className="flex items-baseline justify-between px-3.5 py-2.5">
                    <span className="text-[0.86rem]">
                      {formatDateKey(revision.dueDate, settings.dateFormat, true)}
                    </span>
                    <span className="text-[0.8rem] text-ink-3">
                      {revision.completedAt
                        ? `done · ${revision.quality?.replace('_', ' ')}`
                        : `due ${relativeDay(revision.dueDate)}`}
                    </span>
                  </div>
                ))}
              </Card>
            )}
          </div>
        </div>
      ) : null}

      {/* ------------------------------ sheets --------------------------- */}
      <EditChapterSheet
        open={showEdit}
        chapter={chapter}
        onClose={() => setShowEdit(false)}
        onSave={async (patch) => {
          await updateChapter(chapter.id, patch);
          setShowEdit(false);
          toast.push('Saved.', 'neutral');
        }}
      />

      <AiPromptSheet
        open={showPrompt}
        onClose={() => setShowPrompt(false)}
        chapter={chapter}
        subjectName={subject?.name ?? ''}
        notes={own.notes}
      />

      <ConfirmDialog
        open={confirmDelete}
        title={`Delete ${chapter.name}?`}
        body={
          <>
            The topic and its revision schedule are removed. Notes, questions, flashcards and
            resources are <strong>kept</strong> and simply unlinked. This cannot be undone.
          </>
        }
        onCancel={() => setConfirmDelete(false)}
        onConfirm={async () => {
          await deleteChapter(chapter.id);
          toast.push('Topic deleted.', 'neutral');
          navigate(subject ? `/library/subjects/${subject.id}` : '/library');
        }}
      />
    </Page>
  );
}

/* ========================================================================== *
 * Edit
 * ========================================================================== */

function EditChapterSheet({
  open,
  chapter,
  onClose,
  onSave,
}: {
  open: boolean;
  chapter: Chapter;
  onClose: () => void;
  onSave: (patch: Partial<Chapter>) => Promise<void>;
}) {
  const [name, setName] = useState(chapter.name);
  const [description, setDescription] = useState(chapter.description);
  const [hours, setHours] = useState(chapter.estimatedHours);
  const [importance, setImportance] = useState(chapter.importance);
  const [difficulty, setDifficulty] = useState(chapter.difficulty);
  const [target, setTarget] = useState(chapter.targetMastery);
  const [status, setStatus] = useState(chapter.status);
  const [start, setStart] = useState(chapter.startDate ?? '');
  const [targetDate, setTargetDate] = useState(chapter.targetDate ?? '');
  const [notes, setNotes] = useState(chapter.notes);

  return (
    <Sheet open={open} onClose={onClose} title="Edit topic">
      <Field label="Name">
        <Input value={name} onChange={(e) => setName(e.target.value)} />
      </Field>
      <Field className="mt-3" label="Description">
        <Textarea rows={2} value={description} onChange={(e) => setDescription(e.target.value)} />
      </Field>

      <div className="mt-3 grid grid-cols-2 gap-3">
        <Field label="Start">
          <Input type="date" value={start} onChange={(e) => setStart(e.target.value)} />
        </Field>
        <Field label="Target">
          <Input type="date" value={targetDate} onChange={(e) => setTargetDate(e.target.value)} />
        </Field>
      </div>

      <Field className="mt-3" label={`Estimated hours — ${hours}h`}>
        <input
          type="range"
          min={1}
          max={40}
          value={hours}
          onChange={(e) => setHours(Number(e.target.value))}
          className="h-11 w-full accent-[rgb(var(--c-accent))]"
        />
      </Field>

      <Field className="mt-3" label="Importance">
        <Scale value={importance} onChange={setImportance} labels={['Peripheral', 'Decisive']} />
      </Field>
      <Field className="mt-3" label="Difficulty">
        <Scale value={difficulty} onChange={setDifficulty} labels={['Easy', 'Brutal']} />
      </Field>
      <Field className="mt-3" label={`Target mastery — ${target}%`}>
        <input
          type="range"
          min={50}
          max={100}
          step={5}
          value={target}
          onChange={(e) => setTarget(Number(e.target.value))}
          className="h-11 w-full accent-[rgb(var(--c-accent))]"
        />
      </Field>

      <Field
        className="mt-3"
        label="Status"
        hint="Mastery itself is evidence-driven and cannot be set by hand."
      >
        <div className="grid grid-cols-2 gap-1.5">
          {CHAPTER_STATUSES.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setStatus(s)}
              className={cn(
                'rounded-md border px-3 py-2.5 text-[0.82rem] font-medium',
                s === status
                  ? 'border-accent bg-accent text-accent-ink'
                  : 'border-line text-ink-2 hover:border-line-strong',
              )}
            >
              {statusLabel(s)}
            </button>
          ))}
        </div>
      </Field>

      <Field className="mt-3" label="Notes">
        <Textarea rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} />
      </Field>

      <div className="mt-5 flex gap-2">
        <Button block onClick={onClose}>
          Cancel
        </Button>
        <Button
          block
          variant="primary"
          onClick={() =>
            void onSave({
              name: name.trim() || chapter.name,
              description,
              estimatedHours: hours,
              importance,
              difficulty,
              targetMastery: target,
              status,
              startDate: start || undefined,
              targetDate: targetDate || undefined,
              notes,
            })
          }
        >
          Save
        </Button>
      </div>
    </Sheet>
  );
}
