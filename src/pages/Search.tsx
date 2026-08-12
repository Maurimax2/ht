import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Badge, Card, EmptyState, Input } from '@/components/ui/primitives';
import { Icon, type IconName } from '@/components/ui/Icon';
import { Page, PageHeader } from '@/components/ui/layout';
import { plural, truncate } from '@/lib/format';
import {
  useChapters,
  useClinicalLogs,
  useConcepts,
  useFlashcards,
  useGoals,
  useMistakes,
  useNotes,
  useQuestions,
  useResources,
  useSubjects,
} from '@/hooks/useData';

interface Hit {
  id: string;
  title: string;
  detail: string;
  to: string;
}

interface Group {
  key: string;
  label: string;
  icon: IconName;
  hits: Hit[];
}

/**
 * Global search — the personal medical wiki.
 *
 * One query across every kind of stored knowledge, grouped by kind so the
 * student can see at a glance that "RAAS" appears in two notes, a concept, six
 * questions and three of their own mistakes. Matching is plain substring on
 * the fields that carry meaning; with a single student's data that is both
 * instant and predictable, which beats fuzzy ranking that surprises you.
 */
export default function Search() {
  const navigate = useNavigate();
  const [query, setQuery] = useState('');

  const subjects = useSubjects();
  const chapters = useChapters();
  const notes = useNotes();
  const concepts = useConcepts();
  const questions = useQuestions();
  const flashcards = useFlashcards();
  const resources = useResources();
  const mistakes = useMistakes();
  const goals = useGoals();
  const clinical = useClinicalLogs();

  const groups = useMemo<Group[]>(() => {
    const q = query.trim().toLowerCase();
    if (q.length < 2) return [];

    const has = (...values: Array<string | undefined>) =>
      values.some((v) => v?.toLowerCase().includes(q));

    const subjectName = (id?: string) => subjects.find((s) => s.id === id)?.name ?? '';
    const chapterName = (id?: string) => chapters.find((c) => c.id === id)?.name ?? '';

    const out: Group[] = [
      {
        key: 'subjects',
        label: 'Subjects',
        icon: 'library',
        hits: subjects
          .filter((s) => has(s.name, s.notes))
          .map((s) => ({
            id: s.id,
            title: s.name,
            detail: `Semester ${s.semester}`,
            to: `/library/subjects/${s.id}`,
          })),
      },
      {
        key: 'chapters',
        label: 'Topics',
        icon: 'book',
        hits: chapters
          .filter((c) => has(c.name, c.description, c.notes, ...c.tags))
          .map((c) => ({
            id: c.id,
            title: c.name,
            detail: `${subjectName(c.subjectId)} · ${c.mastery}% mastery`,
            to: `/library/chapters/${c.id}`,
          })),
      },
      {
        key: 'notes',
        label: 'Notes',
        icon: 'note',
        hits: notes
          .filter((n) => has(n.title, n.text, ...n.tags))
          .map((n) => ({
            id: n.id,
            title: n.title,
            detail: truncate(n.text, 90) || subjectName(n.subjectId),
            to: `/library/notes/${n.id}`,
          })),
      },
      {
        key: 'concepts',
        label: 'Concepts',
        icon: 'graph',
        hits: concepts
          .filter((c) => has(c.name, c.description, ...c.tags))
          .map((c) => ({
            id: c.id,
            title: c.name,
            detail: truncate(c.description, 90) || chapterName(c.chapterId),
            to: '/library/concepts',
          })),
      },
      {
        key: 'flashcards',
        label: 'Flashcards',
        icon: 'cards',
        hits: flashcards
          .filter((f) => has(f.front, f.back, ...f.tags))
          .map((f) => ({
            id: f.id,
            title: truncate(f.front, 70),
            detail: truncate(f.back, 80),
            to: '/study/flashcards',
          })),
      },
      {
        key: 'questions',
        label: 'Questions',
        icon: 'question',
        hits: questions
          .filter((x) => has(x.stem, x.explanation, ...x.options, ...x.tags))
          .map((x) => ({
            id: x.id,
            title: truncate(x.stem, 80),
            detail: chapterName(x.chapterId) || subjectName(x.subjectId),
            to: '/library/questions',
          })),
      },
      {
        key: 'mistakes',
        label: 'Mistakes',
        icon: 'alert',
        hits: mistakes
          .filter((m) => {
            const question = questions.find((x) => x.id === m.questionId);
            return question ? has(question.stem, question.explanation) : false;
          })
          .map((m) => {
            const question = questions.find((x) => x.id === m.questionId);
            return {
              id: m.id,
              title: truncate(question?.stem ?? 'Question', 80),
              detail: `Missed ${plural(m.missCount, 'time')}${m.resolved ? ' · resolved' : ''}`,
              to: '/library/mistakes',
            };
          }),
      },
      {
        key: 'resources',
        label: 'Resources',
        icon: 'archive',
        hits: resources
          .filter((r) => has(r.title, r.note, ...r.tags))
          .map((r) => ({
            id: r.id,
            title: r.title,
            detail: `${r.type}${r.subjectId ? ` · ${subjectName(r.subjectId)}` : ''}`,
            to: '/library/resources',
          })),
      },
      {
        key: 'goals',
        label: 'Goals',
        icon: 'target',
        hits: goals
          .filter((g) => has(g.title, g.detail))
          .map((g) => ({
            id: g.id,
            title: g.title,
            detail: `${g.scope} · ${g.periodKey}`,
            to: g.scope === 'week' ? '/plan/week' : g.scope === 'month' ? '/plan/month' : '/plan',
          })),
      },
      {
        key: 'clinical',
        label: 'Clinical logbook',
        icon: 'stethoscope',
        hits: clinical
          .filter((l) =>
            has(l.department, l.location, l.activities, l.reflection, l.notes, ...l.skillsPerformed),
          )
          .map((l) => ({
            id: l.id,
            title: l.department || 'Placement',
            detail: `${l.date} · ${l.hours}h`,
            to: '/library/clinical',
          })),
      },
    ];

    return out.filter((g) => g.hits.length > 0);
  }, [query, subjects, chapters, notes, concepts, flashcards, questions, mistakes, resources, goals, clinical]);

  const total = groups.reduce((sum, g) => sum + g.hits.length, 0);

  return (
    <Page>
      <PageHeader title="Search" subtitle="Everything you have stored, in one place." />

      <div className="relative mb-5">
        <Icon
          name="search"
          size={18}
          className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-3"
        />
        <Input
          className="h-13 pl-11 text-[1rem]"
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Try RAAS, GFR, pelvis…"
          autoFocus
        />
      </div>

      {query.trim().length < 2 ? (
        <Card padded={false}>
          <EmptyState
            icon="search"
            title="Search your whole knowledge base"
            body="Subjects, topics, notes, concepts, flashcards, questions, your mistakes, resources, goals and the clinical logbook — all at once."
          />
        </Card>
      ) : total === 0 ? (
        <Card padded={false}>
          <EmptyState
            icon="search"
            title={`Nothing found for "${query.trim()}"`}
            body="Try a shorter term, or a synonym."
          />
        </Card>
      ) : (
        <>
          <p className="mb-3 text-[0.82rem] text-ink-3">
            {plural(total, 'result')} across {plural(groups.length, 'category')}
          </p>
          <div className="space-y-4">
            {groups.map((group) => (
              <section key={group.key}>
                <h2 className="mb-2 flex items-center gap-2 text-[0.72rem] font-semibold uppercase tracking-[0.09em] text-ink-3">
                  <Icon name={group.icon} size={14} />
                  {group.label}
                  <Badge tone="neutral">{group.hits.length}</Badge>
                </h2>
                <Card padded={false} className="divide-y divide-line">
                  {group.hits.slice(0, 8).map((hit) => (
                    <button
                      key={hit.id}
                      type="button"
                      onClick={() => navigate(hit.to)}
                      className="flex w-full items-center gap-3 px-3.5 py-2.5 text-left hover:bg-surface-2"
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[0.9rem] font-medium">{hit.title}</span>
                        {hit.detail ? (
                          <span className="block truncate text-[0.78rem] text-ink-3">
                            {hit.detail}
                          </span>
                        ) : null}
                      </span>
                      <Icon name="chevronRight" size={15} className="shrink-0 text-ink-3" />
                    </button>
                  ))}
                  {group.hits.length > 8 ? (
                    <p className="px-3.5 py-2 text-[0.78rem] text-ink-3">
                      +{group.hits.length - 8} more
                    </p>
                  ) : null}
                </Card>
              </section>
            ))}
          </div>
        </>
      )}
    </Page>
  );
}
