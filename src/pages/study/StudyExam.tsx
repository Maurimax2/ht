import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  ProgressBar,
  Sheet,
  Stat,
} from '@/components/ui/primitives';
import { Icon } from '@/components/ui/Icon';
import { Page, PageHeader } from '@/components/ui/layout';
import { cn } from '@/lib/cn';
import { formatDuration, plural } from '@/lib/format';
import { useChapters, useExamAttempts, useQuestions, useSubjects } from '@/hooks/useData';
import { putExamAttempt, recordAnswer } from '@/db/repo';
import { refreshChapterMastery } from '@/db/actions';
import type { ExamAttempt } from '@/db/types';

/**
 * The exam simulator.
 *
 * A real sitting: a countdown that runs off wall-clock timestamps (so
 * backgrounding cannot buy extra time), free navigation between questions,
 * flagging for review, and a submit that is confirmed. Nothing is written to
 * the answer history until submission, so an abandoned mock does not pollute
 * the mastery model.
 */
export default function StudyExam() {
  const { attemptId } = useParams();
  const attempts = useExamAttempts();
  const questions = useQuestions();
  const chapters = useChapters();
  const subjects = useSubjects();

  const attempt = attempts.find((a) => a.id === attemptId);
  const [index, setIndex] = useState(0);
  const [responses, setResponses] = useState<Record<string, number[]>>({});
  const [flagged, setFlagged] = useState<string[]>([]);
  const [showGrid, setShowGrid] = useState(false);
  const [confirmSubmit, setConfirmSubmit] = useState(false);
  const [now, setNow] = useState(Date.now());
  const [questionEnteredAt, setQuestionEnteredAt] = useState(Date.now());
  const [timePerQuestion, setTimePerQuestion] = useState<Record<string, number>>({});

  /* The tick only forces a re-render; the remaining time is always derived. */
  useEffect(() => {
    if (!attempt || attempt.submitted) return;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [attempt?.id, attempt?.submitted]);

  useEffect(() => {
    if (attempt && !attempt.submitted) {
      setResponses(attempt.responses);
      setFlagged(attempt.flagged);
    }
  }, [attempt?.id]);

  const examQuestions = useMemo(
    () => (attempt ? attempt.questionIds.map((id) => questions.find((q) => q.id === id)!).filter(Boolean) : []),
    [attempt, questions],
  );

  const deadline = attempt ? attempt.startedAt + attempt.durationMinutes * 60_000 : 0;
  const remainingMs = attempt ? Math.max(0, deadline - now) : 0;
  const expired = !!attempt && remainingMs === 0 && !attempt.submitted;

  /**
   * Grading is a `useCallback` declared *before* any conditional return.
   *
   * The auto-submit effect below must run on every render, including the first
   * one where `attempt` is still loading. Declaring a hook after an early
   * return changes the hook count between renders, which React rejects — and
   * it did: this crashed the exam screen the moment the attempt resolved.
   */
  const grade = useCallback(async () => {
    if (!attempt) return;

    // Bank the time spent on the question currently on screen. Without this,
    // whichever question you submit from is recorded as taking zero seconds,
    // which skews the average downward on every single attempt.
    const current = examQuestions[index];
    const timings = { ...timePerQuestion };
    if (current) {
      timings[current.id] = (timings[current.id] ?? 0) + (Date.now() - questionEnteredAt);
    }

    let score = 0;
    for (const question of examQuestions) {
      const selected = responses[question.id] ?? [];
      const isCorrect =
        selected.length === question.correct.length &&
        selected.every((i) => question.correct.includes(i));
      if (isCorrect) score += 1;
      // Answers only enter the permanent record on submission.
      await recordAnswer(
        {
          questionId: question.id,
          selected,
          correct: isCorrect,
          timeMs: timings[question.id] ?? 0,
          attemptId: attempt.id,
        },
        question,
      );
    }
    const touched = new Set(examQuestions.map((q) => q.chapterId).filter(Boolean) as string[]);
    for (const id of touched) void refreshChapterMastery(id);

    await putExamAttempt({
      ...attempt,
      responses,
      flagged,
      timePerQuestion: timings,
      endedAt: Date.now(),
      submitted: true,
      score,
      total: examQuestions.length,
    });
    setConfirmSubmit(false);
  }, [attempt, examQuestions, responses, flagged, timePerQuestion, index, questionEnteredAt]);

  /* Time up: submit whatever has been answered. */
  useEffect(() => {
    if (expired) void grade();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [expired]);

  if (!attempt) {
    return (
      <Page>
        <PageHeader back="/library/exams" title="Exam not found" />
      </Page>
    );
  }

  /* ------------------------------ results --------------------------- */
  if (attempt.submitted) {
    return <ExamResults attempt={attempt} questions={examQuestions} chapters={chapters} subjects={subjects} />;
  }

  const question = examQuestions[index];
  if (!question) {
    return (
      <Page>
        <PageHeader back="/library/exams" title="No questions in this exam" />
      </Page>
    );
  }

  const isMulti = question.correct.length > 1;
  const selected = responses[question.id] ?? [];
  const answeredCount = Object.values(responses).filter((r) => r.length).length;

  const goTo = (nextIndex: number) => {
    const spent = Date.now() - questionEnteredAt;
    setTimePerQuestion((prev) => ({
      ...prev,
      [question.id]: (prev[question.id] ?? 0) + spent,
    }));
    setQuestionEnteredAt(Date.now());
    setIndex(nextIndex);
    setShowGrid(false);
  };

  return (
    <div className="min-h-dvh bg-bg pb-28">
      <header className="sticky top-0 z-20 border-b border-line bg-surface/95 px-4 py-3 backdrop-blur-md">
        <div className="mx-auto flex max-w-3xl items-center gap-3">
          <span className="text-[0.85rem] font-medium">
            {index + 1}
            <span className="text-ink-3">/{examQuestions.length}</span>
          </span>
          <ProgressBar
            className="flex-1"
            value={answeredCount / examQuestions.length}
            height="h-1.5"
          />
          <span
            className={cn(
              'tnum text-[0.95rem] font-semibold',
              remainingMs < 5 * 60_000 ? 'text-danger' : 'text-ink',
            )}
          >
            {formatDuration(remainingMs)}
          </span>
        </div>
      </header>

      <div className="mx-auto w-full max-w-3xl px-4 pt-5 sm:px-6">
        <Card className="mb-4">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-[0.72rem] font-semibold uppercase tracking-[0.09em] text-ink-3">
              Question {index + 1}
            </span>
            <button
              type="button"
              onClick={() =>
                setFlagged((prev) =>
                  prev.includes(question.id)
                    ? prev.filter((id) => id !== question.id)
                    : [...prev, question.id],
                )
              }
              className={cn(
                'flex items-center gap-1.5 rounded-sm px-2 py-1 text-[0.78rem] font-medium',
                flagged.includes(question.id) ? 'bg-warn/14 text-warn' : 'text-ink-3 hover:bg-surface-2',
              )}
            >
              <Icon name="flag" size={13} />
              {flagged.includes(question.id) ? 'Flagged' : 'Flag'}
            </button>
          </div>
          <p className="text-[1rem] leading-relaxed">{question.stem}</p>
          {isMulti ? (
            <Badge className="mt-2" tone="info">
              Select all that apply
            </Badge>
          ) : null}
        </Card>

        <div className="space-y-2">
          {question.options.map((option, i) => {
            const isSelected = selected.includes(i);
            return (
              <button
                key={i}
                type="button"
                onClick={() =>
                  setResponses((prev) => ({
                    ...prev,
                    [question.id]: isMulti
                      ? isSelected
                        ? selected.filter((x) => x !== i)
                        : [...selected, i]
                      : [i],
                  }))
                }
                className={cn(
                  'flex w-full items-start gap-3 rounded-md border p-3.5 text-left transition-colors',
                  isSelected ? 'border-accent bg-accent-soft' : 'border-line hover:border-line-strong',
                )}
              >
                <span
                  className={cn(
                    'flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-[0.78rem] font-semibold',
                    isSelected ? 'border-accent bg-accent text-accent-ink' : 'border-line-strong text-ink-3',
                  )}
                >
                  {String.fromCharCode(65 + i)}
                </span>
                <span className="text-[0.9rem] leading-snug">{option}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="fixed inset-x-0 bottom-0 border-t border-line bg-surface/95 px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur-md">
        <div className="mx-auto flex max-w-3xl gap-2">
          <Button icon="chevronLeft" disabled={index === 0} onClick={() => goTo(index - 1)}>
            Back
          </Button>
          <Button variant="ghost" icon="grid" onClick={() => setShowGrid(true)}>
            {answeredCount}/{examQuestions.length}
          </Button>
          <div className="flex-1" />
          {index + 1 < examQuestions.length ? (
            <Button variant="primary" iconRight="chevronRight" onClick={() => goTo(index + 1)}>
              Next
            </Button>
          ) : (
            <Button variant="primary" icon="check" onClick={() => setConfirmSubmit(true)}>
              Submit
            </Button>
          )}
        </div>
      </div>

      <Sheet open={showGrid} onClose={() => setShowGrid(false)} title="Questions" size="sm">
        <div className="grid grid-cols-6 gap-2">
          {examQuestions.map((q, i) => {
            const answered = (responses[q.id] ?? []).length > 0;
            const isFlagged = flagged.includes(q.id);
            return (
              <button
                key={q.id}
                type="button"
                onClick={() => goTo(i)}
                className={cn(
                  'relative flex aspect-square items-center justify-center rounded-md border text-[0.82rem] font-medium',
                  i === index && 'ring-2 ring-accent',
                  answered ? 'border-accent bg-accent-soft text-accent' : 'border-line text-ink-3',
                )}
              >
                {i + 1}
                {isFlagged ? (
                  <span className="absolute right-0.5 top-0.5 h-1.5 w-1.5 rounded-full bg-warn" />
                ) : null}
              </button>
            );
          })}
        </div>
        <Button className="mt-4" block variant="primary" onClick={() => setConfirmSubmit(true)}>
          Submit exam
        </Button>
      </Sheet>

      <ConfirmDialog
        open={confirmSubmit}
        title="Submit this exam?"
        body={
          <>
            {answeredCount} of {examQuestions.length} answered
            {flagged.length ? `, ${plural(flagged.length, 'question')} still flagged` : ''}. Your
            answers will be graded and added to your question history.
          </>
        }
        confirmLabel="Submit"
        destructive={false}
        onCancel={() => setConfirmSubmit(false)}
        onConfirm={() => void grade()}
      />
    </div>
  );
}

/* ========================================================================== *
 * Results
 * ========================================================================== */

function ExamResults({
  attempt,
  questions,
  chapters,
  subjects,
}: {
  attempt: ExamAttempt;
  questions: ReturnType<typeof useQuestions>;
  chapters: ReturnType<typeof useChapters>;
  subjects: ReturnType<typeof useSubjects>;
}) {
  const navigate = useNavigate();
  const [review, setReview] = useState(false);

  const accuracy = attempt.total ? Math.round((attempt.score / attempt.total) * 100) : 0;
  const totalTime = Object.values(attempt.timePerQuestion).reduce((s, v) => s + v, 0);
  const avgTime = attempt.total ? totalTime / attempt.total : 0;

  const byChapter = useMemo(() => {
    const map = new Map<string, { correct: number; total: number }>();
    for (const question of questions) {
      if (!question.chapterId) continue;
      const selected = attempt.responses[question.id] ?? [];
      const isCorrect =
        selected.length === question.correct.length &&
        selected.every((i) => question.correct.includes(i));
      const entry = map.get(question.chapterId) ?? { correct: 0, total: 0 };
      entry.total += 1;
      if (isCorrect) entry.correct += 1;
      map.set(question.chapterId, entry);
    }
    return [...map.entries()]
      .map(([id, v]) => ({
        chapter: chapters.find((c) => c.id === id),
        ratio: v.correct / v.total,
        ...v,
      }))
      .filter((r) => r.chapter)
      .sort((a, b) => a.ratio - b.ratio);
  }, [attempt, questions, chapters]);

  const incorrect = questions.filter((q) => {
    const selected = attempt.responses[q.id] ?? [];
    return !(selected.length === q.correct.length && selected.every((i) => q.correct.includes(i)));
  });

  if (review) {
    return (
      <Page>
        <PageHeader back title="Review" subtitle={`${incorrect.length} to look at`} actions={
          <Button size="sm" onClick={() => setReview(false)}>Summary</Button>
        } />
        <div className="space-y-3">
          {questions.map((question, i) => {
            const selected = attempt.responses[question.id] ?? [];
            const isCorrect =
              selected.length === question.correct.length &&
              selected.every((x) => question.correct.includes(x));
            return (
              <Card key={question.id}>
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-[0.75rem] font-semibold uppercase tracking-[0.07em] text-ink-3">
                    Question {i + 1}
                  </span>
                  <Badge tone={isCorrect ? 'ok' : 'danger'}>{isCorrect ? 'Correct' : 'Wrong'}</Badge>
                </div>
                <p className="text-[0.94rem] leading-relaxed">{question.stem}</p>
                <ul className="mt-3 space-y-1.5">
                  {question.options.map((option, oi) => (
                    <li
                      key={oi}
                      className={cn(
                        'rounded-sm px-2.5 py-1.5 text-[0.85rem]',
                        question.correct.includes(oi)
                          ? 'bg-ok/10 text-ok'
                          : selected.includes(oi)
                            ? 'bg-danger/10 text-danger'
                            : 'text-ink-3',
                      )}
                    >
                      {String.fromCharCode(65 + oi)}. {option}
                    </li>
                  ))}
                </ul>
                {question.explanation ? (
                  <p className="mt-3 border-t border-line pt-2.5 text-[0.85rem] leading-relaxed text-ink-2">
                    {question.explanation}
                  </p>
                ) : null}
              </Card>
            );
          })}
        </div>
      </Page>
    );
  }

  return (
    <Page>
      <PageHeader back="/library/exams" eyebrow="Exam complete" title={attempt.name} />

      <Card className="mb-4">
        <div className="text-center">
          <div className="tnum text-[3rem] font-semibold leading-none">{accuracy}%</div>
          <p className="mt-2 text-[0.9rem] text-ink-2">
            {attempt.score} of {attempt.total} correct
          </p>
        </div>
        <ProgressBar
          className="mt-4"
          value={accuracy / 100}
          tone={accuracy >= 75 ? 'ok' : accuracy >= 55 ? 'warn' : 'danger'}
        />
        <div className="mt-4 grid grid-cols-3 gap-3 border-t border-line pt-3">
          <Stat label="Score" value={`${attempt.score}/${attempt.total}`} />
          <Stat label="Avg / question" value={formatDuration(avgTime)} />
          <Stat label="Flagged" value={String(attempt.flagged.length)} />
        </div>
      </Card>

      {byChapter.length ? (
        <Card className="mb-4">
          <h3 className="mb-3 text-[0.72rem] font-semibold uppercase tracking-[0.09em] text-ink-3">
            By topic
          </h3>
          <div className="space-y-3">
            {byChapter.map((row) => {
              const subject = subjects.find((s) => s.id === row.chapter!.subjectId);
              return (
                <div key={row.chapter!.id}>
                  <div className="flex items-baseline justify-between text-[0.85rem]">
                    <span className="flex min-w-0 items-center gap-2">
                      <span
                        className="h-2 w-2 shrink-0 rounded-full"
                        style={{ backgroundColor: subject?.color }}
                      />
                      <span className="truncate">{row.chapter!.name}</span>
                    </span>
                    <span className="tnum shrink-0 font-medium">
                      {row.correct}/{row.total}
                    </span>
                  </div>
                  <ProgressBar
                    className="mt-1"
                    value={row.ratio}
                    height="h-1"
                    tone={row.ratio >= 0.75 ? 'ok' : row.ratio >= 0.5 ? 'warn' : 'danger'}
                  />
                </div>
              );
            })}
          </div>
          <p className="mt-3 text-[0.82rem] text-ink-2">
            Weakest: <strong className="text-ink">{byChapter[0].chapter!.name}</strong>
            {byChapter.length > 1 ? (
              <>
                {' '}· Strongest:{' '}
                <strong className="text-ink">{byChapter[byChapter.length - 1].chapter!.name}</strong>
              </>
            ) : null}
          </p>
        </Card>
      ) : null}

      <div className="flex gap-2">
        <Button block onClick={() => navigate('/library/exams')}>
          Done
        </Button>
        <Button block variant="primary" icon="eye" onClick={() => setReview(true)}>
          Review answers
        </Button>
      </div>

      {incorrect.length ? (
        <Button
          className="mt-3"
          block
          variant="ghost"
          icon="alert"
          onClick={() => navigate('/library/mistakes')}
        >
          {plural(incorrect.length, 'question')} added to your mistake bank
        </Button>
      ) : null}
    </Page>
  );
}
