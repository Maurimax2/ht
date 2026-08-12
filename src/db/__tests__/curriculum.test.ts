import { describe, expect, it } from 'vitest';
import { YEAR_2_CURRICULUM, curriculumForSemester, curriculumTopics } from '../curriculum';

/**
 * These assertions lock the curriculum to what the student actually gave.
 * If someone "improves" it by inventing a subject or dropping one, this fails.
 */
describe('Year 2 curriculum', () => {
  it('has exactly the six Semester 1 subjects, in order', () => {
    expect(curriculumForSemester(1).map((s) => s.name)).toEqual([
      'Anatomy',
      'Physiology',
      'Histology',
      'Biochemistry',
      'Module Santé',
      'English',
    ]);
  });

  it('has exactly the four Semester 2 subjects, in order', () => {
    expect(curriculumForSemester(2).map((s) => s.name)).toEqual([
      'Anatomy',
      'Physiology',
      'Embryology',
      'Biophysics',
    ]);
  });

  const topicsOf = (key: string) =>
    YEAR_2_CURRICULUM.find((s) => s.key === key)!.topics.map((t) => t.name);

  it('carries the exact Semester 1 topic lists', () => {
    expect(topicsOf('y2-s1-anatomy')).toEqual(['Neuroanatomy', 'Head', 'Neck']);
    expect(topicsOf('y2-s1-physiology')).toEqual(['Endocrine Physiology', 'Renal Physiology']);
    expect(topicsOf('y2-s1-histology')).toEqual([
      'Urinary System',
      'Digestive Accessory Glands',
      'Respiratory System',
      'Skin and Appendages',
      'Digestive System',
      'Endocrine System',
      'Lymphoid System',
    ]);
  });

  it('carries the exact Semester 2 topic lists', () => {
    expect(topicsOf('y2-s2-anatomy')).toEqual(['Kidney', 'Pelvis / Urogenital Anatomy']);
    expect(topicsOf('y2-s2-physiology')).toEqual(['Neurophysiology']);
    expect(topicsOf('y2-s2-embryology')).toEqual(['All Systems']);
    expect(topicsOf('y2-s2-biophysics')).toEqual(['Radioactive Atoms / Radioactivity']);
  });

  it('keeps Biochemistry split by professor as sections, not fabricated topics', () => {
    const biochem = YEAR_2_CURRICULUM.find((s) => s.key === 'y2-s1-biochemistry')!;
    expect(biochem.topics.map((t) => t.professor)).toEqual(['Prof. Kebir', 'Prof. Khadjetou Ba']);
    expect(biochem.topics.every((t) => t.kind === 'section')).toBe(true);
  });

  it('treats "All Systems" as an expandable area, not a studiable topic', () => {
    const embryo = YEAR_2_CURRICULUM.find((s) => s.key === 'y2-s2-embryology')!;
    expect(embryo.topics[0].kind).toBe('section');
  });

  it('leaves Module Santé and English open for later content', () => {
    for (const key of ['y2-s1-module-sante', 'y2-s1-english']) {
      const subject = YEAR_2_CURRICULUM.find((s) => s.key === key)!;
      expect(subject.topics.every((t) => t.kind === 'section')).toBe(true);
    }
  });

  it('excludes sections from the studiable topic list', () => {
    const names = curriculumTopics().map((t) => t.topic.name);
    expect(names).toContain('Renal Physiology');
    expect(names).not.toContain('Prof. Kebir');
    expect(names).not.toContain('All Systems');
  });

  it('gives every subject and topic a unique stable key', () => {
    const keys = YEAR_2_CURRICULUM.flatMap((s) => [s.key, ...s.topics.map((t) => t.key)]);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('assigns every subject artwork and a palette slot', () => {
    for (const subject of YEAR_2_CURRICULUM) {
      expect(subject.artKey).toBeTruthy();
      expect(subject.colorSlot).toBeGreaterThanOrEqual(0);
      expect(subject.colorSlot).toBeLessThan(8);
    }
  });
});
