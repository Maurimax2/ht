import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Button,
  Card,
  ChipGroup,
  EmptyState,
  Field,
  Input,
  ProgressBar,
  SectionHeader,
  Sheet,
  useToast,
} from '@/components/ui/primitives';
import { Icon, type IconName } from '@/components/ui/Icon';
import { Page, PageHeader, Row } from '@/components/ui/layout';
import { SubjectCover } from '@/components/SubjectArt';
import { plural } from '@/lib/format';
import { SUBJECT_COLORS } from '@/lib/format';
import { useChapters, useSettings, useSubjects } from '@/hooks/useData';
import { createSubject } from '@/db/repo';
import { makeSubject } from '@/db/defaults';
import { subjectProgress, subjectMastery, isStudiable } from '@/domain/mastery';
import { semesterLabel } from '@/db/curriculum';
import type { SemesterNumber } from '@/db/types';

/**
 * The curriculum screen.
 *
 * Year 2, split by semester, exactly as it is taught. Subjects that run in
 * both semesters appear under each, because their topics and progress really
 * are separate.
 *
 * The secondary links at the bottom are the rest of the knowledge system —
 * notes, resources, questions and so on — kept out of the way so this screen
 * stays what it should be: the curriculum.
 */
export default function Library() {
  const navigate = useNavigate();
  const toast = useToast();
  const settings = useSettings();
  const subjects = useSubjects();
  const chapters = useChapters();
  const [semester, setSemester] = useState<SemesterNumber>(1);
  const [showAdd, setShowAdd] = useState(false);

  const shown = useMemo(
    () => subjects.filter((s) => !s.archived && s.semester === semester),
    [subjects, semester],
  );

  return (
    <Page>
      <PageHeader
        eyebrow={`Year ${settings.degreeYear} of ${settings.degreeLength}${settings.academicYear ? ` · ${settings.academicYear}` : ''}`}
        title="Curriculum"
        actions={
          <Button size="sm" icon="plus" onClick={() => setShowAdd(true)}>
            Subject
          </Button>
        }
      />

      <ChipGroup
        className="mb-4"
        value={semester}
        onChange={(v) => setSemester(v)}
        options={[
          { value: 1 as SemesterNumber, label: semesterLabel(1) },
          { value: 2 as SemesterNumber, label: semesterLabel(2) },
        ]}
      />

      {shown.length === 0 ? (
        <Card padded={false} className="mb-6">
          <EmptyState
            icon="library"
            title={`Nothing in ${semesterLabel(semester)}`}
            body="Your Year 2 curriculum ships with the app. If this is empty, restore it from Settings → Data."
            action={
              <Button variant="primary" onClick={() => navigate('/settings/data')}>
                Open data settings
              </Button>
            }
          />
        </Card>
      ) : (
        <div className="mb-8 space-y-3">
          {shown.map((subject) => {
            const own = chapters.filter((c) => c.subjectId === subject.id);
            const topics = own.filter(isStudiable);
            const sections = own.filter((c) => c.kind === 'section');
            const progress = subjectProgress(own);
            const mastery = subjectMastery(own);

            return (
              <Card
                key={subject.id}
                padded={false}
                interactive
                className="cursor-pointer overflow-hidden"
                onClick={() => navigate(`/library/subjects/${subject.id}`)}
              >
                <SubjectCover artKey={subject.artKey} color={subject.color} height="h-20" />
                <div className="p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h2 className="text-[1.1rem] font-semibold leading-tight">{subject.name}</h2>
                      <p className="mt-1 text-[0.82rem] text-ink-3">
                        {topics.length
                          ? plural(topics.length, 'topic')
                          : sections.length
                            ? `${plural(sections.length, 'section')} — add content`
                            : 'No topics yet'}
                        {mastery > 0 ? ` · ${mastery}% mastery` : ''}
                      </p>
                    </div>
                    <Icon name="chevronRight" size={18} className="mt-1 shrink-0 text-ink-3" />
                  </div>

                  {topics.length ? (
                    <>
                      <div className="mt-3 flex items-baseline justify-between text-[0.78rem]">
                        <span className="text-ink-3">Progress</span>
                        <span className="tnum font-medium">{progress}%</span>
                      </div>
                      <ProgressBar className="mt-1.5" value={progress / 100} height="h-1.5" />
                    </>
                  ) : null}

                  {subject.notes ? (
                    <p className="mt-2.5 text-[0.79rem] leading-snug text-ink-3">{subject.notes}</p>
                  ) : null}
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* --------------------------- knowledge system -------------------- */}
      <section>
        <SectionHeader title="Knowledge" />
        <Card padded={false} className="divide-y divide-line">
          {(
            [
              ['/library/notes', 'note', 'Notes', 'Rich notes linked to topics and concepts'],
              ['/library/resources', 'archive', 'Resources', 'PDFs, images, video and links'],
              ['/library/concepts', 'graph', 'Concepts', 'The concept map and its relationships'],
              ['/library/questions', 'question', 'Question bank', 'Your MCQs by subject and topic'],
              ['/library/mistakes', 'alert', 'My mistakes', 'Every question you got wrong'],
              ['/library/exams', 'target', 'Exams', 'Countdowns, scope and readiness'],
              ['/library/clinical', 'stethoscope', 'Clinical logbook', 'Placements, skills and reflection'],
              ['/library/voice', 'mic', 'Voice notes', 'Quick spoken capture'],
            ] as Array<[string, IconName, string, string]>
          ).map(([to, icon, label, hint]) => (
            <Row
              key={to}
              to={to}
              trailing={<Icon name="chevronRight" size={16} className="text-ink-3" />}
            >
              <span className="flex items-center gap-3">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-surface-2 text-ink-2">
                  <Icon name={icon} size={16} />
                </span>
                <span className="min-w-0">
                  <span className="block text-[0.92rem] font-medium">{label}</span>
                  <span className="block truncate text-[0.78rem] text-ink-3">{hint}</span>
                </span>
              </span>
            </Row>
          ))}
        </Card>
      </section>

      <AddSubjectSheet
        open={showAdd}
        semester={semester}
        onClose={() => setShowAdd(false)}
        onAdd={async (name, sem, colorSlot) => {
          await createSubject(
            makeSubject({
              name,
              semester: sem,
              year: settings.degreeYear,
              academicYear: settings.academicYear,
              color: SUBJECT_COLORS[colorSlot] ?? SUBJECT_COLORS[0],
              order: subjects.length,
            }),
          );
          toast.push(`${name} added to ${semesterLabel(sem)}.`, 'neutral');
          setShowAdd(false);
        }}
      />
    </Page>
  );
}

function AddSubjectSheet({
  open,
  onClose,
  onAdd,
  semester,
}: {
  open: boolean;
  onClose: () => void;
  onAdd: (name: string, semester: SemesterNumber, colorSlot: number) => Promise<void>;
  semester: SemesterNumber;
}) {
  const [name, setName] = useState('');
  const [sem, setSem] = useState<SemesterNumber>(semester);
  const [slot, setSlot] = useState(0);

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Add a subject"
      description="For anything outside the seeded curriculum."
      size="sm"
    >
      <Field label="Name">
        <Input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="e.g. Immunology"
          data-autofocus
        />
      </Field>
      <Field className="mt-3" label="Semester">
        <ChipGroup
          value={sem}
          onChange={(v) => setSem(v)}
          options={[
            { value: 1 as SemesterNumber, label: semesterLabel(1) },
            { value: 2 as SemesterNumber, label: semesterLabel(2) },
          ]}
        />
      </Field>
      <Field className="mt-3" label="Colour">
        <div className="flex flex-wrap gap-2">
          {SUBJECT_COLORS.map((color, index) => (
            <button
              key={color}
              type="button"
              aria-label={`Colour ${index + 1}`}
              onClick={() => setSlot(index)}
              className={
                index === slot
                  ? 'h-9 w-9 rounded-full ring-2 ring-accent ring-offset-2 ring-offset-[rgb(var(--c-surface))]'
                  : 'h-9 w-9 rounded-full'
              }
              style={{ backgroundColor: color }}
            />
          ))}
        </div>
      </Field>
      <Button
        className="mt-5"
        block
        variant="primary"
        disabled={!name.trim()}
        onClick={() => void onAdd(name.trim(), sem, slot)}
      >
        Add subject
      </Button>
    </Sheet>
  );
}
