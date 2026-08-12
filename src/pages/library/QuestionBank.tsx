import { useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  Field,
  Input,
  Scale,
  Select,
  Sheet,
  Textarea,
  useToast,
} from '@/components/ui/primitives';
import { Icon } from '@/components/ui/Icon';
import { Page, PageHeader } from '@/components/ui/layout';
import { cn } from '@/lib/cn';
import { plural } from '@/lib/format';
import { newId } from '@/lib/id';
import { useAnswers, useChapters, useQuestions, useSubjects } from '@/hooks/useData';
import { deleteQuestion, putQuestion, putQuestions } from '@/db/repo';
import type { Question } from '@/db/types';

/** The question bank: author, import, filter and manage MCQs. */
export default function QuestionBank() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const questions = useQuestions();
  const chapters = useChapters();
  const subjects = useSubjects();
  const answers = useAnswers();

  const [query, setQuery] = useState('');
  const [subjectId, setSubjectId] = useState(params.get('subject') ?? '');
  const [chapterId, setChapterId] = useState(params.get('chapter') ?? '');
  const [editing, setEditing] = useState<Question | null>(null);
  const [creating, setCreating] = useState(false);
  const [importing, setImporting] = useState(false);
  const [deleting, setDeleting] = useState<Question | null>(null);

  const stats = useMemo(() => {
    const map = new Map<string, { total: number; correct: number }>();
    for (const a of answers) {
      const e = map.get(a.questionId) ?? { total: 0, correct: 0 };
      e.total += 1;
      if (a.correct) e.correct += 1;
      map.set(a.questionId, e);
    }
    return map;
  }, [answers]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return questions.filter((question) => {
      if (chapterId && question.chapterId !== chapterId) return false;
      if (subjectId && question.subjectId !== subjectId) return false;
      if (!q) return true;
      return (
        question.stem.toLowerCase().includes(q) ||
        question.options.some((o) => o.toLowerCase().includes(q)) ||
        question.tags.some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [questions, query, subjectId, chapterId]);

  return (
    <Page>
      <PageHeader
        back="/library"
        title="Question bank"
        subtitle={plural(questions.length, 'question')}
        actions={
          <Button size="sm" icon="plus" onClick={() => setCreating(true)}>
            New
          </Button>
        }
      />

      <div className="mb-4 space-y-2">
        <div className="relative">
          <Icon
            name="search"
            size={16}
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-3"
          />
          <Input
            className="pl-9"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search questions"
          />
        </div>
        <div className="grid grid-cols-2 gap-2">
          <Select
            value={subjectId}
            onChange={(e) => {
              setSubjectId(e.target.value);
              setChapterId('');
            }}
          >
            <option value="">All subjects</option>
            {subjects.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} · S{s.semester}
              </option>
            ))}
          </Select>
          <Select value={chapterId} onChange={(e) => setChapterId(e.target.value)}>
            <option value="">All topics</option>
            {chapters
              .filter((c) => c.kind !== 'section' && (!subjectId || c.subjectId === subjectId))
              .map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
          </Select>
        </div>
      </div>

      {questions.length > 0 ? (
        <Button
          block
          variant="primary"
          icon="play"
          className="mb-4"
          onClick={() => navigate(`/study/questions${chapterId ? `?chapter=${chapterId}` : ''}`)}
        >
          Practise these
        </Button>
      ) : null}

      {filtered.length === 0 ? (
        <Card padded={false} className="mb-4">
          <EmptyState
            icon="question"
            title={questions.length ? 'Nothing matches' : 'No questions yet'}
            body={
              questions.length
                ? 'Try a different search or clear the filters.'
                : 'Write questions yourself, or paste a batch. Question accuracy is the strongest evidence in the mastery model.'
            }
            action={
              questions.length ? undefined : (
                <div className="flex gap-2">
                  <Button variant="primary" onClick={() => setCreating(true)}>
                    Write one
                  </Button>
                  <Button onClick={() => setImporting(true)}>Paste a batch</Button>
                </div>
              )
            }
          />
        </Card>
      ) : (
        <div className="mb-4 space-y-2">
          {filtered.map((question) => {
            const chapter = chapters.find((c) => c.id === question.chapterId);
            const subject = subjects.find((s) => s.id === (question.subjectId ?? chapter?.subjectId));
            const stat = stats.get(question.id);
            return (
              <Card key={question.id}>
                <div className="flex items-start gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="text-[0.92rem] leading-snug">{question.stem}</p>
                    <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[0.74rem] text-ink-3">
                      {subject ? (
                        <span className="flex items-center gap-1">
                          <span
                            className="h-1.5 w-1.5 rounded-full"
                            style={{ backgroundColor: subject.color }}
                          />
                          {subject.name}
                        </span>
                      ) : null}
                      {chapter ? <span>· {chapter.name}</span> : null}
                      <span>· {question.options.length} options</span>
                      <span>· difficulty {question.difficulty}/5</span>
                      {stat ? (
                        <Badge tone={stat.correct / stat.total >= 0.7 ? 'ok' : 'warn'}>
                          {Math.round((stat.correct / stat.total) * 100)}% over {stat.total}
                        </Badge>
                      ) : null}
                    </div>
                  </div>
                  <div className="flex shrink-0 gap-0.5">
                    <button
                      type="button"
                      aria-label="Edit question"
                      onClick={() => setEditing(question)}
                      className="rounded-md p-2 text-ink-3 hover:bg-surface-2 hover:text-ink"
                    >
                      <Icon name="edit" size={15} />
                    </button>
                    <button
                      type="button"
                      aria-label="Delete question"
                      onClick={() => setDeleting(question)}
                      className="rounded-md p-2 text-ink-3 hover:bg-surface-2 hover:text-danger"
                    >
                      <Icon name="trash" size={15} />
                    </button>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      <Button block variant="ghost" icon="upload" onClick={() => setImporting(true)}>
        Paste a batch
      </Button>

      <QuestionSheet
        open={creating || !!editing}
        question={editing}
        defaultChapterId={chapterId}
        onClose={() => {
          setCreating(false);
          setEditing(null);
        }}
      />

      <ImportSheet
        open={importing}
        onClose={() => setImporting(false)}
        defaultChapterId={chapterId}
      />

      <ConfirmDialog
        open={!!deleting}
        title="Delete this question?"
        body="Its answer history and any mistake-bank entry are removed too. This cannot be undone."
        onCancel={() => setDeleting(null)}
        onConfirm={async () => {
          if (deleting) await deleteQuestion(deleting.id);
          setDeleting(null);
        }}
      />
    </Page>
  );
}

function QuestionSheet({
  open,
  question,
  defaultChapterId,
  onClose,
}: {
  open: boolean;
  question: Question | null;
  defaultChapterId: string;
  onClose: () => void;
}) {
  const toast = useToast();
  const chapters = useChapters();
  const subjects = useSubjects();

  const [stem, setStem] = useState('');
  const [options, setOptions] = useState<string[]>(['', '', '', '']);
  const [correct, setCorrect] = useState<number[]>([]);
  const [explanation, setExplanation] = useState('');
  const [chapterId, setChapterId] = useState(defaultChapterId);
  const [difficulty, setDifficulty] = useState(3);
  const [loadedId, setLoadedId] = useState<string | null>(null);

  const key = question?.id ?? (open ? 'new' : null);
  if (key !== loadedId) {
    setLoadedId(key);
    setStem(question?.stem ?? '');
    setOptions(question?.options ?? ['', '', '', '']);
    setCorrect(question?.correct ?? []);
    setExplanation(question?.explanation ?? '');
    setChapterId(question?.chapterId ?? defaultChapterId);
    setDifficulty(question?.difficulty ?? 3);
  }

  const valid = stem.trim() && options.filter((o) => o.trim()).length >= 2 && correct.length > 0;

  return (
    <Sheet open={open} onClose={onClose} title={question ? 'Edit question' : 'New question'}>
      <Field label="Stem">
        <Textarea rows={3} value={stem} onChange={(e) => setStem(e.target.value)} data-autofocus />
      </Field>

      <Field className="mt-3" label="Options" hint="Tap the letter to mark the correct answer(s).">
        <div className="space-y-2">
          {options.map((option, i) => (
            <div key={i} className="flex items-center gap-2">
              <button
                type="button"
                aria-label={`Mark option ${String.fromCharCode(65 + i)} correct`}
                onClick={() =>
                  setCorrect((prev) =>
                    prev.includes(i) ? prev.filter((x) => x !== i) : [...prev, i],
                  )
                }
                className={cn(
                  'flex h-10 w-10 shrink-0 items-center justify-center rounded-md border text-[0.85rem] font-semibold',
                  correct.includes(i)
                    ? 'border-ok bg-ok text-white'
                    : 'border-line text-ink-3 hover:border-line-strong',
                )}
              >
                {String.fromCharCode(65 + i)}
              </button>
              <Input
                value={option}
                onChange={(e) =>
                  setOptions((prev) => prev.map((o, oi) => (oi === i ? e.target.value : o)))
                }
                placeholder={`Option ${String.fromCharCode(65 + i)}`}
              />
              {options.length > 2 ? (
                <button
                  type="button"
                  aria-label="Remove option"
                  onClick={() => {
                    setOptions((prev) => prev.filter((_, oi) => oi !== i));
                    setCorrect((prev) => prev.filter((x) => x !== i).map((x) => (x > i ? x - 1 : x)));
                  }}
                  className="shrink-0 rounded-md p-2 text-ink-3 hover:text-danger"
                >
                  <Icon name="x" size={15} />
                </button>
              ) : null}
            </div>
          ))}
        </div>
        {options.length < 6 ? (
          <Button
            className="mt-2"
            size="sm"
            variant="ghost"
            icon="plus"
            onClick={() => setOptions((prev) => [...prev, ''])}
          >
            Add option
          </Button>
        ) : null}
      </Field>

      <Field className="mt-3" label="Explanation">
        <Textarea
          rows={3}
          value={explanation}
          onChange={(e) => setExplanation(e.target.value)}
          placeholder="Why the right answer is right, and why the distractors are wrong."
        />
      </Field>

      <Field className="mt-3" label="Topic">
        <Select value={chapterId} onChange={(e) => setChapterId(e.target.value)}>
          <option value="">Unassigned</option>
          {subjects.map((s) => {
            const own = chapters.filter((c) => c.subjectId === s.id && c.kind !== 'section');
            if (!own.length) return null;
            return (
              <optgroup key={s.id} label={`${s.name} · S${s.semester}`}>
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

      <Field className="mt-3" label="Difficulty">
        <Scale value={difficulty} onChange={setDifficulty} labels={['Easy', 'Very hard']} />
      </Field>

      <Button
        className="mt-5"
        block
        variant="primary"
        disabled={!valid}
        onClick={async () => {
          const chapter = chapters.find((c) => c.id === chapterId);
          const cleaned = options.map((o) => o.trim()).filter(Boolean);
          await putQuestion({
            id: question?.id ?? newId(),
            stem: stem.trim(),
            options: cleaned,
            correct: correct.filter((i) => i < cleaned.length),
            explanation: explanation.trim(),
            chapterId: chapterId || undefined,
            subjectId: chapter?.subjectId,
            difficulty,
            tags: question?.tags ?? [],
            source: question?.source ?? '',
            createdAt: question?.createdAt ?? Date.now(),
            updatedAt: Date.now(),
          });
          toast.push(question ? 'Question updated.' : 'Question added.', 'neutral');
          onClose();
        }}
      >
        {question ? 'Save' : 'Add question'}
      </Button>
    </Sheet>
  );
}

/**
 * Batch import.
 *
 * Format, one question per block, blank line between blocks:
 *   Stem text
 *   *Correct option
 *   Wrong option
 *   > Explanation
 */
function ImportSheet({
  open,
  onClose,
  defaultChapterId,
}: {
  open: boolean;
  onClose: () => void;
  defaultChapterId: string;
}) {
  const toast = useToast();
  const chapters = useChapters();
  const subjects = useSubjects();
  const [text, setText] = useState('');
  const [chapterId, setChapterId] = useState(defaultChapterId);

  const parsed = useMemo(() => {
    const blocks = text.split(/\n\s*\n/).filter((b) => b.trim());
    const out: Array<{ stem: string; options: string[]; correct: number[]; explanation: string }> = [];
    for (const block of blocks) {
      const lines = block.split('\n').map((l) => l.trim()).filter(Boolean);
      if (lines.length < 3) continue;
      const stem = lines[0];
      const options: string[] = [];
      const correct: number[] = [];
      let explanation = '';
      for (const line of lines.slice(1)) {
        if (line.startsWith('>')) {
          explanation = line.slice(1).trim();
        } else if (line.startsWith('*')) {
          correct.push(options.length);
          options.push(line.slice(1).trim());
        } else {
          options.push(line);
        }
      }
      if (options.length >= 2 && correct.length) out.push({ stem, options, correct, explanation });
    }
    return out;
  }, [text]);

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Paste a batch"
      description="One question per block, blank line between blocks. Mark correct options with * and start an explanation with >."
    >
      <Field label="Topic">
        <Select value={chapterId} onChange={(e) => setChapterId(e.target.value)}>
          <option value="">Unassigned</option>
          {subjects.map((s) => {
            const own = chapters.filter((c) => c.subjectId === s.id && c.kind !== 'section');
            if (!own.length) return null;
            return (
              <optgroup key={s.id} label={`${s.name} · S${s.semester}`}>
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

      <Textarea
        className="mt-3 font-mono text-[0.78rem]"
        rows={12}
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder={`Which factor most directly determines GFR?\n*Net filtration pressure\nPlasma sodium\nUrine osmolality\n> GFR is driven by the balance of hydrostatic and oncotic pressures across the glomerular capillary.`}
      />
      <p className="mt-2 text-[0.8rem] text-ink-3">
        {parsed.length ? `${plural(parsed.length, 'question')} detected.` : 'No complete blocks yet.'}
      </p>

      <Button
        className="mt-4"
        block
        variant="primary"
        disabled={!parsed.length}
        onClick={async () => {
          const chapter = chapters.find((c) => c.id === chapterId);
          await putQuestions(
            parsed.map((p) => ({
              id: newId(),
              stem: p.stem,
              options: p.options,
              correct: p.correct,
              explanation: p.explanation,
              chapterId: chapterId || undefined,
              subjectId: chapter?.subjectId,
              difficulty: 3,
              tags: [],
              source: 'Imported',
              createdAt: Date.now(),
              updatedAt: Date.now(),
            })),
          );
          toast.push(`${plural(parsed.length, 'question')} imported.`, 'ok');
          setText('');
          onClose();
        }}
      >
        Import {parsed.length || ''}
      </Button>
    </Sheet>
  );
}
