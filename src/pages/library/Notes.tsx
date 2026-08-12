import { useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Badge, Button, Card, EmptyState, Input, Select } from '@/components/ui/primitives';
import { Icon } from '@/components/ui/Icon';
import { Page, PageHeader } from '@/components/ui/layout';
import { formatDateKey } from '@/lib/date';
import { plural, truncate } from '@/lib/format';
import { newId } from '@/lib/id';
import { useChapters, useNotes, useSettings, useSubjects } from '@/hooks/useData';
import { putNote } from '@/db/repo';
import { toDateKey } from '@/lib/date';

/** The notes index: search, filter by subject, open or create. */
export default function Notes() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const settings = useSettings();
  const notes = useNotes();
  const subjects = useSubjects();
  const chapters = useChapters();

  const [query, setQuery] = useState('');
  const [subjectId, setSubjectId] = useState(params.get('subject') ?? '');
  const chapterId = params.get('chapter');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return notes.filter((note) => {
      if (chapterId && note.chapterId !== chapterId) return false;
      if (subjectId && note.subjectId !== subjectId) return false;
      if (!q) return true;
      return (
        note.title.toLowerCase().includes(q) ||
        note.text.toLowerCase().includes(q) ||
        note.tags.some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [notes, query, subjectId, chapterId]);

  const create = async () => {
    const id = newId();
    const chapter = chapters.find((c) => c.id === chapterId);
    await putNote({
      id,
      title: 'Untitled note',
      html: '',
      text: '',
      chapterId: chapterId ?? undefined,
      subjectId: chapter?.subjectId ?? subjectId ?? undefined,
      tags: [],
      pinned: false,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    });
    navigate(`/library/notes/${id}`);
  };

  return (
    <Page>
      <PageHeader
        back="/library"
        title="Notes"
        subtitle={plural(notes.length, 'note')}
        actions={
          <Button size="sm" icon="plus" onClick={() => void create()}>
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
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search notes"
            type="search"
          />
        </div>
        <Select value={subjectId} onChange={(e) => setSubjectId(e.target.value)}>
          <option value="">All subjects</option>
          {subjects.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name} · S{s.semester}
            </option>
          ))}
        </Select>
      </div>

      {filtered.length === 0 ? (
        <Card padded={false}>
          <EmptyState
            icon="note"
            title={notes.length ? 'Nothing matches' : 'No notes yet'}
            body={
              notes.length
                ? 'Try a different search or clear the subject filter.'
                : 'Notes can be linked to a subject, a topic or a concept, and they feed the AI prompt builder.'
            }
            action={
              notes.length ? undefined : (
                <Button variant="primary" onClick={() => void create()}>
                  Write your first note
                </Button>
              )
            }
          />
        </Card>
      ) : (
        <div className="space-y-2">
          {filtered.map((note) => {
            const subject = subjects.find((s) => s.id === note.subjectId);
            const chapter = chapters.find((c) => c.id === note.chapterId);
            return (
              <Card
                key={note.id}
                interactive
                className="cursor-pointer"
                onClick={() => navigate(`/library/notes/${note.id}`)}
              >
                <div className="flex items-start gap-2">
                  {note.pinned ? <Icon name="pin" size={14} className="mt-1 text-accent" /> : null}
                  <div className="min-w-0 flex-1">
                    <h3 className="truncate text-[0.95rem] font-medium">{note.title}</h3>
                    {note.text ? (
                      <p className="mt-1 line-clamp-2 text-[0.84rem] leading-snug text-ink-2">
                        {truncate(note.text, 180)}
                      </p>
                    ) : null}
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
                      <span>· {formatDateKey(toDateKey(note.updatedAt), settings.dateFormat)}</span>
                      {note.tags.map((tag) => (
                        <Badge key={tag} tone="neutral">
                          {tag}
                        </Badge>
                      ))}
                    </div>
                  </div>
                  <Icon name="chevronRight" size={16} className="mt-1 shrink-0 text-ink-3" />
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </Page>
  );
}
