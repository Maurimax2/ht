import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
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
import { Icon, type IconName } from '@/components/ui/Icon';
import { Page, PageHeader } from '@/components/ui/layout';
import { bytes, plural } from '@/lib/format';
import { newId } from '@/lib/id';
import { useChapters, useResources, useSubjects } from '@/hooks/useData';
import { deleteResource, getFile, putResource, storeFile } from '@/db/repo';
import type { Resource, ResourceType } from '@/db/types';

const TYPE_ICON: Record<ResourceType, IconName> = {
  pdf: 'note',
  image: 'eye',
  video: 'play',
  youtube: 'play',
  document: 'note',
  audio: 'mic',
  link: 'link',
};

/**
 * The resource library.
 *
 * Files are stored as blobs in IndexedDB, so a PDF or a slide deck added on a
 * plane is still there offline. External links are kept as links — mirroring
 * someone else's video into local storage would be neither legal nor useful.
 */
export default function Resources() {
  const toast = useToast();
  const [params] = useSearchParams();
  const resources = useResources();
  const subjects = useSubjects();
  const chapters = useChapters();

  const [query, setQuery] = useState('');
  const [subjectId, setSubjectId] = useState(params.get('subject') ?? '');
  const [adding, setAdding] = useState(false);
  const [deleting, setDeleting] = useState<Resource | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return resources.filter((r) => {
      if (subjectId && r.subjectId !== subjectId) return false;
      if (!q) return true;
      return r.title.toLowerCase().includes(q) || r.note.toLowerCase().includes(q);
    });
  }, [resources, query, subjectId]);

  const open = async (resource: Resource) => {
    if (resource.url) {
      window.open(resource.url, '_blank', 'noopener,noreferrer');
      return;
    }
    if (!resource.fileId) return;
    const file = await getFile(resource.fileId);
    if (!file) {
      toast.push('That file is missing from local storage.', 'warn');
      return;
    }
    // Object URLs are revoked shortly after opening; the tab keeps its copy.
    const url = URL.createObjectURL(file.blob);
    window.open(url, '_blank', 'noopener,noreferrer');
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
  };

  return (
    <Page>
      <PageHeader
        back="/library"
        title="Resources"
        subtitle={plural(resources.length, 'item')}
        actions={
          <Button size="sm" icon="plus" onClick={() => setAdding(true)}>
            Add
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
            placeholder="Search resources"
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
            icon="archive"
            title={resources.length ? 'Nothing matches' : 'No resources yet'}
            body={
              resources.length
                ? 'Try a different search.'
                : 'Attach PDFs, images, slides, audio, videos or links, and file them under a subject or topic.'
            }
            action={
              resources.length ? undefined : (
                <Button variant="primary" onClick={() => setAdding(true)}>
                  Add your first resource
                </Button>
              )
            }
          />
        </Card>
      ) : (
        <div className="space-y-2">
          {filtered.map((resource) => {
            const subject = subjects.find((s) => s.id === resource.subjectId);
            const chapter = chapters.find((c) => c.id === resource.chapterId);
            return (
              <Card key={resource.id}>
                <div className="flex items-start gap-3">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-surface-2 text-ink-2">
                    <Icon name={TYPE_ICON[resource.type]} size={16} />
                  </span>
                  <button
                    type="button"
                    onClick={() => void open(resource)}
                    className="min-w-0 flex-1 text-left"
                  >
                    <span className="block truncate text-[0.92rem] font-medium">{resource.title}</span>
                    <span className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[0.75rem] text-ink-3">
                      <Badge tone="neutral">{resource.type}</Badge>
                      {subject ? <span>{subject.name}</span> : null}
                      {chapter ? <span>· {chapter.name}</span> : null}
                    </span>
                    {resource.note ? (
                      <span className="mt-1 block text-[0.82rem] text-ink-2">{resource.note}</span>
                    ) : null}
                  </button>
                  <button
                    type="button"
                    aria-label="Delete resource"
                    onClick={() => setDeleting(resource)}
                    className="shrink-0 rounded-md p-2 text-ink-3 hover:bg-surface-2 hover:text-danger"
                  >
                    <Icon name="trash" size={15} />
                  </button>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      <AddResourceSheet open={adding} onClose={() => setAdding(false)} />

      <ConfirmDialog
        open={!!deleting}
        title={`Delete ${deleting?.title}?`}
        body={
          deleting?.fileId
            ? 'The stored file is deleted from this device too. This cannot be undone.'
            : 'This cannot be undone.'
        }
        onCancel={() => setDeleting(null)}
        onConfirm={async () => {
          if (deleting) await deleteResource(deleting.id);
          setDeleting(null);
        }}
      />
    </Page>
  );
}

function AddResourceSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const toast = useToast();
  const subjects = useSubjects();
  const chapters = useChapters();
  const [title, setTitle] = useState('');
  const [type, setType] = useState<ResourceType>('link');
  const [url, setUrl] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [chapterId, setChapterId] = useState('');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);

  const isFileType = type !== 'link' && type !== 'youtube';

  const save = async () => {
    setSaving(true);
    try {
      const chapter = chapters.find((c) => c.id === chapterId);
      let fileId: string | undefined;
      if (file) {
        const stored = await storeFile(file, file.name);
        fileId = stored.id;
      }
      await putResource({
        id: newId(),
        title: title.trim() || file?.name || 'Untitled',
        type,
        url: url.trim() || undefined,
        fileId,
        chapterId: chapterId || undefined,
        subjectId: chapter?.subjectId,
        note: note.trim(),
        tags: [],
        createdAt: Date.now(),
        updatedAt: Date.now(),
      });
      toast.push('Resource added.', 'neutral');
      setTitle('');
      setUrl('');
      setFile(null);
      setNote('');
      onClose();
    } catch {
      toast.push("We couldn't save that file. It may be too large for this device.", 'danger');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Sheet open={open} onClose={onClose} title="Add a resource">
      <Field label="Type">
        <Select value={type} onChange={(e) => setType(e.target.value as ResourceType)}>
          <option value="link">External link</option>
          <option value="youtube">YouTube</option>
          <option value="pdf">PDF</option>
          <option value="image">Image</option>
          <option value="document">Document</option>
          <option value="audio">Audio</option>
          <option value="video">Video file</option>
        </Select>
      </Field>

      <Field className="mt-3" label="Title">
        <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="What is it?" />
      </Field>

      {isFileType ? (
        <Field className="mt-3" label="File" hint="Stored on this device so it works offline.">
          <input
            type="file"
            onChange={(e) => {
              const picked = e.target.files?.[0] ?? null;
              setFile(picked);
              if (picked && !title) setTitle(picked.name);
            }}
            className="w-full text-[0.85rem] file:mr-3 file:rounded-md file:border-0 file:bg-surface-3 file:px-3 file:py-2 file:text-[0.85rem] file:font-medium"
          />
          {file ? (
            <p className="mt-1.5 text-[0.8rem] text-ink-3">
              {file.name} · {bytes(file.size)}
            </p>
          ) : null}
        </Field>
      ) : (
        <Field className="mt-3" label="URL">
          <Input
            type="url"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="https://"
          />
        </Field>
      )}

      <Field className="mt-3" label="Topic">
        <Select value={chapterId} onChange={(e) => setChapterId(e.target.value)}>
          <option value="">Unassigned</option>
          {subjects.map((s) => {
            const own = chapters.filter((c) => c.subjectId === s.id);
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

      <Field className="mt-3" label="Note">
        <Textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
      </Field>

      <Button
        className="mt-5"
        block
        variant="primary"
        loading={saving}
        disabled={isFileType ? !file : !url.trim()}
        onClick={() => void save()}
      >
        Add resource
      </Button>
    </Sheet>
  );
}
