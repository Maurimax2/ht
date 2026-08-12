import { useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Badge,
  Button,
  Card,
  ChipGroup,
  EmptyState,
  ProgressBar,
  Stat,
  useToast,
} from '@/components/ui/primitives';
import { Page, PageHeader } from '@/components/ui/layout';
import { cn } from '@/lib/cn';
import { plural } from '@/lib/format';
import {
  useAnswers,
  useChapters,
  useMistakes,
  useQuestions,
  useSubjects,
} from '@/hooks/useData';
import { recordAnswer } from '@/db/repo';
import { refreshChapterMastery } from '@/db/actions';
import type { Question } from '@/db/types';

type Mode = 'all' | 'chapter' | 'weak' | 'mistakes' | 'unseen';

/**
 * MCQ practice.
 *
 * Answers are written the moment they are given, and each one updates the
 * mistake bank and recomputes the topic's mastery. Question performance is the
 * main objective evidence in the mastery model, which is why this screen is
 * wired straight into it rather than being a standalone quiz toy.
 */
export default function StudyQuestions() {
  const navigate = useNavigate();
  const toast = useToast();
  const [params] = useSearchParams();
  const questions = useQuestions();
  const chapters = useChapters();
  const subjects = useSubjects();
  const answers = useAnswers();
  const mistakes = useMistakes();

  const chapterId = params.get('chapter');
  const [mode, setMode] = useState<Mode>(chapterId ? 'chapter' : 'all');
  const [running, setRunning] = useState(false);
  const [queue, setQueue] = useState<Question[]>([]);
  const [index, setIndex] = useState(0);
  const [selected, setSelected] = useState<number[]>([]);
  const [checked, setChecked] = useState(false);
  const [correctCount, setCorrectCount] = useState(0);
  const [startedAt, setStartedAt] = useState(0);

  const accuracyByChapter = useMemo(() => {
    const map = new Map<string, { total: number; correct: number }>();
    const qById = new Map(questions.map((q) => [q.id, q]));
    for (const a of answers) {
      const q = qById.get(a.questionId);
      if (!q?.chapterId) continue;
      const entry = map.get(q.chapterId) ?? { total: 0, correct: 0 };
      entry.total += 1;
      if (a.correct) entry.correct += 1;
      map.set(q.chapterId, entry);
    }
    return map;
  }, [answers, questions]);

  const pool = useMemo(() => {
    const answered = new Set(answers.map((a) => a.questionId));
    const openMistakes = new Set(mistakes.filter((m) => !m.resolved).map((m) => m.questionId));
    switch (mode) {
      case 'chapter':
        return questions.filter((q) => q.chapterId === chapterId);
      case 'mistakes':
        return questions.filter((q) => openMistakes.has(q.id));
      case 'unseen':
        return questions.filter((q) => !answered.has(q.id));
      case 'weak': {
        const weakChapters = new Set(
          [...accuracyByChapter.entries()]
            .filter(([, v]) => v.total >= 3 && v.correct / v.total < 0.7)
            .map(([id]) => id),
        );
        const weakByMastery = new Set(
          chapters.filter((c) => c.mastery < 60 && c.kind !== 'section').map((c) => c.id),
        );
        return questions.filter(
          (q) => q.chapterId && (weakChapters.has(q.chapterId) || weakByMastery.has(q.chapterId)),
        );
      }
      default:
        return questions;
    }
  }, [mode, questions, chapterId, answers, mistakes, accuracyByChapter, chapters]);

  const start = () => {
    // Shuffle so repeated practice does not memorise the order.
    const shuffled = [...pool].sort(() => Math.random() - 0.5).slice(0, 40);
    if (!shuffled.length) return;
    setQueue(shuffled);
    setIndex(0);
    setSelected([]);
    setChecked(false);
    setCorrectCount(0);
    setStartedAt(Date.now());
    setRunning(true);
  };

  const current = queue[index];
  const isMulti = (current?.correct.length ?? 0) > 1;

  const submit = async () => {
    if (!current || !selected.length) return;
    const isCorrect =
      selected.length === current.correct.length &&
      selected.every((i) => current.correct.includes(i));
    setChecked(true);
    if (isCorrect) setCorrectCount((n) => n + 1);
    await recordAnswer(
      {
        questionId: current.id,
        selected,
        correct: isCorrect,
        timeMs: Date.now() - startedAt,
      },
      current,
    );
    if (current.chapterId) void refreshChapterMastery(current.chapterId);
  };

  const next = () => {
    if (index + 1 >= queue.length) {
      setRunning(false);
      toast.push(`${correctCount}/${queue.length} correct.`, correctCount / queue.length >= 0.7 ? 'ok' : 'warn');
      return;
    }
    setIndex((i) => i + 1);
    setSelected([]);
    setChecked(false);
    setStartedAt(Date.now());
  };

  /* --------------------------- practice mode -------------------------- */
  if (running && current) {
    return (
      <Page>
        <PageHeader
          back
          title={`${index + 1} of ${queue.length}`}
          subtitle={`${correctCount} correct so far`}
          actions={
            <Button size="sm" variant="ghost" onClick={() => setRunning(false)}>
              Stop
            </Button>
          }
        />
        <ProgressBar className="mb-5" value={index / queue.length} />

        <Card className="mb-4">
          <p className="text-[1rem] leading-relaxed">{current.stem}</p>
          {isMulti ? (
            <Badge className="mt-2" tone="info">
              Select all that apply
            </Badge>
          ) : null}
        </Card>

        <div className="mb-4 space-y-2">
          {current.options.map((option, i) => {
            const isSelected = selected.includes(i);
            const isRight = current.correct.includes(i);
            return (
              <button
                key={i}
                type="button"
                disabled={checked}
                onClick={() =>
                  setSelected((prev) =>
                    isMulti
                      ? prev.includes(i)
                        ? prev.filter((x) => x !== i)
                        : [...prev, i]
                      : [i],
                  )
                }
                className={cn(
                  'flex w-full items-start gap-3 rounded-md border p-3.5 text-left transition-colors',
                  checked && isRight && 'border-ok bg-ok/10',
                  checked && isSelected && !isRight && 'border-danger bg-danger/10',
                  !checked && isSelected && 'border-accent bg-accent-soft',
                  !checked && !isSelected && 'border-line hover:border-line-strong',
                  checked && !isRight && !isSelected && 'opacity-60',
                )}
              >
                <span
                  className={cn(
                    'flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-[0.78rem] font-semibold',
                    checked && isRight
                      ? 'border-ok bg-ok text-white'
                      : checked && isSelected
                        ? 'border-danger bg-danger text-white'
                        : isSelected
                          ? 'border-accent bg-accent text-accent-ink'
                          : 'border-line-strong text-ink-3',
                  )}
                >
                  {String.fromCharCode(65 + i)}
                </span>
                <span className="text-[0.9rem] leading-snug">{option}</span>
              </button>
            );
          })}
        </div>

        {checked && current.explanation ? (
          <Card className="mb-4 bg-surface-2">
            <div className="mb-1.5 text-[0.7rem] font-semibold uppercase tracking-[0.09em] text-ink-3">
              Explanation
            </div>
            <p className="text-[0.88rem] leading-relaxed text-ink-2">{current.explanation}</p>
          </Card>
        ) : null}

        {!checked ? (
          <Button block size="lg" variant="primary" disabled={!selected.length} onClick={() => void submit()}>
            Check answer
          </Button>
        ) : (
          <Button block size="lg" variant="primary" iconRight="arrowRight" onClick={next}>
            {index + 1 >= queue.length ? 'Finish' : 'Next question'}
          </Button>
        )}
      </Page>
    );
  }

  /* --------------------------- browse mode ---------------------------- */
  const totalAnswered = answers.length;
  const overallAccuracy = totalAnswered
    ? Math.round((answers.filter((a) => a.correct).length / totalAnswered) * 100)
    : null;

  return (
    <Page>
      <PageHeader
        back="/study"
        title="Questions"
        subtitle={`${plural(questions.length, 'question')} in your bank`}
        actions={
          <Button size="sm" icon="plus" onClick={() => navigate('/library/questions')}>
            Manage
          </Button>
        }
      />

      <Card className="mb-4">
        <div className="grid grid-cols-3 gap-3">
          <Stat label="Answered" value={String(totalAnswered)} />
          <Stat
            label="Accuracy"
            value={overallAccuracy === null ? '—' : `${overallAccuracy}%`}
            tone={overallAccuracy === null ? 'neutral' : overallAccuracy >= 75 ? 'ok' : 'warn'}
          />
          <Stat label="Open mistakes" value={String(mistakes.filter((m) => !m.resolved).length)} />
        </div>
      </Card>

      <ChipGroup
        className="mb-4"
        value={mode}
        onChange={setMode}
        options={[
          { value: 'all' as Mode, label: 'All' },
          { value: 'unseen' as Mode, label: 'Unseen' },
          { value: 'weak' as Mode, label: 'Weak areas' },
          { value: 'mistakes' as Mode, label: 'My mistakes' },
          ...(chapterId ? [{ value: 'chapter' as Mode, label: 'This topic' }] : []),
        ]}
      />

      {pool.length === 0 ? (
        <Card padded={false}>
          <EmptyState
            icon="question"
            title={
              questions.length === 0 ? 'No questions yet' : 'Nothing matches this filter'
            }
            body={
              questions.length === 0
                ? 'Add MCQs to your bank — question accuracy is the strongest evidence in the mastery model.'
                : 'Try another practice mode.'
            }
            action={
              questions.length === 0 ? (
                <Button variant="primary" onClick={() => navigate('/library/questions')}>
                  Add questions
                </Button>
              ) : undefined
            }
          />
        </Card>
      ) : (
        <>
          <Button block size="lg" variant="primary" icon="play" className="mb-4" onClick={start}>
            Practise {plural(Math.min(pool.length, 40), 'question')}
          </Button>
          <Button
            block
            variant="ghost"
            icon="target"
            onClick={() => navigate('/library/exams')}
          >
            Run a timed exam instead
          </Button>
        </>
      )}

      {/* Per-topic accuracy: where the weakness actually is. */}
      {accuracyByChapter.size ? (
        <section className="mt-6">
          <h2 className="mb-2 text-[0.72rem] font-semibold uppercase tracking-[0.09em] text-ink-3">
            Accuracy by topic
          </h2>
          <Card padded={false} className="divide-y divide-line">
            {[...accuracyByChapter.entries()]
              .map(([id, v]) => ({
                chapter: chapters.find((c) => c.id === id),
                ratio: v.correct / v.total,
                total: v.total,
              }))
              .filter((r) => r.chapter)
              .sort((a, b) => a.ratio - b.ratio)
              .map((row) => {
                const subject = subjects.find((s) => s.id === row.chapter!.subjectId);
                return (
                  <button
                    key={row.chapter!.id}
                    type="button"
                    onClick={() => navigate(`/library/chapters/${row.chapter!.id}`)}
                    className="flex w-full items-center gap-3 px-3.5 py-2.5 text-left hover:bg-surface-2"
                  >
                    <span
                      className="h-2.5 w-2.5 shrink-0 rounded-full"
                      style={{ backgroundColor: subject?.color }}
                    />
                    <span className="min-w-0 flex-1 truncate text-[0.88rem]">{row.chapter!.name}</span>
                    <span
                      className={cn(
                        'tnum shrink-0 text-[0.85rem] font-medium',
                        row.ratio < 0.6 ? 'text-danger' : row.ratio < 0.75 ? 'text-warn' : 'text-ok',
                      )}
                    >
                      {Math.round(row.ratio * 100)}%
                    </span>
                    <span className="tnum shrink-0 text-[0.75rem] text-ink-3">/{row.total}</span>
                  </button>
                );
              })}
          </Card>
        </section>
      ) : null}
    </Page>
  );
}
