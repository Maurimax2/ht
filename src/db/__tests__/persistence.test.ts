import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../db';
import { clearAllData, getSettings, listChapters, listSubjects, updateSettings } from '../repo';
import { ensureCurriculum, restoreCurriculum, seedCurriculum } from '../seed';
import { exportBackup, importBackup, inspectBackup } from '../backup';
import { YEAR_2_CURRICULUM } from '../curriculum';

beforeEach(async () => {
  await clearAllData();
});

describe('curriculum seeding', () => {
  it('loads the whole Year 2 curriculum on first launch', async () => {
    await ensureCurriculum();
    const subjects = await listSubjects();
    const chapters = await listChapters();

    expect(subjects).toHaveLength(YEAR_2_CURRICULUM.length);
    expect(chapters).toHaveLength(YEAR_2_CURRICULUM.reduce((n, s) => n + s.topics.length, 0));
    expect(subjects.filter((s) => s.semester === 1)).toHaveLength(6);
    expect(subjects.filter((s) => s.semester === 2)).toHaveLength(4);
    // Anatomy exists twice — once per semester — with independent records.
    expect(subjects.filter((s) => s.name === 'Anatomy')).toHaveLength(2);
  });

  it('creates the summer period as active and both semesters as upcoming', async () => {
    await ensureCurriculum();
    const periods = await db.periods.toArray();
    expect(periods).toHaveLength(3);
    expect(periods.filter((p) => p.status === 'active')).toHaveLength(1);
    expect(periods.find((p) => p.status === 'active')!.type).toBe('summer');
    expect(periods.filter((p) => p.type === 'semester' && p.status === 'upcoming')).toHaveLength(2);
  });

  it('is idempotent — running it again adds nothing', async () => {
    await ensureCurriculum();
    const before = await listChapters();
    await ensureCurriculum();
    await ensureCurriculum();
    expect(await listChapters()).toHaveLength(before.length);
  });

  it('never overwrites the student\'s edits', async () => {
    await ensureCurriculum();
    const renal = (await listChapters()).find((c) => c.curriculumKey === 'y2-s1-physio-renal')!;
    await db.chapters.update(renal.id, {
      name: 'Renal Physiology (Prof. notes)',
      estimatedHours: 20,
      targetDate: '2026-09-01',
    });

    await seedCurriculum('2026/2027');

    const after = await db.chapters.get(renal.id);
    expect(after!.name).toBe('Renal Physiology (Prof. notes)');
    expect(after!.estimatedHours).toBe(20);
    expect(after!.targetDate).toBe('2026-09-01');
  });

  it('restores only what was deleted', async () => {
    await ensureCurriculum();
    const chapters = await listChapters();
    const victim = chapters.find((c) => c.curriculumKey === 'y2-s1-anatomy-neck')!;
    await db.chapters.delete(victim.id);

    const result = await restoreCurriculum();
    expect(result.chaptersAdded).toBe(1);
    expect(result.subjectsAdded).toBe(0);
    expect((await listChapters()).length).toBe(chapters.length);
  });
});

describe('backup round trip', () => {
  it('exports and restores every table faithfully', async () => {
    await ensureCurriculum();
    await updateSettings({ name: 'Test Student', dailyTargetMinutes: 240 });
    const subjectsBefore = await listSubjects();
    const chaptersBefore = await listChapters();

    const backup = await exportBackup(false);
    expect(backup.counts.subjects).toBe(subjectsBefore.length);

    await clearAllData();
    expect(await listSubjects()).toHaveLength(0);

    await importBackup(backup, true);
    expect(await listSubjects()).toHaveLength(subjectsBefore.length);
    expect(await listChapters()).toHaveLength(chaptersBefore.length);
    expect((await getSettings()).name).toBe('Test Student');
    expect((await getSettings()).dailyTargetMinutes).toBe(240);
  });

  it('round-trips binary attachments', async () => {
    const blob = new Blob([new Uint8Array([1, 2, 3, 4, 250, 251])], { type: 'application/pdf' });
    await db.files.put({ id: 'f1', name: 'notes.pdf', mime: 'application/pdf', size: blob.size, blob, createdAt: 0 });

    const backup = await exportBackup(true);
    await clearAllData();
    await importBackup(backup, true);

    const restored = await db.files.get('f1');
    expect(restored).toBeDefined();
    const bytes = new Uint8Array(await restored!.blob.arrayBuffer());
    expect([...bytes]).toEqual([1, 2, 3, 4, 250, 251]);
  });

  it('merges without destroying existing records', async () => {
    await ensureCurriculum();
    const backup = await exportBackup(false);
    const countBefore = (await listChapters()).length;
    await importBackup(backup, false);
    expect((await listChapters()).length).toBe(countBefore);
  });
});

describe('import safety', () => {
  it('rejects a file that is not JSON', () => {
    expect(() => inspectBackup('not json at all')).toThrow(/valid backup/i);
  });

  it('rejects a foreign JSON file', () => {
    expect(() => inspectBackup(JSON.stringify({ hello: 'world' }))).toThrow(/not created by this app/i);
  });

  it('rejects a backup from a newer version', () => {
    expect(() =>
      inspectBackup(JSON.stringify({ format: 'anaja-study-backup', version: 99, data: {} })),
    ).toThrow(/newer version/i);
  });

  it('rejects a corrupted table and leaves the database untouched', async () => {
    await ensureCurriculum();
    const before = (await listChapters()).length;
    expect(() =>
      inspectBackup(
        JSON.stringify({ format: 'anaja-study-backup', version: 1, data: { chapters: 'oops' } }),
      ),
    ).toThrow(/corrupted/i);
    expect((await listChapters()).length).toBe(before);
  });

  it('drops records with no id rather than failing the whole import', async () => {
    const { backup } = inspectBackup(
      JSON.stringify({
        format: 'anaja-study-backup',
        version: 1,
        exportedAt: '2026-08-12',
        data: { subjects: [{ id: 'ok', name: 'Kept', semester: 1, year: 2 }, { name: 'No id' }] },
      }),
    );
    const result = await importBackup(backup, true);
    expect(result.imported.subjects).toBe(1);
    expect(result.skipped).toBe(1);
  });
});

describe('deleting a subject', () => {
  it('removes its topics but keeps notes and questions, merely unlinked', async () => {
    await ensureCurriculum();
    const physio = (await listSubjects()).find((s) => s.curriculumKey === 'y2-s1-physiology')!;
    const renal = (await listChapters()).find((c) => c.curriculumKey === 'y2-s1-physio-renal')!;

    await db.notes.put({
      id: 'n1', title: 'GFR', html: '', text: 'gfr', subjectId: physio.id, chapterId: renal.id,
      tags: [], pinned: false, createdAt: 0, updatedAt: 0,
    });
    await db.questions.put({
      id: 'q1', stem: '?', options: ['a', 'b'], correct: [0], explanation: '',
      subjectId: physio.id, chapterId: renal.id, difficulty: 3, tags: [], source: '', createdAt: 0, updatedAt: 0,
    });

    const { deleteSubject } = await import('../repo');
    await deleteSubject(physio.id);

    expect(await db.subjects.get(physio.id)).toBeUndefined();
    expect(await db.chapters.get(renal.id)).toBeUndefined();

    const note = await db.notes.get('n1');
    const question = await db.questions.get('q1');
    expect(note).toBeDefined();
    expect(note!.subjectId).toBeUndefined();
    expect(question).toBeDefined();
    expect(question!.chapterId).toBeUndefined();
  });
});
