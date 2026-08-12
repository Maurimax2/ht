import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  Button,
  ConfirmDialog,
  Field,
  IconButton,
  Input,
  Select,
  Sheet,
  Switch,
  useToast,
} from '@/components/ui/primitives';
import { Icon, type IconName } from '@/components/ui/Icon';
import { Page } from '@/components/ui/layout';
import { cn } from '@/lib/cn';
import { useChapters, useConcepts, useNotes, useSubjects } from '@/hooks/useData';
import { deleteNote, putNote } from '@/db/repo';
import { sanitiseHtml, htmlToText } from '@/lib/richtext';

/**
 * The note editor.
 *
 * A `contentEditable` surface with a small, deliberate toolbar — headings,
 * lists, checklists, highlight, code and links. Rich enough for medical notes,
 * small enough to stay fast on a phone.
 *
 * Everything is sanitised on save: the stored HTML is restricted to a known
 * tag and attribute set, so a pasted document can never smuggle a script or a
 * remote tracking image into local storage.
 *
 * Autosave runs on a debounce and on unmount, so leaving the screen never
 * loses work.
 */
export default function NoteEditor() {
  const { noteId } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const notes = useNotes();
  const subjects = useSubjects();
  const chapters = useChapters();
  const concepts = useConcepts();

  const note = notes.find((n) => n.id === noteId);
  const editorRef = useRef<HTMLDivElement>(null);
  const [title, setTitle] = useState('');
  const [showMeta, setShowMeta] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [dirty, setDirty] = useState(false);
  const loaded = useRef<string | null>(null);

  /* Load once per note so typing is never clobbered by a live query update. */
  useEffect(() => {
    if (!note || loaded.current === note.id) return;
    loaded.current = note.id;
    setTitle(note.title);
    if (editorRef.current) editorRef.current.innerHTML = note.html;
  }, [note]);

  const save = async () => {
    if (!note || !editorRef.current) return;
    const html = sanitiseHtml(editorRef.current.innerHTML);
    await putNote({ ...note, title: title.trim() || 'Untitled note', html, text: htmlToText(html) });
    setDirty(false);
  };

  /* Debounced autosave. */
  useEffect(() => {
    if (!dirty) return;
    const id = window.setTimeout(() => void save(), 900);
    return () => window.clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dirty, title]);

  /* Save on unmount so navigating away never loses the last keystrokes. */
  useEffect(
    () => () => {
      if (dirty) void save();
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [dirty],
  );

  if (!note) {
    return (
      <Page>
        <div className="py-10 text-center text-[0.9rem] text-ink-3">This note no longer exists.</div>
        <Button block onClick={() => navigate('/library/notes')}>
          Back to notes
        </Button>
      </Page>
    );
  }

  const exec = (command: string, value?: string) => {
    editorRef.current?.focus();
    document.execCommand(command, false, value);
    setDirty(true);
  };

  const tools: Array<{ icon: IconName; label: string; run: () => void }> = [
    { icon: 'edit', label: 'Bold', run: () => exec('bold') },
    { icon: 'list', label: 'Bullet list', run: () => exec('insertUnorderedList') },
    { icon: 'grid', label: 'Numbered list', run: () => exec('insertOrderedList') },
    { icon: 'bolt', label: 'Highlight', run: () => exec('hiliteColor', 'rgba(224,165,62,0.35)') },
    {
      icon: 'link',
      label: 'Link',
      run: () => {
        const url = window.prompt('Link URL');
        if (url && /^https?:\/\//i.test(url)) exec('createLink', url);
      },
    },
  ];

  return (
    <Page>
      <header className="mb-3 flex items-center gap-1">
        <IconButton
          icon="chevronLeft"
          label="Back"
          size="sm"
          className="-ml-2"
          onClick={async () => {
            await save();
            navigate('/library/notes');
          }}
        />
        <div className="flex-1" />
        <span className="text-[0.75rem] text-ink-3">{dirty ? 'Saving…' : 'Saved'}</span>
        <IconButton icon="settings" label="Note settings" size="sm" onClick={() => setShowMeta(true)} />
        <IconButton
          icon="trash"
          label="Delete note"
          size="sm"
          onClick={() => setConfirmDelete(true)}
        />
      </header>

      <input
        value={title}
        onChange={(e) => {
          setTitle(e.target.value);
          setDirty(true);
        }}
        placeholder="Untitled note"
        aria-label="Note title"
        className="mb-3 w-full border-0 bg-transparent p-0 text-[1.5rem] font-semibold tracking-[-0.02em] outline-none placeholder:text-ink-3"
      />

      <div className="sticky top-0 z-10 -mx-1 mb-3 flex gap-0.5 overflow-x-auto rounded-md bg-surface-2 p-1">
        <button
          type="button"
          onClick={() => exec('formatBlock', '<h2>')}
          className="shrink-0 rounded-sm px-3 py-2 text-[0.8rem] font-semibold hover:bg-surface"
        >
          H1
        </button>
        <button
          type="button"
          onClick={() => exec('formatBlock', '<h3>')}
          className="shrink-0 rounded-sm px-3 py-2 text-[0.8rem] font-semibold hover:bg-surface"
        >
          H2
        </button>
        <button
          type="button"
          onClick={() => exec('formatBlock', '<p>')}
          className="shrink-0 rounded-sm px-3 py-2 text-[0.8rem] hover:bg-surface"
        >
          Body
        </button>
        {tools.map((tool) => (
          <button
            key={tool.label}
            type="button"
            onClick={tool.run}
            aria-label={tool.label}
            title={tool.label}
            className="shrink-0 rounded-sm px-2.5 py-2 hover:bg-surface"
          >
            <Icon name={tool.icon} size={16} />
          </button>
        ))}
      </div>

      <div
        ref={editorRef}
        contentEditable
        suppressContentEditableWarning
        role="textbox"
        aria-multiline="true"
        aria-label="Note body"
        onInput={() => setDirty(true)}
        onBlur={() => void save()}
        className={cn(
          'prose-note min-h-[45dvh] rounded-md border border-line bg-surface p-4 outline-none',
          'focus:border-accent',
        )}
      />

      <Sheet open={showMeta} onClose={() => setShowMeta(false)} title="Note settings" size="sm">
        <Field label="Subject">
          <Select
            value={note.subjectId ?? ''}
            onChange={(e) => void putNote({ ...note, subjectId: e.target.value || undefined })}
          >
            <option value="">None</option>
            {subjects.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} · S{s.semester}
              </option>
            ))}
          </Select>
        </Field>
        <Field className="mt-3" label="Topic">
          <Select
            value={note.chapterId ?? ''}
            onChange={(e) => void putNote({ ...note, chapterId: e.target.value || undefined })}
          >
            <option value="">None</option>
            {chapters
              .filter((c) => c.kind !== 'section')
              .map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
          </Select>
        </Field>
        <Field className="mt-3" label="Concept">
          <Select
            value={note.conceptId ?? ''}
            onChange={(e) => void putNote({ ...note, conceptId: e.target.value || undefined })}
          >
            <option value="">None</option>
            {concepts.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field className="mt-3" label="Tags" hint="Comma separated.">
          <Input
            defaultValue={note.tags.join(', ')}
            onBlur={(e) =>
              void putNote({
                ...note,
                tags: e.target.value
                  .split(',')
                  .map((t) => t.trim())
                  .filter(Boolean),
              })
            }
          />
        </Field>
        <div className="mt-3">
          <Switch
            checked={note.pinned}
            onChange={(v) => void putNote({ ...note, pinned: v })}
            label="Pin to the top"
          />
        </div>
      </Sheet>

      <ConfirmDialog
        open={confirmDelete}
        title="Delete this note?"
        body="This cannot be undone."
        onCancel={() => setConfirmDelete(false)}
        onConfirm={async () => {
          await deleteNote(note.id);
          toast.push('Note deleted.', 'neutral');
          navigate('/library/notes');
        }}
      />
    </Page>
  );
}
