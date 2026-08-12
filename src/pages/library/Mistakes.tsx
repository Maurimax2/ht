import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Badge,
  Button,
  Card,
  ChipGroup,
  EmptyState,
  useToast,
} from '@/components/ui/primitives';
import { Icon } from '@/components/ui/Icon';
import { Page, PageHeader } from '@/components/ui/layout';
import { cn } from '@/lib/cn';
import { plural } from '@/lib/format';
import { useChapters, useMistakes, useQuestions, useSubjects } from '@/hooks/useData';
import { deleteMistake, updateMistake } from '@/db/repo';

/**
 * The mistake bank.
 *
 * Every wrong answer lands here automatically and leaves automatically when
 * the same question is later answered correctly. Reviewing these is the
 * highest-yield revision the app can offer, because the material is already
 * known to be weak.
 */
export default function Mistakes() {
  const navigate = useNavigate();
  const toast = useToast();
  const mistakes = useMistakes();
  const questions = useQuestions();
  const chapters = useChapters();
  const subjects = useSubjects();

  const [filter, setFilter] = useState<'open' | 'resolved'>('open');
  const [subjectId, setSubjectId] = useState<string>('');

  const questionsById = useMemo(() => new Map(questions.map((q) => [q.id, q])), [questions]);

  const rows = useMemo(
    () =>
      mistakes
        .filter((m) => (filter === 'open' ? !m.resolved : m.resolved))
        .map((m) => {
          const question = questionsById.get(m.questionId);
          const chapter = chapters.find((c) => c.id === (m.chapterId ?? question?.chapterId));
          const subject = subjects.find(
            (s) => s.id === (m.subjectId ?? question?.subjectId ?? chapter?.subjectId),
          );
          return { mistake: m, question, chapter, subject };
        })
        .filter((r) => r.question && (!subjectId || r.subject?.id === subjectId))
        .sort((a, b) => b.mistake.missCount - a.mistake.missCount || b.mistake.lastMissedAt - a.mistake.lastMissedAt),
    [mistakes, questionsById, chapters, subjects, filter, subjectId],
  );

  const openCount = mistakes.filter((m) => !m.resolved).length;

  const bySubject = useMemo(() => {
    const map = new Map<string, number>();
    for (const m of mistakes) {
      if (m.resolved) continue;
      const q = questionsById.get(m.questionId);
      const id = m.subjectId ?? q?.subjectId;
      if (id) map.set(id, (map.get(id) ?? 0) + 1);
    }
    return [...map.entries()]
      .map(([id, count]) => ({ subject: subjects.find((s) => s.id === id), count }))
      .filter((r) => r.subject)
      .sort((a, b) => b.count - a.count);
  }, [mistakes, questionsById, subjects]);

  return (
    <Page>
      <PageHeader
        back="/library"
        title="My mistakes"
        subtitle={openCount ? `${plural(openCount, 'question')} still unresolved` : 'Nothing outstanding'}
      />

      {openCount > 0 ? (
        <Button
          block
          size="lg"
          variant="primary"
          icon="play"
          className="mb-4"
          onClick={() => navigate('/study/questions')}
        >
          Review mistakes
        </Button>
      ) : null}

      {bySubject.length ? (
        <Card className="mb-4">
          <h2 className="mb-2.5 text-[0.72rem] font-semibold uppercase tracking-[0.09em] text-ink-3">
            Where they are
          </h2>
          {bySubject.map((row) => (
            <button
              key={row.subject!.id}
              type="button"
              onClick={() => setSubjectId(subjectId === row.subject!.id ? '' : row.subject!.id)}
              className={cn(
                'flex w-full items-center gap-2.5 rounded-md px-2 py-2 text-left transition-colors',
                subjectId === row.subject!.id ? 'bg-accent-soft' : 'hover:bg-surface-2',
              )}
            >
              <span
                className="h-2.5 w-2.5 shrink-0 rounded-full"
                style={{ backgroundColor: row.subject!.color }}
              />
              <span className="min-w-0 flex-1 truncate text-[0.9rem]">{row.subject!.name}</span>
              <span className="tnum shrink-0 text-[0.9rem] font-semibold">{row.count}</span>
            </button>
          ))}
          <p className="mt-2 text-[0.8rem] text-ink-3">
            You have made {plural(bySubject[0].count, 'mistake')} in {bySubject[0].subject!.name}.
          </p>
        </Card>
      ) : null}

      <ChipGroup
        className="mb-4"
        value={filter}
        onChange={setFilter}
        options={[
          { value: 'open' as const, label: `Open (${openCount})` },
          { value: 'resolved' as const, label: `Resolved (${mistakes.length - openCount})` },
        ]}
      />

      {rows.length === 0 ? (
        <Card padded={false}>
          <EmptyState
            icon={filter === 'open' ? 'check' : 'archive'}
            title={filter === 'open' ? 'No unresolved mistakes' : 'Nothing resolved yet'}
            body={
              filter === 'open'
                ? 'A question leaves this list the moment you answer it correctly.'
                : 'Answer a previously missed question correctly and it moves here.'
            }
          />
        </Card>
      ) : (
        <div className="space-y-2">
          {rows.map(({ mistake, question, chapter, subject }) => (
            <Card key={mistake.id}>
              <div className="mb-2 flex items-start justify-between gap-2">
                <div className="flex min-w-0 flex-wrap items-center gap-1.5 text-[0.74rem] text-ink-3">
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
                </div>
                <Badge tone={mistake.missCount >= 3 ? 'danger' : 'warn'}>
                  ×{mistake.missCount}
                </Badge>
              </div>

              <p className="text-[0.92rem] leading-snug">{question!.stem}</p>

              <details className="mt-2">
                <summary className="cursor-pointer text-[0.82rem] font-medium text-accent">
                  Show the answer
                </summary>
                <ul className="mt-2 space-y-1">
                  {question!.options.map((option, i) => (
                    <li
                      key={i}
                      className={cn(
                        'rounded-sm px-2.5 py-1.5 text-[0.85rem]',
                        question!.correct.includes(i) ? 'bg-ok/10 text-ok' : 'text-ink-3',
                      )}
                    >
                      {String.fromCharCode(65 + i)}. {option}
                    </li>
                  ))}
                </ul>
                {question!.explanation ? (
                  <p className="mt-2 text-[0.85rem] leading-relaxed text-ink-2">
                    {question!.explanation}
                  </p>
                ) : null}
              </details>

              <div className="mt-3 flex gap-2">
                {chapter ? (
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => navigate(`/library/chapters/${chapter.id}`)}
                  >
                    Open topic
                  </Button>
                ) : null}
                <div className="flex-1" />
                {!mistake.resolved ? (
                  <Button
                    size="sm"
                    icon="check"
                    onClick={async () => {
                      await updateMistake(mistake.id, { resolved: true, resolvedAt: Date.now() });
                      toast.push('Marked as resolved.', 'neutral');
                    }}
                  >
                    Resolved
                  </Button>
                ) : null}
                <Button
                  size="sm"
                  variant="ghost"
                  aria-label="Remove from mistake bank"
                  onClick={() => void deleteMistake(mistake.id)}
                >
                  <Icon name="trash" size={15} />
                </Button>
              </div>
            </Card>
          ))}
        </div>
      )}
    </Page>
  );
}
