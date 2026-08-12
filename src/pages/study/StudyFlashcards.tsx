import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Button,
  Card,
  EmptyState,
  Field,
  ProgressBar,
  Select,
  Sheet,
  Textarea,
  useToast,
} from '@/components/ui/primitives';
import { Icon } from '@/components/ui/Icon';
import { Page, PageHeader } from '@/components/ui/layout';
import { cn } from '@/lib/cn';
import { relativeDay, todayKey } from '@/lib/date';
import { plural } from '@/lib/format';
import { useChapters, useFlashcards, useSubjects } from '@/hooks/useData';
import { deleteFlashcard, putFlashcard, putFlashcards } from '@/db/repo';
import { refreshChapterMastery } from '@/db/actions';
import { CARD_GRADES, buildCardQueue, newFlashcard, reviewFlashcard, type CardGrade } from '@/domain/revision';
import type { Flashcard } from '@/db/types';

/**
 * Flashcards.
 *
 * A plain SM-2 queue: overdue first, then lowest confidence. Cards are created
 * by hand or pasted in bulk as `FRONT | BACK` lines — the same format the AI
 * prompt builder asks an external assistant to produce, so a generated deck
 * imports without editing. No AI is required or involved here.
 */
export default function StudyFlashcards() {
  const toast = useToast();
  const [params] = useSearchParams();
  const cards = useFlashcards();
  const chapters = useChapters();
  const subjects = useSubjects();

  const chapterFilter = params.get('chapter');
  const [queue, setQueue] = useState<Flashcard[]>([]);
  const [index, setIndex] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [reviewing, setReviewing] = useState(false);
  const [showCreate, setShowCreate] = useState(false);
  const [showImport, setShowImport] = useState(false);
  const [reviewed, setReviewed] = useState(0);

  const pool = useMemo(
    () => (chapterFilter ? cards.filter((c) => c.chapterId === chapterFilter) : cards),
    [cards, chapterFilter],
  );
  const due = useMemo(() => buildCardQueue(pool), [pool]);

  const start = () => {
    setQueue(due);
    setIndex(0);
    setRevealed(false);
    setReviewed(0);
    setReviewing(true);
  };

  const current = queue[index];

  const grade = async (value: CardGrade) => {
    if (!current) return;
    const updated = reviewFlashcard(current, value);
    await putFlashcard(updated);
    if (current.chapterId) void refreshChapterMastery(current.chapterId);
    setReviewed((n) => n + 1);
    setRevealed(false);
    // "Again" puts the card back at the end of this sitting rather than losing it.
    if (value === 0) setQueue((q) => [...q.slice(0, index), ...q.slice(index + 1), updated]);
    else setIndex((i) => i + 1);
  };

  useEffect(() => {
    if (reviewing && index >= queue.length && queue.length > 0) {
      setReviewing(false);
      toast.push(`${plural(reviewed, 'card')} reviewed.`, 'ok');
    }
  }, [index, queue.length, reviewing, reviewed, toast]);

  /* --------------------------- review mode --------------------------- */
  if (reviewing && current) {
    return (
      <Page>
        <PageHeader
          back
          title={`${index + 1} of ${queue.length}`}
          actions={
            <Button size="sm" variant="ghost" onClick={() => setReviewing(false)}>
              Stop
            </Button>
          }
        />
        <ProgressBar className="mb-5" value={index / Math.max(1, queue.length)} />

        <Card className="mb-4 min-h-[13rem]">
          <div className="text-[0.7rem] font-semibold uppercase tracking-[0.09em] text-ink-3">
            Question
          </div>
          <p className="mt-2 whitespace-pre-wrap text-[1.1rem] leading-relaxed">{current.front}</p>

          {revealed ? (
            <>
              <div className="mt-5 border-t border-line pt-4 text-[0.7rem] font-semibold uppercase tracking-[0.09em] text-ink-3">
                Answer
              </div>
              <p className="mt-2 whitespace-pre-wrap text-[1rem] leading-relaxed text-ink-2">
                {current.back}
              </p>
            </>
          ) : null}
        </Card>

        {!revealed ? (
          <Button block size="lg" variant="primary" icon="eye" onClick={() => setRevealed(true)}>
            Show answer
          </Button>
        ) : (
          <div className="grid grid-cols-4 gap-2">
            {CARD_GRADES.map((g) => (
              <button
                key={g.value}
                type="button"
                onClick={() => void grade(g.value)}
                className={cn(
                  'rounded-md border px-2 py-3.5 text-[0.85rem] font-medium transition-colors',
                  g.value === 0
                    ? 'border-danger/40 text-danger hover:bg-danger/8'
                    : g.value === 1
                      ? 'border-warn/40 text-warn hover:bg-warn/8'
                      : g.value === 2
                        ? 'border-ok/40 text-ok hover:bg-ok/8'
                        : 'border-info/40 text-info hover:bg-info/8',
                )}
              >
                {g.label}
              </button>
            ))}
          </div>
        )}
      </Page>
    );
  }

  /* --------------------------- browse mode --------------------------- */
  return (
    <Page>
      <PageHeader
        back="/study"
        title="Flashcards"
        subtitle={`${plural(pool.length, 'card')} · ${due.length} due today`}
        actions={
          <Button size="sm" icon="plus" onClick={() => setShowCreate(true)}>
            New
          </Button>
        }
      />

      {due.length > 0 ? (
        <Button block size="lg" variant="primary" icon="play" className="mb-5" onClick={start}>
          Review {plural(due.length, 'card')}
        </Button>
      ) : null}

      {pool.length === 0 ? (
        <Card padded={false} className="mb-5">
          <EmptyState
            icon="cards"
            title="No flashcards yet"
            body="Write them yourself, or paste a deck as FRONT | BACK lines — one card per line."
            action={
              <div className="flex gap-2">
                <Button variant="primary" onClick={() => setShowCreate(true)}>
                  Write a card
                </Button>
                <Button onClick={() => setShowImport(true)}>Paste a deck</Button>
              </div>
            }
          />
        </Card>
      ) : (
        <>
          {due.length === 0 ? (
            <Card className="mb-5">
              <p className="text-[0.9rem] text-ink-2">
                Nothing due today. Next card {relativeDay(
                  [...pool].sort((a, b) => a.dueDate.localeCompare(b.dueDate))[0]?.dueDate ?? todayKey(),
                )}.
              </p>
            </Card>
          ) : null}

          <div className="mb-5 space-y-2">
            {pool.slice(0, 50).map((card) => {
              const chapter = chapters.find((c) => c.id === card.chapterId);
              const subject = subjects.find((s) => s.id === (card.subjectId ?? chapter?.subjectId));
              return (
                <Card key={card.id}>
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="text-[0.92rem] font-medium">{card.front}</p>
                      <p className="mt-1 text-[0.85rem] text-ink-2">{card.back}</p>
                      <div className="mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[0.75rem] text-ink-3">
                        {subject ? <span>{subject.name}</span> : null}
                        {chapter ? <span>· {chapter.name}</span> : null}
                        <span>· due {relativeDay(card.dueDate)}</span>
                        <span>· {card.confidence}% confidence</span>
                      </div>
                    </div>
                    <button
                      type="button"
                      aria-label="Delete card"
                      onClick={() => void deleteFlashcard(card.id)}
                      className="shrink-0 rounded-md p-2 text-ink-3 hover:bg-surface-2 hover:text-danger"
                    >
                      <Icon name="trash" size={15} />
                    </button>
                  </div>
                </Card>
              );
            })}
          </div>

          <Button block variant="ghost" icon="upload" onClick={() => setShowImport(true)}>
            Paste a deck
          </Button>
        </>
      )}

      <CreateCardSheet
        open={showCreate}
        onClose={() => setShowCreate(false)}
        defaultChapterId={chapterFilter ?? ''}
      />
      <ImportDeckSheet
        open={showImport}
        onClose={() => setShowImport(false)}
        defaultChapterId={chapterFilter ?? ''}
      />
    </Page>
  );
}

function ChapterPicker({
  value,
  onChange,
  label = 'Topic',
}: {
  value: string;
  onChange: (v: string) => void;
  label?: string;
}) {
  const subjects = useSubjects();
  const chapters = useChapters();
  return (
    <Field label={label}>
      <Select value={value} onChange={(e) => onChange(e.target.value)}>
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
  );
}

function CreateCardSheet({
  open,
  onClose,
  defaultChapterId,
}: {
  open: boolean;
  onClose: () => void;
  defaultChapterId: string;
}) {
  const chapters = useChapters();
  const [front, setFront] = useState('');
  const [back, setBack] = useState('');
  const [chapterId, setChapterId] = useState(defaultChapterId);

  return (
    <Sheet open={open} onClose={onClose} title="New flashcard" size="sm">
      <Field label="Front" hint="A question or a cue — never a bare term.">
        <Textarea rows={2} value={front} onChange={(e) => setFront(e.target.value)} data-autofocus />
      </Field>
      <Field className="mt-3" label="Back">
        <Textarea rows={3} value={back} onChange={(e) => setBack(e.target.value)} />
      </Field>
      <div className="mt-3">
        <ChapterPicker value={chapterId} onChange={setChapterId} />
      </div>
      <Button
        className="mt-5"
        block
        variant="primary"
        disabled={!front.trim() || !back.trim()}
        onClick={async () => {
          const chapter = chapters.find((c) => c.id === chapterId);
          await putFlashcard(
            newFlashcard({
              front: front.trim(),
              back: back.trim(),
              chapterId: chapterId || undefined,
              subjectId: chapter?.subjectId,
            }),
          );
          setFront('');
          setBack('');
          onClose();
        }}
      >
        Add card
      </Button>
    </Sheet>
  );
}

function ImportDeckSheet({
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
  const [text, setText] = useState('');
  const [chapterId, setChapterId] = useState(defaultChapterId);

  const parsed = useMemo(
    () =>
      text
        .split('\n')
        .map((line) => line.split('|'))
        .filter((parts) => parts.length >= 2 && parts[0].trim() && parts[1].trim())
        .map((parts) => ({ front: parts[0].trim(), back: parts.slice(1).join('|').trim() })),
    [text],
  );

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Paste a deck"
      description="One card per line, in the form FRONT | BACK."
    >
      <div className="mb-3">
        <ChapterPicker value={chapterId} onChange={setChapterId} />
      </div>
      <Textarea
        rows={9}
        className="font-mono text-[0.8rem]"
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder={'What drives GFR? | The net filtration pressure across the glomerulus\nNormal GFR? | About 125 mL/min'}
      />
      <p className="mt-2 text-[0.8rem] text-ink-3">
        {parsed.length ? `${plural(parsed.length, 'card')} detected.` : 'No valid lines yet.'}
      </p>
      <Button
        className="mt-4"
        block
        variant="primary"
        disabled={!parsed.length}
        onClick={async () => {
          const chapter = chapters.find((c) => c.id === chapterId);
          await putFlashcards(
            parsed.map((p) =>
              newFlashcard({
                ...p,
                chapterId: chapterId || undefined,
                subjectId: chapter?.subjectId,
              }),
            ),
          );
          toast.push(`${plural(parsed.length, 'card')} imported.`, 'ok');
          setText('');
          onClose();
        }}
      >
        Import {parsed.length || ''} cards
      </Button>
    </Sheet>
  );
}
