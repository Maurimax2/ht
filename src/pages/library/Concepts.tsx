import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  Field,
  Input,
  Select,
  Sheet,
  Textarea,
  useToast,
} from '@/components/ui/primitives';
import { Icon } from '@/components/ui/Icon';
import { Page, PageHeader } from '@/components/ui/layout';
import { plural } from '@/lib/format';
import { newId } from '@/lib/id';
import {
  useChapters,
  useConceptLinks,
  useConcepts,
  useFlashcards,
  useNotes,
  useQuestions,
  useSubjects,
} from '@/hooks/useData';
import { deleteConcept, deleteConceptLink, putConcept, putConceptLink } from '@/db/repo';
import type { Concept } from '@/db/types';

/**
 * Concepts and their relationships.
 *
 * A concept map for mechanisms — RAAS, acid–base compensation, a reflex arc.
 * Relationships are directed and labelled ("converts to", "stimulates"), so a
 * chain reads as a mechanism rather than a word cloud. The chain view is
 * deliberately linear and text-first: a force-directed graph looks impressive
 * and is unreadable on a phone.
 */
export default function Concepts() {
  const navigate = useNavigate();
  const toast = useToast();
  const concepts = useConcepts();
  const links = useConceptLinks();
  const subjects = useSubjects();
  const notes = useNotes();
  const questions = useQuestions();
  const flashcards = useFlashcards();

  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<Concept | null>(null);
  const [creating, setCreating] = useState(false);
  const [linking, setLinking] = useState<Concept | null>(null);
  const [deleting, setDeleting] = useState<Concept | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return concepts;
    return concepts.filter(
      (c) => c.name.toLowerCase().includes(q) || c.description.toLowerCase().includes(q),
    );
  }, [concepts, query]);

  const outgoing = (id: string) => links.filter((l) => l.fromId === id);
  const incoming = (id: string) => links.filter((l) => l.toId === id);
  const nameOf = (id: string) => concepts.find((c) => c.id === id)?.name ?? 'Unknown';

  return (
    <Page>
      <PageHeader
        back="/library"
        title="Concepts"
        subtitle={`${plural(concepts.length, 'concept')} · ${plural(links.length, 'relationship')}`}
        actions={
          <Button size="sm" icon="plus" onClick={() => setCreating(true)}>
            New
          </Button>
        }
      />

      <div className="relative mb-4">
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
          placeholder="Search concepts"
        />
      </div>

      {filtered.length === 0 ? (
        <Card padded={false}>
          <EmptyState
            icon="graph"
            title={concepts.length ? 'Nothing matches' : 'No concepts yet'}
            body={
              concepts.length
                ? 'Try a different search.'
                : 'Build mechanisms as chains — renin → angiotensin I → ACE → angiotensin II → aldosterone → sodium retention.'
            }
            action={
              concepts.length ? undefined : (
                <Button variant="primary" onClick={() => setCreating(true)}>
                  Add your first concept
                </Button>
              )
            }
          />
        </Card>
      ) : (
        <div className="space-y-2">
          {filtered.map((concept) => {
            const out = outgoing(concept.id);
            const inc = incoming(concept.id);
            const subject = subjects.find((s) => s.id === concept.subjectId);
            return (
              <Card key={concept.id}>
                <button
                  type="button"
                  onClick={() => setSelected(selected?.id === concept.id ? null : concept)}
                  className="flex w-full items-start gap-2 text-left"
                >
                  <div className="min-w-0 flex-1">
                    <h3 className="text-[0.98rem] font-semibold">{concept.name}</h3>
                    {concept.description ? (
                      <p className="mt-1 text-[0.84rem] leading-snug text-ink-2">
                        {concept.description}
                      </p>
                    ) : null}
                    <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[0.74rem] text-ink-3">
                      {subject ? (
                        <span className="flex items-center gap-1">
                          <span
                            className="h-1.5 w-1.5 rounded-full"
                            style={{ backgroundColor: subject.color }}
                          />
                          {subject.name}
                        </span>
                      ) : null}
                      {out.length + inc.length ? (
                        <Badge tone="neutral">{out.length + inc.length} links</Badge>
                      ) : null}
                    </div>
                  </div>
                  <Icon
                    name={selected?.id === concept.id ? 'chevronUp' : 'chevronDown'}
                    size={16}
                    className="mt-1 shrink-0 text-ink-3"
                  />
                </button>

                {selected?.id === concept.id ? (
                  <div className="mt-3 border-t border-line pt-3">
                    {inc.length ? (
                      <div className="mb-3">
                        <p className="mb-1.5 text-[0.72rem] font-semibold uppercase tracking-[0.08em] text-ink-3">
                          Upstream
                        </p>
                        {inc.map((link) => (
                          <div key={link.id} className="flex items-center gap-2 py-1 text-[0.85rem]">
                            <span className="text-ink-2">{nameOf(link.fromId)}</span>
                            <span className="text-[0.75rem] text-ink-3">— {link.label} →</span>
                            <span className="font-medium">{concept.name}</span>
                            <button
                              type="button"
                              aria-label="Remove relationship"
                              onClick={() => void deleteConceptLink(link.id)}
                              className="ml-auto rounded p-1 text-ink-3 hover:text-danger"
                            >
                              <Icon name="x" size={13} />
                            </button>
                          </div>
                        ))}
                      </div>
                    ) : null}

                    {out.length ? (
                      <div className="mb-3">
                        <p className="mb-1.5 text-[0.72rem] font-semibold uppercase tracking-[0.08em] text-ink-3">
                          Downstream
                        </p>
                        {out.map((link) => (
                          <div key={link.id} className="flex items-center gap-2 py-1 text-[0.85rem]">
                            <span className="font-medium">{concept.name}</span>
                            <span className="text-[0.75rem] text-ink-3">— {link.label} →</span>
                            <span className="text-ink-2">{nameOf(link.toId)}</span>
                            <button
                              type="button"
                              aria-label="Remove relationship"
                              onClick={() => void deleteConceptLink(link.id)}
                              className="ml-auto rounded p-1 text-ink-3 hover:text-danger"
                            >
                              <Icon name="x" size={13} />
                            </button>
                          </div>
                        ))}
                      </div>
                    ) : null}

                    {/* Everything attached to this concept, in one place. */}
                    <div className="mb-3 flex flex-wrap gap-1.5 text-[0.78rem]">
                      <LinkChip
                        count={notes.filter((n) => n.conceptId === concept.id).length}
                        label="notes"
                        onClick={() => navigate('/library/notes')}
                      />
                      <LinkChip
                        count={questions.filter((q) => q.conceptId === concept.id).length}
                        label="questions"
                        onClick={() => navigate('/library/questions')}
                      />
                      <LinkChip
                        count={flashcards.filter((f) => f.conceptId === concept.id).length}
                        label="cards"
                        onClick={() => navigate('/study/flashcards')}
                      />
                    </div>

                    <div className="flex gap-2">
                      <Button size="sm" icon="link" onClick={() => setLinking(concept)}>
                        Add relationship
                      </Button>
                      <div className="flex-1" />
                      <Button
                        size="sm"
                        variant="ghost"
                        icon="trash"
                        aria-label="Delete concept"
                        onClick={() => setDeleting(concept)}
                      />
                    </div>
                  </div>
                ) : null}
              </Card>
            );
          })}
        </div>
      )}

      <ConceptSheet open={creating} onClose={() => setCreating(false)} />

      <LinkSheet
        concept={linking}
        concepts={concepts}
        onClose={() => setLinking(null)}
        onSave={async (toId, label) => {
          if (!linking) return;
          await putConceptLink({
            id: newId(),
            fromId: linking.id,
            toId,
            label,
            createdAt: Date.now(),
          });
          toast.push('Relationship added.', 'neutral');
          setLinking(null);
        }}
      />

      <ConfirmDialog
        open={!!deleting}
        title={`Delete ${deleting?.name}?`}
        body="Its relationships are removed. Notes, questions and cards that referenced it are kept and simply unlinked."
        onCancel={() => setDeleting(null)}
        onConfirm={async () => {
          if (deleting) await deleteConcept(deleting.id);
          setDeleting(null);
          setSelected(null);
        }}
      />
    </Page>
  );
}

function LinkChip({ count, label, onClick }: { count: number; label: string; onClick: () => void }) {
  if (!count) return null;
  return (
    <button
      type="button"
      onClick={onClick}
      className="rounded-full bg-surface-3 px-2.5 py-1 text-ink-2 hover:bg-surface-2"
    >
      {count} {label}
    </button>
  );
}

function ConceptSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const chapters = useChapters();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [chapterId, setChapterId] = useState('');

  return (
    <Sheet open={open} onClose={onClose} title="New concept" size="sm">
      <Field label="Name">
        <Input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="e.g. Angiotensin II"
          data-autofocus
        />
      </Field>
      <Field className="mt-3" label="Description">
        <Textarea rows={3} value={description} onChange={(e) => setDescription(e.target.value)} />
      </Field>
      <Field className="mt-3" label="Topic">
        <Select value={chapterId} onChange={(e) => setChapterId(e.target.value)}>
          <option value="">Unassigned</option>
          {chapters
            .filter((c) => c.kind !== 'section')
            .map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
        </Select>
      </Field>
      <Button
        className="mt-5"
        block
        variant="primary"
        disabled={!name.trim()}
        onClick={async () => {
          const chapter = chapters.find((c) => c.id === chapterId);
          await putConcept({
            id: newId(),
            name: name.trim(),
            description: description.trim(),
            chapterId: chapterId || undefined,
            subjectId: chapter?.subjectId,
            tags: [],
            createdAt: Date.now(),
            updatedAt: Date.now(),
          });
          setName('');
          setDescription('');
          onClose();
        }}
      >
        Add concept
      </Button>
    </Sheet>
  );
}

const COMMON_LABELS = [
  'converts to',
  'stimulates',
  'inhibits',
  'causes',
  'increases',
  'decreases',
  'is part of',
  'leads to',
];

function LinkSheet({
  concept,
  concepts,
  onClose,
  onSave,
}: {
  concept: Concept | null;
  concepts: Concept[];
  onClose: () => void;
  onSave: (toId: string, label: string) => Promise<void>;
}) {
  const [toId, setToId] = useState('');
  const [label, setLabel] = useState('leads to');

  return (
    <Sheet
      open={!!concept}
      onClose={onClose}
      title="Add a relationship"
      description={concept ? `From ${concept.name}` : undefined}
      size="sm"
    >
      <Field label="Relationship">
        <div className="flex flex-wrap gap-1.5">
          {COMMON_LABELS.map((l) => (
            <button
              key={l}
              type="button"
              onClick={() => setLabel(l)}
              className={
                l === label
                  ? 'rounded-full bg-accent px-3 py-1.5 text-[0.8rem] font-medium text-accent-ink'
                  : 'rounded-full bg-surface-3 px-3 py-1.5 text-[0.8rem] text-ink-2'
              }
            >
              {l}
            </button>
          ))}
        </div>
        <Input className="mt-2" value={label} onChange={(e) => setLabel(e.target.value)} />
      </Field>
      <Field className="mt-3" label="To">
        <Select value={toId} onChange={(e) => setToId(e.target.value)}>
          <option value="">Choose a concept</option>
          {concepts
            .filter((c) => c.id !== concept?.id)
            .map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
        </Select>
      </Field>
      <Button
        className="mt-5"
        block
        variant="primary"
        disabled={!toId || !label.trim()}
        onClick={() => void onSave(toId, label.trim())}
      >
        Add relationship
      </Button>
    </Sheet>
  );
}
