import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Badge,
  Button,
  Card,
  Checkbox,
  ConfirmDialog,
  EmptyState,
  Field,
  Input,
  ProgressBar,
  Scale,
  SectionHeader,
  Sheet,
  useToast,
} from '@/components/ui/primitives';
import { Icon } from '@/components/ui/Icon';
import { Page, PageHeader } from '@/components/ui/layout';
import { cn } from '@/lib/cn';
import { addDaysKey, daysBetween, formatDateKey, relativeDay, todayKey, toDateKey } from '@/lib/date';
import { plural } from '@/lib/format';
import { newId } from '@/lib/id';
import {
  useAnswers,
  useChapters,
  useExamAttempts,
  useExams,
  useQuestions,
  useSettings,
  useSubjects,
} from '@/hooks/useData';
import { deleteExam, putExam, putExamAttempt } from '@/db/repo';
import { examReadiness } from '@/domain/roadmap';
import type { Exam } from '@/db/types';

/**
 * Exams.
 *
 * A countdown plus a readiness estimate that is shown *with its components*.
 * The app is explicit that readiness is a weighted average of measurable
 * things, not a prediction — a number presented as more certain than it is
 * would be worse than no number at all.
 */
export default function Exams() {
  const navigate = useNavigate();
  const settings = useSettings();
  const exams = useExams();
  const chapters = useChapters();
  const questions = useQuestions();
  const answers = useAnswers();
  const attempts = useExamAttempts();

  const [editing, setEditing] = useState<Exam | null>(null);
  const [creating, setCreating] = useState(false);
  const [deleting, setDeleting] = useState<Exam | null>(null);
  const [starting, setStarting] = useState<Exam | null>(null);

  const upcoming = exams.filter((e) => e.date >= todayKey());
  const past = exams.filter((e) => e.date < todayKey());

  /** Topics an exam covers, whether named directly or via a whole subject. */
  const scopeChapters = (exam: Exam) =>
    chapters.filter(
      (c) =>
        c.kind !== 'section' &&
        (exam.chapterIds.includes(c.id) || exam.subjectIds.includes(c.subjectId)),
    );

  /**
   * Questions an exam can draw on.
   *
   * A question counts if its topic is in scope **or** its subject is — a
   * question filed under Physiology but not yet assigned to a specific topic
   * still belongs in a Physiology exam. Matching on topic alone silently
   * excluded every unassigned question, which made an imported batch unusable
   * with no explanation.
   */
  const scopeQuestions = (exam: Exam) => {
    const chapterIds = new Set(scopeChapters(exam).map((c) => c.id));
    const subjectIds = new Set(exam.subjectIds);
    return questions.filter(
      (q) =>
        (q.chapterId && chapterIds.has(q.chapterId)) || (q.subjectId && subjectIds.has(q.subjectId)),
    );
  };

  const readinessFor = (exam: Exam) => {
    const scope = scopeChapters(exam);
    const scopedQuestions = scopeQuestions(exam);
    const qIds = new Set(scopedQuestions.map((q) => q.id));
    const scopedAnswers = answers.filter((a) => qIds.has(a.questionId));
    const revised = scope.filter((c) => c.revisionCount > 0).length;

    return examReadiness({
      chapters: scope,
      answersAccuracy: scopedAnswers.length
        ? scopedAnswers.filter((a) => a.correct).length / scopedAnswers.length
        : null,
      answeredCount: scopedAnswers.length,
      revisionCoverage: scope.length ? revised / scope.length : 0,
      examDate: exam.date,
    });
  };

  return (
    <Page>
      <PageHeader
        back="/library"
        title="Exams"
        actions={
          <Button size="sm" icon="plus" onClick={() => setCreating(true)}>
            New
          </Button>
        }
      />

      {exams.length === 0 ? (
        <Card padded={false} className="mb-4">
          <EmptyState
            icon="target"
            title="No exams yet"
            body="Add an exam with its date and scope. The planner starts prioritising covered topics as it approaches."
            action={
              <Button variant="primary" onClick={() => setCreating(true)}>
                Add an exam
              </Button>
            }
          />
        </Card>
      ) : null}

      {upcoming.length ? (
        <section className="mb-6">
          <SectionHeader title="Upcoming" />
          <div className="space-y-3">
            {upcoming.map((exam) => {
              const readiness = readinessFor(exam);
              const days = daysBetween(todayKey(), exam.date);
              return (
                <Card key={exam.id}>
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h3 className="text-[1.05rem] font-semibold">{exam.name}</h3>
                      <p className="mt-0.5 text-[0.82rem] text-ink-3">
                        {formatDateKey(exam.date, settings.dateFormat, true)} · {relativeDay(exam.date)}
                      </p>
                    </div>
                    <div className="shrink-0 text-right">
                      <div
                        className={cn(
                          'tnum text-[1.6rem] font-semibold leading-none',
                          days <= 7 ? 'text-danger' : days <= 21 ? 'text-warn' : 'text-ink',
                        )}
                      >
                        {days}
                      </div>
                      <div className="text-[0.72rem] text-ink-3">days left</div>
                    </div>
                  </div>

                  <div className="mt-4 border-t border-line pt-3">
                    <div className="flex items-baseline justify-between">
                      <span className="text-[0.8rem] text-ink-3">Readiness</span>
                      <span className="tnum text-[1.05rem] font-semibold">{readiness.score}%</span>
                    </div>
                    <ProgressBar
                      className="mt-1.5"
                      value={readiness.score / 100}
                      tone={readiness.score >= 75 ? 'ok' : readiness.score >= 50 ? 'warn' : 'danger'}
                    />
                    <details className="mt-2">
                      <summary className="cursor-pointer text-[0.79rem] text-accent">
                        What this is made of
                      </summary>
                      <div className="mt-2 space-y-1.5">
                        {readiness.components.map((component) => (
                          <div
                            key={component.label}
                            className="flex items-baseline justify-between text-[0.8rem]"
                          >
                            <span className="text-ink-2">
                              {component.label}
                              <span className="ml-1.5 text-[0.72rem] text-ink-3">{component.note}</span>
                            </span>
                            <span className="tnum shrink-0 font-medium">
                              {Math.round(component.value)}%
                            </span>
                          </div>
                        ))}
                      </div>
                      <p className="mt-2 text-[0.76rem] leading-snug text-ink-3">
                        {readiness.explanation}
                      </p>
                    </details>
                  </div>

                  {readiness.chaptersWeak.length ? (
                    <div className="mt-3">
                      <p className="mb-1.5 text-[0.75rem] font-semibold uppercase tracking-[0.07em] text-ink-3">
                        Weakest in scope
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {readiness.chaptersWeak.map((c) => (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() => navigate(`/library/chapters/${c.id}`)}
                            className="rounded-full bg-warn/12 px-2.5 py-1 text-[0.75rem] text-warn"
                          >
                            {c.name} · {c.mastery}%
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : null}

                  <div className="mt-3 flex gap-2">
                    <Button size="sm" variant="primary" icon="play" onClick={() => setStarting(exam)}>
                      Mock exam
                    </Button>
                    <div className="flex-1" />
                    <Button size="sm" variant="ghost" icon="edit" onClick={() => setEditing(exam)} aria-label="Edit exam" />
                    <Button
                      size="sm"
                      variant="ghost"
                      icon="trash"
                      onClick={() => setDeleting(exam)}
                      aria-label="Delete exam"
                    />
                  </div>
                </Card>
              );
            })}
          </div>
        </section>
      ) : null}

      {attempts.length ? (
        <section className="mb-6">
          <SectionHeader title="Past attempts" />
          <Card padded={false} className="divide-y divide-line">
            {attempts.slice(0, 10).map((attempt) => (
              <button
                key={attempt.id}
                type="button"
                onClick={() => navigate(`/study/exam/${attempt.id}`)}
                className="flex w-full items-center gap-3 px-3.5 py-3 text-left hover:bg-surface-2"
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[0.9rem] font-medium">{attempt.name}</span>
                  <span className="text-[0.77rem] text-ink-3">
                    {formatDateKey(attempt.date, settings.dateFormat, true)}
                  </span>
                </span>
                {attempt.submitted ? (
                  <Badge tone={attempt.score / Math.max(1, attempt.total) >= 0.7 ? 'ok' : 'warn'}>
                    {attempt.score}/{attempt.total}
                  </Badge>
                ) : (
                  <Badge tone="neutral">In progress</Badge>
                )}
                <Icon name="chevronRight" size={15} className="shrink-0 text-ink-3" />
              </button>
            ))}
          </Card>
        </section>
      ) : null}

      {past.length ? (
        <section>
          <SectionHeader title="Past exams" />
          <Card padded={false} className="divide-y divide-line">
            {past.map((exam) => (
              <div key={exam.id} className="flex items-center justify-between px-3.5 py-2.5">
                <span className="text-[0.88rem]">{exam.name}</span>
                <span className="text-[0.78rem] text-ink-3">
                  {formatDateKey(exam.date, settings.dateFormat, true)}
                </span>
              </div>
            ))}
          </Card>
        </section>
      ) : null}

      <ExamSheet
        open={creating || !!editing}
        exam={editing}
        onClose={() => {
          setCreating(false);
          setEditing(null);
        }}
      />

      <ConfirmDialog
        open={!!deleting}
        title={`Delete ${deleting?.name}?`}
        body="The exam and its countdown are removed. Past attempts and your answer history are kept."
        onCancel={() => setDeleting(null)}
        onConfirm={async () => {
          if (deleting) await deleteExam(deleting.id);
          setDeleting(null);
        }}
      />

      <Sheet
        open={!!starting}
        onClose={() => setStarting(null)}
        title="Start a mock exam"
        description={
          starting
            ? `${starting.questionCount} questions in ${starting.durationMinutes} minutes, drawn from this exam's scope.`
            : undefined
        }
        size="sm"
      >
        {starting
          ? (() => {
              const pool = scopeQuestions(starting);
              return (
                <>
                  <p className="text-[0.88rem] leading-relaxed text-ink-2">
                    {pool.length
                      ? `${plural(pool.length, 'question')} available in scope.`
                      : 'No questions in this exam’s scope yet — add some to the question bank first.'}
                  </p>
                  <Button
                    className="mt-4"
                    block
                    variant="primary"
                    disabled={!pool.length}
                    onClick={async () => {
                      const picked = [...pool]
                        .sort(() => Math.random() - 0.5)
                        .slice(0, Math.min(starting.questionCount, pool.length));
                      const id = newId();
                      await putExamAttempt({
                        id,
                        examId: starting.id,
                        name: `${starting.name} — mock`,
                        questionIds: picked.map((q) => q.id),
                        responses: {},
                        flagged: [],
                        timePerQuestion: {},
                        startedAt: Date.now(),
                        durationMinutes: starting.durationMinutes,
                        submitted: false,
                        score: 0,
                        total: picked.length,
                        date: toDateKey(Date.now()),
                      });
                      setStarting(null);
                      navigate(`/study/exam/${id}`);
                    }}
                  >
                    Begin
                  </Button>
                  {!pool.length ? (
                    <Button
                      className="mt-2"
                      block
                      variant="ghost"
                      onClick={() => navigate('/library/questions')}
                    >
                      Open the question bank
                    </Button>
                  ) : null}
                </>
              );
            })()
          : null}
      </Sheet>
    </Page>
  );
}

function ExamSheet({
  open,
  exam,
  onClose,
}: {
  open: boolean;
  exam: Exam | null;
  onClose: () => void;
}) {
  const toast = useToast();
  const subjects = useSubjects();
  const chapters = useChapters();

  const [name, setName] = useState('');
  const [date, setDate] = useState('');
  const [importance, setImportance] = useState(4);
  const [duration, setDuration] = useState(90);
  const [count, setCount] = useState(40);
  const [subjectIds, setSubjectIds] = useState<string[]>([]);
  const [chapterIds, setChapterIds] = useState<string[]>([]);
  const [loadedId, setLoadedId] = useState<string | null>(null);

  const key = exam?.id ?? (open ? 'new' : null);
  if (key !== loadedId) {
    setLoadedId(key);
    setName(exam?.name ?? '');
    setDate(exam?.date ?? addDaysKey(todayKey(), 30));
    setImportance(exam?.importance ?? 4);
    setDuration(exam?.durationMinutes ?? 90);
    setCount(exam?.questionCount ?? 40);
    setSubjectIds(exam?.subjectIds ?? []);
    setChapterIds(exam?.chapterIds ?? []);
  }

  return (
    <Sheet open={open} onClose={onClose} title={exam ? 'Edit exam' : 'New exam'}>
      <Field label="Name">
        <Input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="e.g. Semester 1 Physiology"
          data-autofocus
        />
      </Field>
      <Field className="mt-3" label="Date">
        <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
      </Field>
      <Field className="mt-3" label="Importance" hint="Raises how hard the planner pushes its topics.">
        <Scale value={importance} onChange={setImportance} labels={['Minor', 'Decisive']} />
      </Field>

      <div className="mt-3 grid grid-cols-2 gap-3">
        <Field label="Mock duration (min)">
          <Input
            type="number"
            min={5}
            value={duration}
            onChange={(e) => setDuration(Number(e.target.value))}
          />
        </Field>
        <Field label="Mock questions">
          <Input
            type="number"
            min={1}
            value={count}
            onChange={(e) => setCount(Number(e.target.value))}
          />
        </Field>
      </div>

      <details className="mt-3 rounded-md border border-line p-3" open>
        <summary className="cursor-pointer text-[0.88rem] font-medium">
          Scope — subjects ({subjectIds.length})
        </summary>
        <div className="mt-2">
          {subjects.map((s) => (
            <Checkbox
              key={s.id}
              checked={subjectIds.includes(s.id)}
              onChange={(v) =>
                setSubjectIds((prev) => (v ? [...prev, s.id] : prev.filter((id) => id !== s.id)))
              }
              label={`${s.name} · S${s.semester}`}
            />
          ))}
        </div>
      </details>

      <details className="mt-2 rounded-md border border-line p-3">
        <summary className="cursor-pointer text-[0.88rem] font-medium">
          Scope — individual topics ({chapterIds.length})
        </summary>
        <div className="mt-2 max-h-56 overflow-y-auto">
          {chapters
            .filter((c) => c.kind !== 'section')
            .map((c) => (
              <Checkbox
                key={c.id}
                checked={chapterIds.includes(c.id)}
                onChange={(v) =>
                  setChapterIds((prev) => (v ? [...prev, c.id] : prev.filter((id) => id !== c.id)))
                }
                label={c.name}
              />
            ))}
        </div>
      </details>

      <Button
        className="mt-5"
        block
        variant="primary"
        disabled={!name.trim() || !date}
        onClick={async () => {
          await putExam({
            id: exam?.id ?? newId(),
            name: name.trim(),
            kind: 'real',
            date,
            subjectIds,
            chapterIds,
            importance,
            durationMinutes: duration,
            questionCount: count,
            note: exam?.note ?? '',
            archived: false,
            createdAt: exam?.createdAt ?? Date.now(),
            updatedAt: Date.now(),
          });
          toast.push(exam ? 'Exam updated.' : 'Exam added.', 'neutral');
          onClose();
        }}
      >
        {exam ? 'Save' : 'Add exam'}
      </Button>
    </Sheet>
  );
}
