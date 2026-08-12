import { useEffect, useRef, useState } from 'react';
import {
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  Field,
  Input,
  Select,
  Sheet,
  useToast,
} from '@/components/ui/primitives';
import { Icon } from '@/components/ui/Icon';
import { Page, PageHeader } from '@/components/ui/layout';
import { cn } from '@/lib/cn';
import { formatDuration, plural } from '@/lib/format';
import { formatDateKey, toDateKey } from '@/lib/date';
import { newId } from '@/lib/id';
import { useChapters, useSettings, useSubjects, useVoiceNotes } from '@/hooks/useData';
import { deleteVoiceNote, getFile, putVoiceNote, storeFile } from '@/db/repo';
import type { VoiceNote } from '@/db/types';

/**
 * Voice notes.
 *
 * Recorded with `MediaRecorder` and stored as blobs on the device. There is no
 * transcription and none is faked — if a transcription service is added later
 * it will be an explicit, optional step, not a silent upload.
 */
export default function VoiceNotes() {
  const toast = useToast();
  const settings = useSettings();
  const notes = useVoiceNotes();
  const subjects = useSubjects();
  const chapters = useChapters();

  const [recording, setRecording] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [pending, setPending] = useState<{ blob: Blob; durationMs: number } | null>(null);
  const [deleting, setDeleting] = useState<VoiceNote | null>(null);
  const [playing, setPlaying] = useState<string | null>(null);
  const [supported, setSupported] = useState(true);

  const recorder = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);
  const startedAt = useRef(0);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    setSupported(
      typeof window !== 'undefined' &&
        typeof MediaRecorder !== 'undefined' &&
        !!navigator.mediaDevices?.getUserMedia,
    );
  }, []);

  useEffect(() => {
    if (!recording) return;
    const id = window.setInterval(() => setElapsed(Date.now() - startedAt.current), 200);
    return () => window.clearInterval(id);
  }, [recording]);

  const start = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mr = new MediaRecorder(stream);
      chunks.current = [];
      mr.ondataavailable = (e) => {
        if (e.data.size) chunks.current.push(e.data);
      };
      mr.onstop = () => {
        const blob = new Blob(chunks.current, { type: mr.mimeType || 'audio/webm' });
        setPending({ blob, durationMs: Date.now() - startedAt.current });
        for (const track of stream.getTracks()) track.stop();
      };
      startedAt.current = Date.now();
      mr.start();
      recorder.current = mr;
      setElapsed(0);
      setRecording(true);
    } catch {
      toast.push('Microphone access was refused, so nothing was recorded.', 'warn');
    }
  };

  const stop = () => {
    recorder.current?.stop();
    recorder.current = null;
    setRecording(false);
  };

  const play = async (note: VoiceNote) => {
    const file = await getFile(note.fileId);
    if (!file) {
      toast.push('That recording is missing from local storage.', 'warn');
      return;
    }
    audioRef.current?.pause();
    const url = URL.createObjectURL(file.blob);
    const audio = new Audio(url);
    audioRef.current = audio;
    audio.onended = () => {
      setPlaying(null);
      URL.revokeObjectURL(url);
    };
    setPlaying(note.id);
    void audio.play();
  };

  return (
    <Page>
      <PageHeader back="/library" title="Voice notes" subtitle={plural(notes.length, 'recording')} />

      {!supported ? (
        <Card className="mb-4">
          <p className="text-[0.88rem] text-ink-2">
            This browser does not support audio recording. Everything else in the app still works.
          </p>
        </Card>
      ) : (
        <Card className="mb-5">
          <div className="flex flex-col items-center py-2">
            <button
              type="button"
              onClick={() => (recording ? stop() : void start())}
              aria-label={recording ? 'Stop recording' : 'Start recording'}
              className={cn(
                'flex h-20 w-20 items-center justify-center rounded-full transition-colors',
                recording ? 'bg-danger text-white' : 'bg-accent text-accent-ink',
              )}
            >
              <Icon name={recording ? 'stop' : 'mic'} size={30} />
            </button>
            <p className="tnum mt-3 text-[1.1rem] font-semibold">
              {recording ? formatDuration(elapsed) : 'Tap to record'}
            </p>
            <p className="mt-1 text-[0.8rem] text-ink-3">
              Stored on this device. Nothing is uploaded.
            </p>
          </div>
        </Card>
      )}

      {notes.length === 0 ? (
        <Card padded={false}>
          <EmptyState
            icon="mic"
            title="No recordings yet"
            body="Useful for capturing an explanation in your own words right after a session — that is active recall you can replay."
          />
        </Card>
      ) : (
        <div className="space-y-2">
          {notes.map((note) => {
            const chapter = chapters.find((c) => c.id === note.chapterId);
            const subject = subjects.find((s) => s.id === (note.subjectId ?? chapter?.subjectId));
            return (
              <Card key={note.id}>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    aria-label={playing === note.id ? 'Playing' : `Play ${note.title}`}
                    onClick={() => void play(note)}
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-accent-soft text-accent"
                  >
                    <Icon name={playing === note.id ? 'pause' : 'play'} size={16} />
                  </button>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[0.92rem] font-medium">{note.title}</p>
                    <p className="text-[0.77rem] text-ink-3">
                      {formatDuration(note.durationMs)} ·{' '}
                      {formatDateKey(toDateKey(note.createdAt), settings.dateFormat, true)}
                      {subject ? ` · ${subject.name}` : ''}
                      {chapter ? ` · ${chapter.name}` : ''}
                    </p>
                  </div>
                  <button
                    type="button"
                    aria-label="Delete recording"
                    onClick={() => setDeleting(note)}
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

      <SaveSheet
        pending={pending}
        onClose={() => setPending(null)}
        onSave={async (title, chapterId) => {
          if (!pending) return;
          const chapter = chapters.find((c) => c.id === chapterId);
          const stored = await storeFile(pending.blob, `${title || 'voice-note'}.webm`);
          await putVoiceNote({
            id: newId(),
            title: title.trim() || 'Voice note',
            fileId: stored.id,
            durationMs: pending.durationMs,
            chapterId: chapterId || undefined,
            subjectId: chapter?.subjectId,
            createdAt: Date.now(),
            updatedAt: Date.now(),
          });
          toast.push('Recording saved.', 'neutral');
          setPending(null);
        }}
      />

      <ConfirmDialog
        open={!!deleting}
        title="Delete this recording?"
        body="The audio file is removed from this device. This cannot be undone."
        onCancel={() => setDeleting(null)}
        onConfirm={async () => {
          if (deleting) await deleteVoiceNote(deleting.id);
          setDeleting(null);
        }}
      />
    </Page>
  );
}

function SaveSheet({
  pending,
  onClose,
  onSave,
}: {
  pending: { blob: Blob; durationMs: number } | null;
  onClose: () => void;
  onSave: (title: string, chapterId: string) => Promise<void>;
}) {
  const subjects = useSubjects();
  const chapters = useChapters();
  const [title, setTitle] = useState('');
  const [chapterId, setChapterId] = useState('');

  return (
    <Sheet
      open={!!pending}
      onClose={onClose}
      title="Save this recording"
      description={pending ? formatDuration(pending.durationMs) : undefined}
      size="sm"
    >
      <Field label="Title">
        <Input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="e.g. GFR explained aloud"
          data-autofocus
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
      <div className="mt-5 flex gap-2">
        <Button block onClick={onClose}>
          Discard
        </Button>
        <Button block variant="primary" onClick={() => void onSave(title, chapterId)}>
          Save
        </Button>
      </div>
    </Sheet>
  );
}
