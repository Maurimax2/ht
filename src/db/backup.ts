/**
 * Export, import and restore.
 *
 * The student must never feel trapped inside this app. A full export is a
 * single JSON file containing every table, and it can be re-imported into a
 * fresh install to reproduce the exact state.
 *
 * ## Binary data
 *
 * Files (PDFs, images, voice notes) are blobs. They are base64-encoded on
 * export so the backup stays a single portable file, and decoded on import.
 * That inflates the file by roughly a third, so the export offers a
 * "without attachments" mode for a quick, small, text-only backup.
 *
 * ## Import safety
 *
 * An import never trusts the file. Every record is validated for shape before
 * it is written, unknown tables are ignored, and the whole write happens in a
 * single transaction — so a corrupted file leaves the existing database
 * untouched rather than half-replaced.
 */
import { db, withDb, FriendlyError } from './db';
import { DEFAULT_SETTINGS } from './defaults';
import type { StoredFile } from './types';

export const BACKUP_FORMAT = 'anaja-study-backup';
export const BACKUP_VERSION = 1;

/** Tables written to and read from a backup, in dependency-friendly order. */
const TABLES = [
  'settings',
  'periods',
  'subjects',
  'chapters',
  'concepts',
  'conceptLinks',
  'goals',
  'dailyPlans',
  'sessions',
  'revisions',
  'flashcards',
  'questions',
  'answers',
  'mistakes',
  'exams',
  'examAttempts',
  'notes',
  'resources',
  'voiceNotes',
  'clinicalLogs',
  'behaviour',
  'dayReviews',
  'periodicReviews',
] as const;

type TableName = (typeof TABLES)[number];

export interface BackupFile {
  format: string;
  version: number;
  exportedAt: string;
  appVersion: string;
  counts: Record<string, number>;
  data: Record<string, unknown[]>;
  /** Base64-encoded blobs, present only when attachments were included. */
  files?: Array<{ id: string; name: string; mime: string; size: number; data: string }>;
}

/* -------------------------------------------------------------------------- *
 * Export
 * -------------------------------------------------------------------------- */

async function blobToBase64(blob: Blob): Promise<string> {
  const buffer = await blob.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  // Chunked to avoid blowing the argument limit on large files.
  let binary = '';
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK) {
    binary += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  }
  return btoa(binary);
}

function base64ToBlob(data: string, mime: string): Blob {
  const binary = atob(data);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return new Blob([bytes], { type: mime });
}

export async function exportBackup(includeFiles = true): Promise<BackupFile> {
  return withDb(async () => {
    const data: Record<string, unknown[]> = {};
    const counts: Record<string, number> = {};

    for (const table of TABLES) {
      const rows = await db[table].toArray();
      data[table] = rows;
      counts[table] = rows.length;
    }

    let files: BackupFile['files'];
    if (includeFiles) {
      const stored = await db.files.toArray();
      files = [];
      for (const file of stored) {
        files.push({
          id: file.id,
          name: file.name,
          mime: file.mime,
          size: file.size,
          data: await blobToBase64(file.blob),
        });
      }
      counts.files = files.length;
    }

    return {
      format: BACKUP_FORMAT,
      version: BACKUP_VERSION,
      exportedAt: new Date().toISOString(),
      appVersion: '2.0.0',
      counts,
      data,
      files,
    };
  });
}

export function downloadBackup(backup: BackupFile): void {
  const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `anaja-backup-${backup.exportedAt.slice(0, 10)}.json`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/* -------------------------------------------------------------------------- *
 * Validation
 * -------------------------------------------------------------------------- */

export interface BackupSummary {
  exportedAt: string;
  counts: Record<string, number>;
  hasFiles: boolean;
  warnings: string[];
}

/**
 * Parses and validates a backup file *before* anything is written. Returns a
 * summary the UI shows the student so they can confirm what they are about to
 * restore.
 */
export function inspectBackup(raw: string): { backup: BackupFile; summary: BackupSummary } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new FriendlyError(
      "That file isn't a valid backup — it could not be read as JSON. Your existing data has not been touched.",
    );
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new FriendlyError('That file is empty or not a backup. Nothing has been changed.');
  }
  const backup = parsed as BackupFile;

  if (backup.format !== BACKUP_FORMAT) {
    throw new FriendlyError(
      'That file was not created by this app. Nothing has been changed.',
      `format=${String(backup.format)}`,
    );
  }
  if (typeof backup.version !== 'number' || backup.version > BACKUP_VERSION) {
    throw new FriendlyError(
      'That backup was made by a newer version of the app. Update first, then restore.',
    );
  }
  if (!backup.data || typeof backup.data !== 'object') {
    throw new FriendlyError('That backup is missing its data. Nothing has been changed.');
  }

  const warnings: string[] = [];
  const counts: Record<string, number> = {};
  for (const table of TABLES) {
    const rows = backup.data[table];
    if (rows === undefined) {
      warnings.push(`No ${table} in this backup — that table will be left empty.`);
      counts[table] = 0;
      continue;
    }
    if (!Array.isArray(rows)) {
      throw new FriendlyError(
        `That backup is corrupted (the "${table}" section is not a list). Nothing has been changed.`,
      );
    }
    counts[table] = rows.length;
  }

  const unknown = Object.keys(backup.data).filter((k) => !TABLES.includes(k as TableName));
  if (unknown.length) warnings.push(`Ignoring unrecognised sections: ${unknown.join(', ')}.`);

  return {
    backup,
    summary: {
      exportedAt: backup.exportedAt ?? 'unknown date',
      counts,
      hasFiles: Array.isArray(backup.files) && backup.files.length > 0,
      warnings,
    },
  };
}

/** Rows missing an `id` cannot be stored; they are dropped and reported. */
function validRows(rows: unknown[], table: TableName): unknown[] {
  if (table === 'settings') {
    return rows
      .filter((r): r is Record<string, unknown> => !!r && typeof r === 'object')
      .map((r) => ({ ...DEFAULT_SETTINGS, ...r, id: 1 }));
  }
  return rows.filter(
    (r): r is Record<string, unknown> =>
      !!r && typeof r === 'object' && typeof (r as { id?: unknown }).id === 'string',
  );
}

/* -------------------------------------------------------------------------- *
 * Import
 * -------------------------------------------------------------------------- */

export interface ImportResult {
  imported: Record<string, number>;
  skipped: number;
}

/**
 * Restores a backup.
 *
 * `replace` wipes everything first (a true restore); otherwise records are
 * merged by primary key, which is what you want when moving data between two
 * devices that have both been used.
 */
export async function importBackup(backup: BackupFile, replace: boolean): Promise<ImportResult> {
  return withDb(async () => {
    const imported: Record<string, number> = {};
    let skipped = 0;

    await db.transaction('rw', db.tables, async () => {
      if (replace) {
        await Promise.all(db.tables.map((t) => t.clear()));
      }

      for (const table of TABLES) {
        const rows = backup.data[table];
        if (!Array.isArray(rows)) continue;
        const clean = validRows(rows, table);
        skipped += rows.length - clean.length;
        if (clean.length) {
          // `bulkPut` upserts, which is exactly the merge semantics we want.
          await (db[table] as unknown as { bulkPut: (r: unknown[]) => Promise<unknown> }).bulkPut(clean);
        }
        imported[table] = clean.length;
      }

      if (Array.isArray(backup.files)) {
        const files: StoredFile[] = [];
        for (const file of backup.files) {
          if (!file?.id || typeof file.data !== 'string') {
            skipped += 1;
            continue;
          }
          try {
            const blob = base64ToBlob(file.data, file.mime || 'application/octet-stream');
            files.push({
              id: file.id,
              name: file.name ?? 'file',
              mime: file.mime ?? blob.type,
              size: file.size ?? blob.size,
              blob,
              createdAt: Date.now(),
            });
          } catch {
            skipped += 1;
          }
        }
        if (files.length) await db.files.bulkPut(files);
        imported.files = files.length;
      }
    });

    return { imported, skipped };
  });
}

export async function readFileAsText(file: File): Promise<string> {
  return file.text();
}

/* -------------------------------------------------------------------------- *
 * Storage estimate
 * -------------------------------------------------------------------------- */

export async function storageEstimate(): Promise<{ usage: number; quota: number } | null> {
  if (!navigator.storage?.estimate) return null;
  try {
    const estimate = await navigator.storage.estimate();
    return { usage: estimate.usage ?? 0, quota: estimate.quota ?? 0 };
  } catch {
    return null;
  }
}

/**
 * Asks the browser to make storage persistent, so an aggressive cache eviction
 * cannot silently drop a term's worth of notes.
 */
export async function requestPersistence(): Promise<boolean> {
  if (!navigator.storage?.persist) return false;
  try {
    if (await navigator.storage.persisted?.()) return true;
    return await navigator.storage.persist();
  } catch {
    return false;
  }
}
