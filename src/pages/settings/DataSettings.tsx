import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  Field,
  ProgressBar,
  SectionHeader,
  Sheet,
  Switch,
  Stat,
  useToast,
} from '@/components/ui/primitives';
import { Icon } from '@/components/ui/Icon';
import { Page, PageHeader } from '@/components/ui/layout';
import { bytes, plural } from '@/lib/format';
import {
  downloadBackup,
  exportBackup,
  importBackup,
  inspectBackup,
  storageEstimate,
  type BackupFile,
  type BackupSummary,
} from '@/db/backup';
import { FriendlyError } from '@/db/db';
import { clearAllData } from '@/db/repo';
import { restoreCurriculum } from '@/db/seed';
import {
  useChapters,
  useFlashcards,
  useNotes,
  useQuestions,
  useSessions,
  useSubjects,
} from '@/hooks/useData';

/**
 * Data, backup and restore.
 *
 * Everything here is designed so the student can leave: a full export in a
 * portable format, an import that validates before it writes, and a reset that
 * demands an explicit confirmation. Nothing is uploaded anywhere.
 */
export default function DataSettings() {
  const navigate = useNavigate();
  const toast = useToast();
  const subjects = useSubjects();
  const chapters = useChapters();
  const sessions = useSessions();
  const notes = useNotes();
  const questions = useQuestions();
  const flashcards = useFlashcards();

  const fileInput = useRef<HTMLInputElement>(null);
  const [includeFiles, setIncludeFiles] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [storage, setStorage] = useState<{ usage: number; quota: number } | null>(null);
  const [pending, setPending] = useState<{ backup: BackupFile; summary: BackupSummary } | null>(null);
  const [replace, setReplace] = useState(false);
  const [importing, setImporting] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);

  useEffect(() => {
    void storageEstimate().then(setStorage);
  }, []);

  const doExport = async () => {
    setExporting(true);
    try {
      const backup = await exportBackup(includeFiles);
      downloadBackup(backup);
      toast.push('Backup downloaded.', 'ok');
    } catch (error) {
      toast.push(
        error instanceof FriendlyError ? error.message : 'The export failed. Your data is safe.',
        'danger',
      );
    } finally {
      setExporting(false);
    }
  };

  const onFile = async (file: File) => {
    try {
      const text = await file.text();
      setPending(inspectBackup(text));
    } catch (error) {
      toast.push(
        error instanceof FriendlyError
          ? error.message
          : "That file couldn't be read. Nothing has been changed.",
        'danger',
      );
    }
  };

  const doImport = async () => {
    if (!pending) return;
    setImporting(true);
    try {
      const result = await importBackup(pending.backup, replace);
      const total = Object.values(result.imported).reduce((s, v) => s + v, 0);
      toast.push(
        `Restored ${plural(total, 'record')}${result.skipped ? `, skipped ${result.skipped}` : ''}.`,
        'ok',
      );
      setPending(null);
      navigate('/');
    } catch (error) {
      toast.push(
        error instanceof FriendlyError ? error.message : 'The import failed. Your data is safe.',
        'danger',
      );
    } finally {
      setImporting(false);
    }
  };

  return (
    <Page>
      <PageHeader back="/settings" title="Data" subtitle="Everything is stored on this device." />

      {/* ------------------------------ what you have -------------------- */}
      <Card className="mb-4">
        <div className="grid grid-cols-3 gap-3">
          <Stat label="Subjects" value={String(subjects.length)} />
          <Stat label="Topics" value={String(chapters.length)} />
          <Stat label="Sessions" value={String(sessions.length)} />
          <Stat label="Notes" value={String(notes.length)} />
          <Stat label="Questions" value={String(questions.length)} />
          <Stat label="Flashcards" value={String(flashcards.length)} />
        </div>
        {storage ? (
          <div className="mt-4 border-t border-line pt-3">
            <div className="flex items-baseline justify-between text-[0.82rem]">
              <span className="text-ink-3">Local storage used</span>
              <span className="tnum font-medium">
                {bytes(storage.usage)}
                {storage.quota ? ` of ${bytes(storage.quota)}` : ''}
              </span>
            </div>
            {storage.quota ? (
              <ProgressBar className="mt-2" value={storage.usage / storage.quota} height="h-1.5" />
            ) : null}
          </div>
        ) : null}
      </Card>

      {/* ------------------------------ export --------------------------- */}
      <section className="mb-6">
        <SectionHeader title="Export" hint="A single portable JSON file containing everything." />
        <Card>
          <Switch
            checked={includeFiles}
            onChange={setIncludeFiles}
            label="Include attachments"
            hint="PDFs, images and voice notes. Much larger, but a complete restore."
          />
          <Button
            className="mt-3"
            block
            variant="primary"
            icon="download"
            loading={exporting}
            onClick={() => void doExport()}
          >
            Download a backup
          </Button>
          <p className="mt-2.5 text-[0.8rem] leading-snug text-ink-3">
            Do this regularly. Browsers can evict local data if a device runs low on space.
          </p>
        </Card>
      </section>

      {/* ------------------------------ import --------------------------- */}
      <section className="mb-6">
        <SectionHeader title="Import" hint="Validated before anything is written." />
        <Card>
          <input
            ref={fileInput}
            type="file"
            accept="application/json,.json"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void onFile(file);
              e.target.value = '';
            }}
          />
          <Button block icon="upload" onClick={() => fileInput.current?.click()}>
            Choose a backup file
          </Button>
        </Card>
      </section>

      {/* ------------------------------ curriculum ----------------------- */}
      <section className="mb-6">
        <SectionHeader title="Curriculum" />
        <Card>
          <p className="text-[0.87rem] leading-relaxed text-ink-2">
            Your Year 2 curriculum ships with the app. If you deleted parts of it and want them back,
            this re-adds only what is missing — anything you kept, renamed or retimed is left exactly
            as it is.
          </p>
          <Button
            className="mt-3"
            block
            icon="refresh"
            onClick={async () => {
              const result = await restoreCurriculum();
              const total = result.subjectsAdded + result.chaptersAdded;
              toast.push(
                total
                  ? `Restored ${result.subjectsAdded} subjects and ${result.chaptersAdded} topics.`
                  : 'Nothing was missing — your curriculum is complete.',
                'ok',
              );
            }}
          >
            Restore missing curriculum items
          </Button>
        </Card>
      </section>

      {/* ------------------------------ danger --------------------------- */}
      <section>
        <SectionHeader title="Reset" />
        <Card className="border-danger/25">
          <p className="text-[0.87rem] leading-relaxed text-ink-2">
            Deletes every subject, topic, session, note, question and setting on this device and
            starts onboarding again. Export a backup first.
          </p>
          <Button
            className="mt-3"
            block
            variant="danger"
            icon="trash"
            onClick={() => setConfirmReset(true)}
          >
            Erase everything
          </Button>
        </Card>
      </section>

      {/* ------------------------------ import sheet --------------------- */}
      <Sheet
        open={!!pending}
        onClose={() => setPending(null)}
        title="Restore this backup?"
        description={pending ? `Exported ${pending.summary.exportedAt.slice(0, 10)}` : undefined}
      >
        {pending ? (
          <>
            <div className="mb-4 grid grid-cols-3 gap-3 rounded-md bg-surface-2 p-3">
              {Object.entries(pending.summary.counts)
                .filter(([, count]) => count > 0)
                .slice(0, 9)
                .map(([table, count]) => (
                  <div key={table}>
                    <div className="tnum text-[1.05rem] font-semibold leading-none">{count}</div>
                    <div className="mt-0.5 text-[0.72rem] capitalize text-ink-3">{table}</div>
                  </div>
                ))}
            </div>

            {pending.summary.hasFiles ? (
              <Badge className="mb-3" tone="info" icon="archive">
                Includes attachments
              </Badge>
            ) : null}

            {pending.summary.warnings.length ? (
              <div className="mb-4 space-y-1.5">
                {pending.summary.warnings.map((warning) => (
                  <p
                    key={warning}
                    className="flex items-start gap-2 rounded-md bg-warn/10 px-3 py-2 text-[0.82rem] leading-snug text-ink-2"
                  >
                    <Icon name="alert" size={14} className="mt-0.5 text-warn" />
                    {warning}
                  </p>
                ))}
              </div>
            ) : null}

            <Field label="How should this be applied?">
              <div className="space-y-2">
                <button
                  type="button"
                  onClick={() => setReplace(false)}
                  className={
                    replace
                      ? 'w-full rounded-md border border-line p-3 text-left'
                      : 'w-full rounded-md border border-accent bg-accent-soft p-3 text-left'
                  }
                >
                  <span className="block text-[0.92rem] font-medium">Merge</span>
                  <span className="mt-0.5 block text-[0.8rem] text-ink-2">
                    Keep what is here and add or update from the backup.
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setReplace(true)}
                  className={
                    replace
                      ? 'w-full rounded-md border border-danger bg-danger/8 p-3 text-left'
                      : 'w-full rounded-md border border-line p-3 text-left'
                  }
                >
                  <span className="block text-[0.92rem] font-medium">Replace everything</span>
                  <span className="mt-0.5 block text-[0.8rem] text-ink-2">
                    Erase what is on this device first. A true restore.
                  </span>
                </button>
              </div>
            </Field>

            <div className="mt-5 flex gap-2">
              <Button block onClick={() => setPending(null)}>
                Cancel
              </Button>
              <Button
                block
                variant={replace ? 'danger' : 'primary'}
                loading={importing}
                onClick={() => void doImport()}
              >
                {replace ? 'Replace and restore' : 'Merge'}
              </Button>
            </div>
          </>
        ) : null}
      </Sheet>

      <ConfirmDialog
        open={confirmReset}
        title="Erase everything on this device?"
        body="Every subject, topic, session, note, question, flashcard and setting will be deleted. This cannot be undone."
        confirmLabel="Erase everything"
        onCancel={() => setConfirmReset(false)}
        onConfirm={async () => {
          await clearAllData();
          setConfirmReset(false);
          window.location.href = '/';
        }}
      />
    </Page>
  );
}
