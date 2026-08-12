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
  ProgressBar,
  Scale,
  SectionHeader,
  Sheet,
  Stat,
  Textarea,
  useToast,
} from '@/components/ui/primitives';
import { Icon } from '@/components/ui/Icon';
import { Page, PageHeader } from '@/components/ui/layout';
import { SubjectCover } from '@/components/SubjectArt';
import { cn } from '@/lib/cn';
import { formatDateKey, relativeDay } from '@/lib/date';
import { formatMinutes, masteryBand, plural, statusLabel } from '@/lib/format';
import {
  useAnswers,
  useChapters,
  useQuestions,
  useResources,
  useNotes,
  useSessions,
  useSettings,
  useSubjects,
} from '@/hooks/useData';
import { createChapter, deleteSubject, updateSubject } from '@/db/repo';
import { makeChapter } from '@/db/defaults';
import { focusByChapter, focusedMinutesOf } from '@/domain/session';
import { isStudiable, subjectMastery, subjectProgress } from '@/domain/mastery';
import { semesterLabel } from '@/db/curriculum';
import type { Chapter } from '@/db/types';

/**
 * A subject.
 *
 * Shows what the student needs to judge it: how far through it they are, how
 * well they actually know it, where the time went, and every topic beneath it.
 * Sections (professor groupings, broad areas) render as expandable containers
 * with their own children rather than pretending to be topics.
 */
export default function SubjectDetail() {
  const { subjectId } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const settings = useSettings();
  const subjects = useSubjects();
  const chapters = useChapters();
  const sessions = useSessions();
  const questions = useQuestions();
  const answers = useAnswers();
  const notes = useNotes();
  const resources = useResources();

  const [showAdd, setShowAdd] = useState<{ parentId?: string } | null>(null);
  const [showEdit, setShowEdit] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const subject = subjects.find((s) => s.id === subjectId);
  const own = useMemo(
    () => chapters.filter((c) => c.subjectId === subjectId),
    [chapters, subjectId],
  );
  const focus = useMemo(() => focusByChapter(sessions), [sessions]);

  const subjectSessions = useMemo(
    () => sessions.filter((s) => s.subjectId === subjectId),
    [sessions, subjectId],
  );
  const subjectQuestions = useMemo(
    () => questions.filter((q) => q.subjectId === subjectId),
    [questions, subjectId],
  );
  const subjectAnswers = useMemo(() => {
    const ids = new Set(subjectQuestions.map((q) => q.id));
    return answers.filter((a) => ids.has(a.questionId));
  }, [answers, subjectQuestions]);

  if (!subject) {
    return (
      <Page>
        <PageHeader back="/library" title="Subject not found" />
        <Card padded={false}>
          <EmptyState
            icon="alert"
            title="This subject no longer exists"
            body="It may have been deleted."
            action={<Button onClick={() => navigate('/library')}>Back to curriculum</Button>}
          />
        </Card>
      </Page>
    );
  }

  const topics = own.filter(isStudiable);
  const roots = own.filter((c) => !c.parentChapterId).sort((a, b) => a.order - b.order);
  const progress = subjectProgress(own);
  const mastery = subjectMastery(own);
  const accuracy = subjectAnswers.length
    ? Math.round((subjectAnswers.filter((a) => a.correct).length / subjectAnswers.length) * 100)
    : null;

  return (
    <Page>
      <PageHeader
        back="/library"
        eyebrow={`${semesterLabel(subject.semester)} · Year ${subject.year}`}
        title={subject.name}
        actions={
          <Button size="sm" icon="edit" onClick={() => setShowEdit(true)}>
            Edit
          </Button>
        }
      />

      <Card padded={false} className="mb-4 overflow-hidden">
        <SubjectCover artKey={subject.artKey} color={subject.color} height="h-28" />
        <div className="p-4">
          <div className="flex items-baseline justify-between">
            <span className="text-[0.78rem] text-ink-3">Progress</span>
            <span className="tnum text-[1.3rem] font-semibold">{progress}%</span>
          </div>
          <ProgressBar className="mt-2" value={progress / 100} />
          <div className="mt-4 grid grid-cols-3 gap-3 border-t border-line pt-3">
            <Stat
              label="Mastery"
              value={`${mastery}%`}
              sub={masteryBand(mastery).label}
              tone={masteryBand(mastery).tone}
            />
            <Stat label="Focused" value={formatMinutes(focusedMinutesOf(subjectSessions))} />
            <Stat
              label="Accuracy"
              value={accuracy === null ? '—' : `${accuracy}%`}
              sub={
                subjectAnswers.length ? `${subjectAnswers.length} answered` : 'No questions yet'
              }
            />
          </div>
        </div>
      </Card>

      {/* ------------------------------ topics --------------------------- */}
      <section className="mb-6">
        <SectionHeader
          title={topics.length ? plural(topics.length, 'topic') : 'Topics'}
          action={
            <Button size="sm" variant="ghost" icon="plus" onClick={() => setShowAdd({})}>
              Add
            </Button>
          }
        />
        {roots.length === 0 ? (
          <Card padded={false}>
            <EmptyState
              icon="book"
              title="No topics yet"
              body="Add the first topic and give it a timeline so the planner can work with it."
              action={
                <Button variant="primary" icon="plus" onClick={() => setShowAdd({})}>
                  Add your first topic
                </Button>
              }
            />
          </Card>
        ) : (
          <div className="space-y-2">
            {roots.map((chapter) => (
              <ChapterRow
                key={chapter.id}
                chapter={chapter}
                children={own.filter((c) => c.parentChapterId === chapter.id)}
                color={subject.color}
                focusMinutes={focus.get(chapter.id) ?? 0}
                dateFormat={settings.dateFormat}
                onAddChild={() => setShowAdd({ parentId: chapter.id })}
              />
            ))}
          </div>
        )}
      </section>

      {/* ------------------------------ material ------------------------- */}
      <section className="mb-6">
        <SectionHeader title="Material" />
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <MaterialTile
            icon="note"
            label="Notes"
            count={notes.filter((n) => n.subjectId === subject.id).length}
            onClick={() => navigate(`/library/notes?subject=${subject.id}`)}
          />
          <MaterialTile
            icon="archive"
            label="Resources"
            count={resources.filter((r) => r.subjectId === subject.id).length}
            onClick={() => navigate(`/library/resources?subject=${subject.id}`)}
          />
          <MaterialTile
            icon="question"
            label="Questions"
            count={subjectQuestions.length}
            onClick={() => navigate(`/library/questions?subject=${subject.id}`)}
          />
          <MaterialTile
            icon="study"
            label="Sessions"
            count={subjectSessions.length}
            onClick={() => navigate('/progress/analytics')}
          />
        </div>
      </section>

      <Button
        block
        variant="ghost"
        icon="trash"
        className="text-danger"
        onClick={() => setConfirmDelete(true)}
      >
        Delete subject
      </Button>

      {/* ------------------------------ sheets --------------------------- */}
      <AddChapterSheet
        open={!!showAdd}
        parentName={own.find((c) => c.id === showAdd?.parentId)?.name}
        onClose={() => setShowAdd(null)}
        onAdd={async (name, hours, kind) => {
          await createChapter(
            makeChapter({
              subjectId: subject.id,
              name,
              kind,
              parentChapterId: showAdd?.parentId,
              estimatedHours: hours,
              importance: subject.importance,
              difficulty: subject.difficulty,
              order: own.length,
            }),
          );
          toast.push(`${name} added.`, 'neutral');
          setShowAdd(null);
        }}
      />

      <EditSubjectSheet
        open={showEdit}
        subject={subject}
        onClose={() => setShowEdit(false)}
        onSave={async (patch) => {
          await updateSubject(subject.id, patch);
          setShowEdit(false);
        }}
      />

      <ConfirmDialog
        open={confirmDelete}
        title={`Delete ${subject.name}?`}
        body={
          <>
            This removes the subject and its {plural(own.length, 'topic')}. Notes, questions,
            flashcards and resources are <strong>kept</strong> — they are only unlinked. This cannot
            be undone.
          </>
        }
        onCancel={() => setConfirmDelete(false)}
        onConfirm={async () => {
          await deleteSubject(subject.id);
          toast.push(`${subject.name} deleted.`, 'neutral');
          navigate('/library');
        }}
      />
    </Page>
  );
}

/* ========================================================================== *
 * Rows & tiles
 * ========================================================================== */

function ChapterRow({
  chapter,
  children,
  color,
  focusMinutes,
  dateFormat,
  onAddChild,
}: {
  chapter: Chapter;
  children: Chapter[];
  color: string;
  focusMinutes: number;
  dateFormat: 'dmy' | 'mdy' | 'iso';
  onAddChild: () => void;
}) {
  const navigate = useNavigate();
  const [open, setOpen] = useState(true);
  const isSection = chapter.kind === 'section';
  const band = masteryBand(chapter.mastery);

  if (isSection) {
    return (
      <Card padded={false} className="overflow-hidden">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="flex w-full items-center gap-2.5 px-3.5 py-3 text-left hover:bg-surface-2"
        >
          <Icon
            name={open ? 'chevronDown' : 'chevronRight'}
            size={16}
            className="shrink-0 text-ink-3"
          />
          <span className="min-w-0 flex-1">
            <span className="block text-[0.95rem] font-medium">{chapter.name}</span>
            <span className="block text-[0.78rem] text-ink-3">
              {chapter.professor ? `${chapter.professor} · ` : ''}
              {children.length ? plural(children.length, 'item') : 'No content yet'}
            </span>
          </span>
          <Badge tone="neutral">Section</Badge>
        </button>
        {open ? (
          <div className="border-t border-line">
            {children.length === 0 ? (
              <p className="px-3.5 py-3 text-[0.83rem] text-ink-3">
                {chapter.description || 'Nothing added yet.'}
              </p>
            ) : (
              children.map((child) => (
                <button
                  key={child.id}
                  type="button"
                  onClick={() => navigate(`/library/chapters/${child.id}`)}
                  className="flex w-full items-center gap-2.5 border-b border-line px-3.5 py-2.5 pl-9 text-left last:border-b-0 hover:bg-surface-2"
                >
                  <span className="min-w-0 flex-1 truncate text-[0.88rem]">{child.name}</span>
                  <span className="tnum shrink-0 text-[0.78rem] text-ink-3">{child.mastery}%</span>
                  <Icon name="chevronRight" size={14} className="shrink-0 text-ink-3" />
                </button>
              ))
            )}
            <button
              type="button"
              onClick={onAddChild}
              className="flex w-full items-center gap-2 px-3.5 py-2.5 pl-9 text-left text-[0.85rem] font-medium text-accent hover:bg-surface-2"
            >
              <Icon name="plus" size={14} />
              Add content
            </button>
          </div>
        ) : null}
      </Card>
    );
  }

  return (
    <Card
      padded={false}
      interactive
      className="cursor-pointer"
      onClick={() => navigate(`/library/chapters/${chapter.id}`)}
    >
      <div className="flex items-center gap-3 p-3.5">
        <span
          className="h-8 w-1 shrink-0 rounded-full"
          style={{ backgroundColor: color, opacity: 0.35 + (chapter.mastery / 100) * 0.65 }}
        />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <h3 className="min-w-0 truncate text-[0.95rem] font-medium">{chapter.name}</h3>
            {chapter.status !== 'not_started' ? (
              <Badge tone={chapter.status === 'mastered' ? 'ok' : 'neutral'}>
                {statusLabel(chapter.status)}
              </Badge>
            ) : null}
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[0.78rem] text-ink-3">
            <span className={band.tone === 'ok' ? 'text-ok' : undefined}>
              {chapter.mastery}% mastery
            </span>
            {focusMinutes > 0 ? <span>· {formatMinutes(focusMinutes)}</span> : null}
            {chapter.targetDate ? (
              <span>· target {formatDateKey(chapter.targetDate, dateFormat)}</span>
            ) : null}
            {chapter.nextRevisionAt ? (
              <span>· revision {relativeDay(chapter.nextRevisionAt)}</span>
            ) : null}
          </div>
          <ProgressBar className="mt-2" value={chapter.mastery / 100} height="h-1" />
        </div>
        <Icon name="chevronRight" size={16} className="shrink-0 text-ink-3" />
      </div>
    </Card>
  );
}

function MaterialTile({
  icon,
  label,
  count,
  onClick,
}: {
  icon: string;
  label: string;
  count: number;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'flex flex-col items-start gap-1.5 rounded-md border border-line bg-surface p-3 text-left',
        'transition-colors hover:border-line-strong hover:bg-surface-2',
      )}
    >
      <Icon name={icon} size={17} className="text-ink-3" />
      <span className="tnum text-[1.15rem] font-semibold leading-none">{count}</span>
      <span className="text-[0.76rem] text-ink-3">{label}</span>
    </button>
  );
}

/* ========================================================================== *
 * Sheets
 * ========================================================================== */

function AddChapterSheet({
  open,
  onClose,
  onAdd,
  parentName,
}: {
  open: boolean;
  onClose: () => void;
  onAdd: (name: string, hours: number, kind: Chapter['kind']) => Promise<void>;
  parentName?: string;
}) {
  const [name, setName] = useState('');
  const [hours, setHours] = useState(6);
  const [kind, setKind] = useState<Chapter['kind']>('topic');

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={parentName ? `Add to ${parentName}` : 'Add a topic'}
      size="sm"
    >
      <Field label="Name">
        <Input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={parentName ? 'e.g. Lecture 1 — Glycolysis' : 'e.g. Renal Physiology'}
          data-autofocus
        />
      </Field>
      <Field className="mt-3" label="Type">
        <div className="grid grid-cols-3 gap-1.5">
          {(
            [
              ['topic', 'Topic'],
              ['lecture', 'Lecture'],
              ['section', 'Section'],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              onClick={() => setKind(value)}
              className={
                kind === value
                  ? 'rounded-md border border-accent bg-accent px-3 py-2.5 text-[0.84rem] font-medium text-accent-ink'
                  : 'rounded-md border border-line px-3 py-2.5 text-[0.84rem] font-medium text-ink-2'
              }
            >
              {label}
            </button>
          ))}
        </div>
      </Field>
      {kind !== 'section' ? (
        <Field className="mt-3" label="Estimated hours" hint="A rough figure is fine — it drives pacing.">
          <div className="flex items-center gap-3">
            <input
              type="range"
              min={1}
              max={40}
              value={hours}
              onChange={(e) => setHours(Number(e.target.value))}
              className="h-11 flex-1 accent-[rgb(var(--c-accent))]"
            />
            <span className="tnum w-12 text-right text-[1rem] font-semibold">{hours}h</span>
          </div>
        </Field>
      ) : null}
      <Button
        className="mt-5"
        block
        variant="primary"
        disabled={!name.trim()}
        onClick={() => {
          void onAdd(name.trim(), hours, kind);
          setName('');
        }}
      >
        Add
      </Button>
    </Sheet>
  );
}

function EditSubjectSheet({
  open,
  subject,
  onClose,
  onSave,
}: {
  open: boolean;
  subject: ReturnType<typeof useSubjects>[number];
  onClose: () => void;
  onSave: (patch: Partial<ReturnType<typeof useSubjects>[number]>) => Promise<void>;
}) {
  const [name, setName] = useState(subject.name);
  const [importance, setImportance] = useState(subject.importance);
  const [difficulty, setDifficulty] = useState(subject.difficulty);
  const [target, setTarget] = useState(subject.targetMastery);
  const [notes, setNotes] = useState(subject.notes);

  return (
    <Sheet open={open} onClose={onClose} title="Edit subject" size="sm">
      <Field label="Name">
        <Input value={name} onChange={(e) => setName(e.target.value)} />
      </Field>
      <Field className="mt-3" label="Importance" hint="How much this weighs on your ranking.">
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
              name: name.trim() || subject.name,
              importance,
              difficulty,
              targetMastery: target,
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
