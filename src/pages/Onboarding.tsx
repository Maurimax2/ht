import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Badge,
  Button,
  Card,
  Checkbox,
  ChipGroup,
  Field,
  Input,
  ProgressBar,
  Textarea,
  useToast,
} from '@/components/ui/primitives';
import { Icon } from '@/components/ui/Icon';
import { SubjectArt } from '@/components/SubjectArt';
import { cn } from '@/lib/cn';
import {
  addDaysKey,
  daysBetween,
  formatDateKey,
  monthLabel,
  todayKey,
  toMonthKey,
  toWeekKey,
} from '@/lib/date';
import { formatMinutes, plural } from '@/lib/format';
import { newId } from '@/lib/id';
import { DEGREE_LENGTH, DEGREE_YEAR, semesterLabel } from '@/db/curriculum';
import {
  defaultAcademicYearLabel,
  defaultPeriodSetup,
  ensureCurriculum,
  seedPeriods,
  type PeriodSetup,
} from '@/db/seed';
import { defaultStudyBlocks, makeGoal, monthlyGoalTemplates, monthKeysBetween } from '@/db/defaults';
import { createGoals, updateChapter, updateSettings } from '@/db/repo';
import { useChapters, useSettings, useSubjects } from '@/hooks/useData';
import { autoScheduleChapters } from '@/domain/roadmap';
import { isStudiable } from '@/domain/mastery';
import type { Chapter, DateKey, Strictness, StudyBlock, Subject } from '@/db/types';

/**
 * Onboarding.
 *
 * The point of these ten steps is *not* data entry — the Year 2 curriculum is
 * already loaded before the first screen paints. The steps exist to answer the
 * five questions the app is built around: when does the summer end, what am I
 * covering in it, by when, what am I aiming for each month, and how much time
 * do I actually have. Everything is skippable and the position is saved after
 * each step, so an interrupted setup resumes exactly where it stopped.
 */

const STEPS = [
  'Welcome',
  'Academic period',
  'Your curriculum',
  'Summer topics',
  'Timeline',
  'Monthly goals',
  'Weekly target',
  'Availability',
  'Study preferences',
  'Your objective',
] as const;

export default function Onboarding() {
  const navigate = useNavigate();
  const toast = useToast();
  const settings = useSettings();
  const subjects = useSubjects();
  const chapters = useChapters();

  const [step, setStep] = useState(0);
  const [seeding, setSeeding] = useState(true);

  /* Draft state — written to the database at the end of each relevant step. */
  const [name, setName] = useState('');
  const [university, setUniversity] = useState('');
  const [periodSetup, setPeriodSetup] = useState<PeriodSetup>(() => defaultPeriodSetup());
  const [selectedTopics, setSelectedTopics] = useState<Set<string>>(new Set());
  const [timeline, setTimeline] = useState<Map<string, { start: DateKey; target: DateKey }>>(new Map());
  const [monthlyPicks, setMonthlyPicks] = useState<Set<string>>(new Set(['0', '1']));
  const [monthlyHours, setMonthlyHours] = useState(90);
  const [weeklyHours, setWeeklyHours] = useState(12);
  const [blocks, setBlocks] = useState<StudyBlock[]>(() => defaultStudyBlocks());
  const [dailyMinimum, setDailyMinimum] = useState(60);
  const [dailyTarget, setDailyTarget] = useState(180);
  const [dailyExcellent, setDailyExcellent] = useState(300);
  const [sessionLength, setSessionLength] = useState(45);
  const [strictness, setStrictness] = useState<Strictness>('balanced');
  const [objective, setObjective] = useState('Become one of the top students in my promotion.');
  const [objectiveNotes, setObjectiveNotes] = useState('');

  /* The curriculum is seeded before anything is shown, so step 3 has content. */
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      await ensureCurriculum();
      if (!cancelled) setSeeding(false);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  /* Resume a partially finished setup. */
  useEffect(() => {
    if (settings.onboardingStep > 0 && step === 0) setStep(settings.onboardingStep);
    if (settings.name && !name) setName(settings.name);
    if (settings.university && !university) setUniversity(settings.university);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings.onboardingStep, settings.name, settings.university]);

  const studiable = useMemo(() => chapters.filter(isStudiable), [chapters]);
  const summerChapters = useMemo(
    () => studiable.filter((c) => selectedTopics.has(c.id)),
    [studiable, selectedTopics],
  );

  const goTo = async (next: number) => {
    const clamped = Math.max(0, Math.min(STEPS.length - 1, next));
    setStep(clamped);
    await updateSettings({ onboardingStep: clamped });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const finish = async () => {
    try {
      await seedPeriods(periodSetup);

      // Persist the chosen timeline onto the real chapter records.
      for (const [chapterId, range] of timeline) {
        await updateChapter(chapterId, {
          startDate: range.start,
          targetDate: range.target,
          status: 'planned',
        });
      }

      // Monthly goals across every month the summer touches.
      const months = monthKeysBetween(
        periodSetup.summerStart,
        addDaysKey(periodSetup.universityStart, -1),
      );
      const goals = [];
      for (const month of months) {
        const templates = monthlyGoalTemplates(month);
        for (const [index, template] of templates.entries()) {
          if (!monthlyPicks.has(String(index))) continue;
          goals.push(
            makeGoal({
              ...template,
              scope: 'month',
              target: template.metric === 'focus_minutes' ? monthlyHours * 60 : template.target,
              order: index,
            }),
          );
        }
        // A chapter-linked goal per month, built from the topics actually
        // scheduled to finish in it — this is what makes the cascade real.
        const chaptersThisMonth = [...timeline.entries()]
          .filter(([, r]) => r.target.slice(0, 7) === month)
          .map(([id]) => id);
        if (chaptersThisMonth.length) {
          goals.push(
            makeGoal({
              scope: 'month',
              periodKey: month,
              title: `Complete ${plural(chaptersThisMonth.length, 'planned topic')}`,
              category: 'academic',
              metric: 'chapters_completed',
              target: chaptersThisMonth.length,
              unit: 'topics',
              chapterIds: chaptersThisMonth,
              priority: 5,
              order: -1,
            }),
          );
        }
      }

      // The first weekly focus goal, so the week screen is alive immediately.
      goals.push(
        makeGoal({
          scope: 'week',
          periodKey: toWeekKey(todayKey(), settings.firstDayOfWeek),
          title: 'Focused hours this week',
          category: 'study',
          metric: 'focus_minutes',
          target: weeklyHours * 60,
          unit: 'min',
          priority: 4,
        }),
      );

      if (goals.length) await createGoals(goals);

      await updateSettings({
        name: name.trim(),
        university: university.trim(),
        academicYear: settings.academicYear || defaultAcademicYearLabel(),
        degreeYear: DEGREE_YEAR,
        degreeLength: DEGREE_LENGTH,
        summerTopicIds: [...selectedTopics],
        studyBlocks: blocks,
        dailyMinimumMinutes: dailyMinimum,
        dailyTargetMinutes: dailyTarget,
        dailyExcellentMinutes: dailyExcellent,
        defaultSessionMinutes: sessionLength,
        strictness,
        longTermObjective: objective.trim(),
        longTermNotes: objectiveNotes.trim(),
        onboardingCompleted: true,
        onboardingStep: STEPS.length - 1,
      });

      navigate('/', { replace: true });
    } catch {
      toast.push('We could not finish setup. Your data is safe — try again.', 'danger');
    }
  };

  if (seeding) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-bg px-6">
        <div className="text-center">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-accent-soft text-accent">
            <Icon name="flask" size={24} />
          </div>
          <p className="text-[0.92rem] text-ink-2">Loading your Year {DEGREE_YEAR} curriculum…</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-dvh bg-bg">
      <div className="mx-auto w-full max-w-2xl px-4 pb-32 pt-6 sm:px-6">
        {/* ------------------------------ progress ------------------------ */}
        <div className="mb-6">
          <div className="mb-2 flex items-baseline justify-between">
            <span className="text-[0.72rem] font-semibold uppercase tracking-[0.09em] text-ink-3">
              Step {step + 1} of {STEPS.length}
            </span>
            <span className="text-[0.8rem] font-medium text-ink-2">{STEPS[step]}</span>
          </div>
          <ProgressBar value={(step + 1) / STEPS.length} height="h-1" />
        </div>

        {step === 0 ? (
          <StepWelcome
            name={name}
            setName={setName}
            university={university}
            setUniversity={setUniversity}
          />
        ) : null}

        {step === 1 ? <StepPeriod setup={periodSetup} onChange={setPeriodSetup} /> : null}

        {step === 2 ? <StepCurriculum subjects={subjects} chapters={chapters} /> : null}

        {step === 3 ? (
          <StepSummerTopics
            subjects={subjects}
            chapters={studiable}
            selected={selectedTopics}
            onChange={setSelectedTopics}
          />
        ) : null}

        {step === 4 ? (
          <StepTimeline
            chapters={summerChapters}
            subjects={subjects}
            setup={periodSetup}
            timeline={timeline}
            onChange={setTimeline}
          />
        ) : null}

        {step === 5 ? (
          <StepMonthlyGoals
            setup={periodSetup}
            picks={monthlyPicks}
            onPicks={setMonthlyPicks}
            hours={monthlyHours}
            onHours={setMonthlyHours}
          />
        ) : null}

        {step === 6 ? (
          <StepWeekly hours={weeklyHours} onHours={setWeeklyHours} chapters={summerChapters} />
        ) : null}

        {step === 7 ? <StepAvailability blocks={blocks} onChange={setBlocks} /> : null}

        {step === 8 ? (
          <StepPreferences
            dailyMinimum={dailyMinimum}
            setDailyMinimum={setDailyMinimum}
            dailyTarget={dailyTarget}
            setDailyTarget={setDailyTarget}
            dailyExcellent={dailyExcellent}
            setDailyExcellent={setDailyExcellent}
            sessionLength={sessionLength}
            setSessionLength={setSessionLength}
            strictness={strictness}
            setStrictness={setStrictness}
          />
        ) : null}

        {step === 9 ? (
          <StepObjective
            objective={objective}
            setObjective={setObjective}
            notes={objectiveNotes}
            setNotes={setObjectiveNotes}
            summerChapters={summerChapters}
            timeline={timeline}
            setup={periodSetup}
            dailyTarget={dailyTarget}
          />
        ) : null}
      </div>

      {/* ------------------------------ actions --------------------------- */}
      <div className="fixed inset-x-0 bottom-0 border-t border-line bg-surface/95 backdrop-blur-md">
        <div className="mx-auto flex w-full max-w-2xl gap-2 px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-6">
          {step > 0 ? (
            <Button icon="chevronLeft" onClick={() => void goTo(step - 1)}>
              Back
            </Button>
          ) : null}
          {step > 0 && step < STEPS.length - 1 ? (
            <Button variant="ghost" onClick={() => void goTo(step + 1)}>
              Skip
            </Button>
          ) : null}
          <div className="flex-1" />
          {step < STEPS.length - 1 ? (
            <Button variant="primary" iconRight="arrowRight" onClick={() => void goTo(step + 1)}>
              Continue
            </Button>
          ) : (
            <Button variant="primary" icon="check" onClick={() => void finish()}>
              Build my roadmap
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}

/* ========================================================================== *
 * Step 1 — Welcome
 * ========================================================================== */

function StepWelcome({
  name,
  setName,
  university,
  setUniversity,
}: {
  name: string;
  setName: (v: string) => void;
  university: string;
  setUniversity: (v: string) => void;
}) {
  return (
    <div className="animate-slide-up">
      <div className="mb-6">
        <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-accent text-accent-ink">
          <Icon name="flask" size={24} />
        </div>
        <h1 className="text-[1.75rem] font-semibold leading-tight tracking-[-0.025em]">
          Let's build your academic roadmap.
        </h1>
        <p className="mt-3 text-[0.98rem] leading-relaxed text-ink-2">
          Before we start tracking your study, let's decide what you want to accomplish before
          university starts.
        </p>
      </div>

      <Card className="mb-4">
        <div className="flex items-start gap-3">
          <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-ok/12 text-ok">
            <Icon name="check" size={16} />
          </span>
          <div>
            <p className="text-[0.92rem] font-medium">
              Your Year {DEGREE_YEAR} curriculum is already loaded.
            </p>
            <p className="mt-1 text-[0.85rem] leading-relaxed text-ink-2">
              Both semesters, every subject and every topic. You'll review it in a moment — nothing
              to type in.
            </p>
          </div>
        </div>
      </Card>

      <div className="space-y-4">
        <Field label="What should the app call you?" hint="Used in the greeting. Optional.">
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name" />
        </Field>
        <Field label="University" hint="Optional.">
          <Input
            value={university}
            onChange={(e) => setUniversity(e.target.value)}
            placeholder="Faculty of Medicine"
          />
        </Field>
      </div>
    </div>
  );
}

/* ========================================================================== *
 * Step 2 — Academic period
 * ========================================================================== */

function StepPeriod({
  setup,
  onChange,
}: {
  setup: PeriodSetup;
  onChange: (s: PeriodSetup) => void;
}) {
  const days = Math.max(0, daysBetween(setup.summerStart, setup.universityStart));
  const set = (patch: Partial<PeriodSetup>) => onChange({ ...setup, ...patch });

  return (
    <div className="animate-slide-up">
      <StepHeading
        title="When does your summer end?"
        body={`You are on summer break, preparing for Year ${DEGREE_YEAR}. University resumes in early October — adjust these if your dates differ.`}
      />

      <Card className="mb-4">
        <div className="flex items-baseline gap-2">
          <span className="tnum text-[2.4rem] font-semibold leading-none text-accent">{days}</span>
          <span className="text-[0.95rem] text-ink-2">days of preparation</span>
        </div>
        <p className="mt-2 text-[0.84rem] text-ink-3">
          {Math.floor(days / 7)} weeks · {formatDateKey(setup.summerStart, 'dmy', true)} →{' '}
          {formatDateKey(setup.universityStart, 'dmy', true)}
        </p>
      </Card>

      <div className="space-y-4">
        <Field label="Summer starts" required>
          <Input
            type="date"
            value={setup.summerStart}
            onChange={(e) => set({ summerStart: e.target.value })}
          />
        </Field>
        <Field label="University resumes" hint="Defaults to early October — change it freely." required>
          <Input
            type="date"
            value={setup.universityStart}
            onChange={(e) =>
              set({ universityStart: e.target.value, semester1Start: e.target.value })
            }
          />
        </Field>

        <details className="rounded-md border border-line bg-surface p-3">
          <summary className="cursor-pointer text-[0.88rem] font-medium">
            Semester dates (optional)
          </summary>
          <p className="mt-2 text-[0.82rem] text-ink-3">
            Only needed if you already know them. The app will switch from summer mode to Semester 1
            automatically on the start date.
          </p>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <Field label="Semester 1 starts">
              <Input
                type="date"
                value={setup.semester1Start ?? ''}
                onChange={(e) => set({ semester1Start: e.target.value })}
              />
            </Field>
            <Field label="Semester 1 ends">
              <Input
                type="date"
                value={setup.semester1End ?? ''}
                onChange={(e) => set({ semester1End: e.target.value })}
              />
            </Field>
            <Field label="Semester 2 starts">
              <Input
                type="date"
                value={setup.semester2Start ?? ''}
                onChange={(e) => set({ semester2Start: e.target.value })}
              />
            </Field>
            <Field label="Semester 2 ends">
              <Input
                type="date"
                value={setup.semester2End ?? ''}
                onChange={(e) => set({ semester2End: e.target.value })}
              />
            </Field>
          </div>
        </details>
      </div>
    </div>
  );
}

/* ========================================================================== *
 * Step 3 — Curriculum review
 * ========================================================================== */

function StepCurriculum({ subjects, chapters }: { subjects: Subject[]; chapters: Chapter[] }) {
  const [semester, setSemester] = useState<1 | 2>(1);
  const shown = subjects.filter((s) => s.semester === semester);

  return (
    <div className="animate-slide-up">
      <StepHeading
        title={`Your Year ${DEGREE_YEAR} curriculum`}
        body="Already loaded, split across both semesters. You can rename, retime, add or remove anything later — this is just so you can see it."
      />

      <ChipGroup
        className="mb-4"
        value={semester}
        onChange={(v) => setSemester(v)}
        options={[
          { value: 1, label: semesterLabel(1) },
          { value: 2, label: semesterLabel(2) },
        ]}
      />

      <div className="space-y-3">
        {shown.map((subject) => {
          const topics = chapters.filter((c) => c.subjectId === subject.id);
          return (
            <Card key={subject.id} padded={false} className="overflow-hidden">
              <div className="flex">
                <div
                  className="relative w-20 shrink-0 overflow-hidden"
                  style={{ backgroundColor: `color-mix(in srgb, ${subject.color} 12%, transparent)` }}
                >
                  <div className="absolute inset-0 opacity-80">
                    <SubjectArt artKey={subject.artKey} color={subject.color} />
                  </div>
                </div>
                <div className="min-w-0 flex-1 p-3.5">
                  <div className="flex items-center gap-2">
                    <h3 className="text-[1rem] font-semibold">{subject.name}</h3>
                    <Badge tone="neutral">{plural(topics.length, 'item')}</Badge>
                  </div>
                  <ul className="mt-2 space-y-1">
                    {topics.map((topic) => (
                      <li key={topic.id} className="flex items-center gap-2 text-[0.85rem]">
                        <span
                          className={cn(
                            'h-1.5 w-1.5 shrink-0 rounded-full',
                            topic.kind === 'section' ? 'bg-ink-3/50' : 'bg-ink-3',
                          )}
                        />
                        <span className={topic.kind === 'section' ? 'text-ink-3' : 'text-ink-2'}>
                          {topic.name}
                        </span>
                        {topic.kind === 'section' ? (
                          <span className="text-[0.72rem] text-ink-3">· expandable</span>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                  {subject.notes ? (
                    <p className="mt-2 text-[0.78rem] leading-snug text-ink-3">{subject.notes}</p>
                  ) : null}
                </div>
              </div>
            </Card>
          );
        })}
      </div>
    </div>
  );
}

/* ========================================================================== *
 * Step 4 — Summer topic selection
 * ========================================================================== */

function StepSummerTopics({
  subjects,
  chapters,
  selected,
  onChange,
}: {
  subjects: Subject[];
  chapters: Chapter[];
  selected: Set<string>;
  onChange: (s: Set<string>) => void;
}) {
  const toggle = (id: string) => {
    const next = new Set(selected);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    onChange(next);
  };

  const totalHours = chapters
    .filter((c) => selected.has(c.id))
    .reduce((sum, c) => sum + c.estimatedHours, 0);

  return (
    <div className="animate-slide-up">
      <StepHeading
        title="What will you cover this summer?"
        body="Pick the topics you want to get ahead on. Most students take Semester 1 material — but nothing stops you starting Semester 2."
      />

      <Card className="mb-4">
        <div className="flex items-center justify-between">
          <div>
            <div className="tnum text-[1.5rem] font-semibold leading-none">{selected.size}</div>
            <div className="mt-1 text-[0.78rem] text-ink-3">topics selected</div>
          </div>
          <div className="text-right">
            <div className="tnum text-[1.5rem] font-semibold leading-none">{totalHours}h</div>
            <div className="mt-1 text-[0.78rem] text-ink-3">estimated work</div>
          </div>
        </div>
      </Card>

      <div className="space-y-4">
        {[1, 2].map((sem) => {
          const semSubjects = subjects.filter((s) => s.semester === sem);
          return (
            <div key={sem}>
              <h3 className="mb-2 text-[0.72rem] font-semibold uppercase tracking-[0.09em] text-ink-3">
                {semesterLabel(sem as 1 | 2)}
              </h3>
              <div className="space-y-2">
                {semSubjects.map((subject) => {
                  const topics = chapters.filter((c) => c.subjectId === subject.id);
                  if (!topics.length) return null;
                  const allSelected = topics.every((t) => selected.has(t.id));
                  return (
                    <Card key={subject.id} className="py-3">
                      <div className="mb-1.5 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span
                            className="h-2.5 w-2.5 rounded-full"
                            style={{ backgroundColor: subject.color }}
                          />
                          <span className="text-[0.92rem] font-semibold">{subject.name}</span>
                        </div>
                        <button
                          type="button"
                          className="text-[0.78rem] font-medium text-accent"
                          onClick={() => {
                            const next = new Set(selected);
                            for (const t of topics) {
                              if (allSelected) next.delete(t.id);
                              else next.add(t.id);
                            }
                            onChange(next);
                          }}
                        >
                          {allSelected ? 'Clear' : 'Select all'}
                        </button>
                      </div>
                      {topics.map((topic) => (
                        <Checkbox
                          key={topic.id}
                          checked={selected.has(topic.id)}
                          onChange={() => toggle(topic.id)}
                          label={
                            <span className="flex items-baseline gap-2">
                              <span>{topic.name}</span>
                              <span className="tnum text-[0.75rem] text-ink-3">
                                ~{topic.estimatedHours}h
                              </span>
                            </span>
                          }
                        />
                      ))}
                    </Card>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* ========================================================================== *
 * Step 5 — Timeline
 * ========================================================================== */

function StepTimeline({
  chapters,
  subjects,
  setup,
  timeline,
  onChange,
}: {
  chapters: Chapter[];
  subjects: Subject[];
  setup: PeriodSetup;
  timeline: Map<string, { start: DateKey; target: DateKey }>;
  onChange: (m: Map<string, { start: DateKey; target: DateKey }>) => void;
}) {
  const subjectMap = useMemo(() => new Map(subjects.map((s) => [s.id, s])), [subjects]);
  const periodEnd = addDaysKey(setup.universityStart, -1);

  /* Spread the selected topics across the summer proportionally to their size. */
  const autoSchedule = () => {
    const scheduled = autoScheduleChapters(
      chapters,
      {
        id: 'draft',
        type: 'summer',
        name: 'summer',
        startDate: setup.summerStart,
        endDate: periodEnd,
        status: 'active',
        createdAt: 0,
        updatedAt: 0,
      },
      setup.summerStart,
    );
    const next = new Map<string, { start: DateKey; target: DateKey }>();
    for (const item of scheduled) next.set(item.id, { start: item.startDate, target: item.targetDate });
    onChange(next);
  };

  useEffect(() => {
    if (chapters.length && timeline.size === 0) autoSchedule();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chapters.length]);

  if (!chapters.length) {
    return (
      <div className="animate-slide-up">
        <StepHeading
          title="Give each topic a window"
          body="You haven't selected any summer topics yet. Go back a step to choose some, or skip — you can build the timeline any time from Plan → Timeline."
        />
      </div>
    );
  }

  const set = (id: string, patch: Partial<{ start: DateKey; target: DateKey }>) => {
    const next = new Map(timeline);
    const current = next.get(id) ?? { start: setup.summerStart, target: periodEnd };
    next.set(id, { ...current, ...patch });
    onChange(next);
  };

  return (
    <div className="animate-slide-up">
      <StepHeading
        title="Give each topic a window"
        body="Start and target dates. These drive the whole planner — a topic with a near deadline and a lot of work left is what gets recommended first."
        action={
          <Button size="sm" icon="refresh" onClick={autoSchedule}>
            Auto-spread
          </Button>
        }
      />

      <div className="space-y-2">
        {chapters.map((chapter) => {
          const subject = subjectMap.get(chapter.subjectId);
          const range = timeline.get(chapter.id);
          return (
            <Card key={chapter.id} className="py-3">
              <div className="mb-2.5 flex items-center gap-2">
                <span
                  className="h-2.5 w-2.5 shrink-0 rounded-full"
                  style={{ backgroundColor: subject?.color ?? 'currentColor' }}
                />
                <span className="min-w-0 flex-1 truncate text-[0.92rem] font-medium">
                  {chapter.name}
                </span>
                <span className="tnum shrink-0 text-[0.75rem] text-ink-3">
                  ~{chapter.estimatedHours}h
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <Field label="Start">
                  <Input
                    type="date"
                    min={setup.summerStart}
                    max={periodEnd}
                    value={range?.start ?? ''}
                    onChange={(e) => set(chapter.id, { start: e.target.value })}
                  />
                </Field>
                <Field label="Target">
                  <Input
                    type="date"
                    min={range?.start ?? setup.summerStart}
                    max={periodEnd}
                    value={range?.target ?? ''}
                    onChange={(e) => set(chapter.id, { target: e.target.value })}
                  />
                </Field>
              </div>
              {range && range.target < range.start ? (
                <p className="mt-1.5 text-[0.78rem] text-danger">
                  The target is before the start date.
                </p>
              ) : null}
            </Card>
          );
        })}
      </div>

      <p className="mt-4 text-[0.82rem] leading-relaxed text-ink-3">
        You can drag these around visually later in Plan → Timeline.
      </p>
    </div>
  );
}

/* ========================================================================== *
 * Step 6 — Monthly goals
 * ========================================================================== */

function StepMonthlyGoals({
  setup,
  picks,
  onPicks,
  hours,
  onHours,
}: {
  setup: PeriodSetup;
  picks: Set<string>;
  onPicks: (s: Set<string>) => void;
  hours: number;
  onHours: (n: number) => void;
}) {
  const months = monthKeysBetween(setup.summerStart, addDaysKey(setup.universityStart, -1));
  const templates = monthlyGoalTemplates(months[0] ?? toMonthKey(todayKey()));

  return (
    <div className="animate-slide-up">
      <StepHeading
        title="What does a good month look like?"
        body={`These are applied to each summer month (${months.map((m) => monthLabel(m).split(' ')[0]).join(', ')}). A goal linked to your scheduled topics is added automatically.`}
      />

      <Card className="mb-4">
        <Field label="Focused hours per month" hint="Real focused time — pauses never count.">
          <div className="flex items-center gap-3">
            <input
              type="range"
              min={20}
              max={200}
              step={5}
              value={hours}
              onChange={(e) => onHours(Number(e.target.value))}
              className="h-11 flex-1 accent-[rgb(var(--c-accent))]"
              aria-label="Focused hours per month"
            />
            <span className="tnum w-16 text-right text-[1.1rem] font-semibold">{hours}h</span>
          </div>
        </Field>
        <p className="mt-1 text-[0.8rem] text-ink-3">
          About {formatMinutes(Math.round((hours * 60) / 26))} a day across 26 study days.
        </p>
      </Card>

      <div className="space-y-1">
        {templates.map((template, index) => (
          <Card key={template.title} className="py-2">
            <Checkbox
              checked={picks.has(String(index))}
              onChange={(v) => {
                const next = new Set(picks);
                if (v) next.add(String(index));
                else next.delete(String(index));
                onPicks(next);
              }}
              label={
                <span>
                  <span className="block font-medium text-ink">{template.title}</span>
                  <span className="text-[0.78rem] text-ink-3">
                    {template.metric === 'manual'
                      ? 'Ticked by hand'
                      : 'Tracked automatically from your real data'}
                  </span>
                </span>
              }
            />
          </Card>
        ))}
      </div>
    </div>
  );
}

/* ========================================================================== *
 * Step 7 — Weekly target
 * ========================================================================== */

function StepWeekly({
  hours,
  onHours,
  chapters,
}: {
  hours: number;
  onHours: (n: number) => void;
  chapters: Chapter[];
}) {
  return (
    <div className="animate-slide-up">
      <StepHeading
        title="Your weekly focus target"
        body="The app converts this into a required daily pace and tells you, every day, exactly how far behind or ahead you are."
      />

      <Card className="mb-4">
        <div className="flex items-center gap-3">
          <input
            type="range"
            min={3}
            max={45}
            step={1}
            value={hours}
            onChange={(e) => onHours(Number(e.target.value))}
            className="h-11 flex-1 accent-[rgb(var(--c-accent))]"
            aria-label="Focused hours per week"
          />
          <span className="tnum w-20 text-right text-[1.3rem] font-semibold">{hours}h</span>
        </div>
        <p className="mt-2 text-[0.84rem] text-ink-2">
          {formatMinutes(Math.round((hours * 60) / 6))} a day across six study days, or{' '}
          {formatMinutes(Math.round((hours * 60) / 7))} across seven.
        </p>
      </Card>

      {chapters.length ? (
        <Card>
          <p className="text-[0.85rem] leading-relaxed text-ink-2">
            You selected {plural(chapters.length, 'topic')} totalling about{' '}
            <strong className="text-ink">
              {chapters.reduce((s, c) => s + c.estimatedHours, 0)}h
            </strong>
            . At {hours}h a week that is roughly{' '}
            <strong className="text-ink">
              {Math.ceil(chapters.reduce((s, c) => s + c.estimatedHours, 0) / Math.max(1, hours))}{' '}
              weeks
            </strong>{' '}
            of work.
          </p>
        </Card>
      ) : null}
    </div>
  );
}

/* ========================================================================== *
 * Step 8 — Availability
 * ========================================================================== */

function StepAvailability({
  blocks,
  onChange,
}: {
  blocks: StudyBlock[];
  onChange: (b: StudyBlock[]) => void;
}) {
  const toClock = (min: number) =>
    `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
  const fromClock = (v: string) => {
    const [h, m] = v.split(':').map(Number);
    return (h || 0) * 60 + (m || 0);
  };

  const total = blocks.reduce((s, b) => s + Math.max(0, b.endMin - b.startMin), 0);

  return (
    <div className="animate-slide-up">
      <StepHeading
        title="When are you typically free?"
        body="Not a fixed schedule — the planner only uses this to notice how late you start, and to size the day. You can always say 'today I only have 2 hours'."
      />

      <Card className="mb-4">
        <div className="flex items-baseline gap-2">
          <span className="tnum text-[1.6rem] font-semibold leading-none">{formatMinutes(total)}</span>
          <span className="text-[0.88rem] text-ink-2">available on a typical day</span>
        </div>
      </Card>

      <div className="space-y-2">
        {blocks.map((block) => (
          <Card key={block.id} className="py-3">
            <div className="flex items-center gap-2">
              <Input
                className="h-10 flex-1"
                value={block.label}
                onChange={(e) =>
                  onChange(blocks.map((b) => (b.id === block.id ? { ...b, label: e.target.value } : b)))
                }
                aria-label="Block name"
              />
              <Input
                type="time"
                className="h-10 w-[6.5rem]"
                value={toClock(block.startMin)}
                onChange={(e) =>
                  onChange(
                    blocks.map((b) =>
                      b.id === block.id ? { ...b, startMin: fromClock(e.target.value) } : b,
                    ),
                  )
                }
                aria-label="Start time"
              />
              <Input
                type="time"
                className="h-10 w-[6.5rem]"
                value={toClock(block.endMin)}
                onChange={(e) =>
                  onChange(
                    blocks.map((b) =>
                      b.id === block.id ? { ...b, endMin: fromClock(e.target.value) } : b,
                    ),
                  )
                }
                aria-label="End time"
              />
              <button
                type="button"
                aria-label={`Remove ${block.label}`}
                onClick={() => onChange(blocks.filter((b) => b.id !== block.id))}
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md text-ink-3 hover:bg-surface-2 hover:text-danger"
              >
                <Icon name="x" size={17} />
              </button>
            </div>
          </Card>
        ))}
      </div>

      <Button
        className="mt-3"
        icon="plus"
        onClick={() =>
          onChange([
            ...blocks,
            { id: newId(), label: 'New block', startMin: 9 * 60, endMin: 11 * 60, days: [] },
          ])
        }
      >
        Add a block
      </Button>
    </div>
  );
}

/* ========================================================================== *
 * Step 9 — Preferences
 * ========================================================================== */

function StepPreferences(props: {
  dailyMinimum: number;
  setDailyMinimum: (n: number) => void;
  dailyTarget: number;
  setDailyTarget: (n: number) => void;
  dailyExcellent: number;
  setDailyExcellent: (n: number) => void;
  sessionLength: number;
  setSessionLength: (n: number) => void;
  strictness: Strictness;
  setStrictness: (s: Strictness) => void;
}) {
  return (
    <div className="animate-slide-up">
      <StepHeading
        title="How should the app treat you?"
        body="Three daily thresholds mean a bad day still has a floor, and a good day still has a ceiling worth reaching for."
      />

      <Card className="mb-4 space-y-4">
        <Field label="Daily minimum" hint="On difficult days, this is the whole goal.">
          <MinuteSlider min={15} max={180} step={15} value={props.dailyMinimum} onChange={props.setDailyMinimum} />
        </Field>
        <Field label="Daily target" hint="A normal, good day.">
          <MinuteSlider min={30} max={480} step={15} value={props.dailyTarget} onChange={props.setDailyTarget} />
        </Field>
        <Field label="Excellent day" hint="Reaching this means switching to revision, not more new material.">
          <MinuteSlider min={60} max={720} step={30} value={props.dailyExcellent} onChange={props.setDailyExcellent} />
        </Field>
      </Card>

      <Card className="mb-4">
        <Field
          label="Default session length"
          hint="The app will adjust this over time to the length you actually finish."
        >
          <ChipGroup
            value={props.sessionLength}
            onChange={props.setSessionLength}
            options={[10, 25, 45, 60, 90].map((m) => ({ value: m, label: `${m} min` }))}
          />
        </Field>
      </Card>

      <Card>
        <Field label="Strictness" hint="This changes how the planner prioritises, not just its wording.">
          <div className="space-y-2">
            {(
              [
                ['gentle', 'Gentle', 'More flexible. Weakness matters more than deadlines.'],
                ['balanced', 'Balanced', 'Normal accountability.'],
                ['strict', 'Strict', 'Deadlines, overdue work and avoided topics dominate.'],
              ] as const
            ).map(([value, label, detail]) => (
              <button
                key={value}
                type="button"
                onClick={() => props.setStrictness(value)}
                className={cn(
                  'flex w-full items-start gap-3 rounded-md border p-3 text-left transition-colors',
                  props.strictness === value
                    ? 'border-accent bg-accent-soft'
                    : 'border-line hover:border-line-strong',
                )}
              >
                <span
                  className={cn(
                    'mt-0.5 flex h-4.5 w-4.5 h-[1.15rem] w-[1.15rem] shrink-0 items-center justify-center rounded-full border-2',
                    props.strictness === value ? 'border-accent' : 'border-line-strong',
                  )}
                >
                  {props.strictness === value ? (
                    <span className="h-2 w-2 rounded-full bg-accent" />
                  ) : null}
                </span>
                <span>
                  <span className="block text-[0.92rem] font-medium">{label}</span>
                  <span className="mt-0.5 block text-[0.8rem] text-ink-2">{detail}</span>
                </span>
              </button>
            ))}
          </div>
        </Field>
      </Card>
    </div>
  );
}

function MinuteSlider({
  value,
  onChange,
  min,
  max,
  step,
}: {
  value: number;
  onChange: (n: number) => void;
  min: number;
  max: number;
  step: number;
}) {
  return (
    <div className="flex items-center gap-3">
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="h-11 flex-1 accent-[rgb(var(--c-accent))]"
      />
      <span className="tnum w-20 text-right text-[0.98rem] font-semibold">{formatMinutes(value)}</span>
    </div>
  );
}

/* ========================================================================== *
 * Step 10 — Objective + generated plan summary
 * ========================================================================== */

function StepObjective({
  objective,
  setObjective,
  notes,
  setNotes,
  summerChapters,
  timeline,
  setup,
  dailyTarget,
}: {
  objective: string;
  setObjective: (v: string) => void;
  notes: string;
  setNotes: (v: string) => void;
  summerChapters: Chapter[];
  timeline: Map<string, { start: DateKey; target: DateKey }>;
  setup: PeriodSetup;
  dailyTarget: number;
}) {
  const days = Math.max(1, daysBetween(setup.summerStart, setup.universityStart));
  const totalHours = summerChapters.reduce((s, c) => s + c.estimatedHours, 0);
  const first = [...timeline.entries()].sort((a, b) => a[1].start.localeCompare(b[1].start))[0];
  const firstChapter = first ? summerChapters.find((c) => c.id === first[0]) : summerChapters[0];

  return (
    <div className="animate-slide-up">
      <StepHeading
        title="What are you actually aiming for?"
        body="This is the objective everything else serves. It is measured through mastery, consistency, accuracy and revision — never reduced to one meaningless number."
      />

      <Card className="mb-4">
        <Field label="Long-term objective">
          <Textarea
            value={objective}
            onChange={(e) => setObjective(e.target.value)}
            rows={2}
            placeholder="Become one of the top students in my promotion."
          />
        </Field>
        <Field label="Why it matters" hint="Optional. Shown on your objective dashboard.">
          <Textarea
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            rows={3}
            placeholder="What reaching this would change."
          />
        </Field>
      </Card>

      <Card className="border-accent/30 bg-accent-soft/40">
        <h3 className="mb-3 text-[0.72rem] font-semibold uppercase tracking-[0.09em] text-accent">
          Your summer master plan
        </h3>
        <dl className="grid grid-cols-2 gap-x-4 gap-y-3">
          <SummaryStat label="Days remaining" value={String(days)} />
          <SummaryStat label="Topics planned" value={String(summerChapters.length)} />
          <SummaryStat label="Estimated work" value={`${totalHours}h`} />
          <SummaryStat
            label="Planned study"
            value={`${Math.round((dailyTarget * days) / 60)}h`}
          />
        </dl>
        {firstChapter ? (
          <div className="mt-4 border-t border-accent/20 pt-3">
            <div className="text-[0.72rem] font-semibold uppercase tracking-[0.09em] text-ink-3">
              First topic
            </div>
            <div className="mt-1 text-[1rem] font-semibold">{firstChapter.name}</div>
          </div>
        ) : null}
      </Card>

      <p className="mt-5 text-center text-[0.9rem] text-ink-2">
        Your roadmap is ready.
      </p>
    </div>
  );
}

function SummaryStat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-[0.7rem] font-medium uppercase tracking-[0.07em] text-ink-3">{label}</dt>
      <dd className="tnum mt-0.5 text-[1.25rem] font-semibold leading-none">{value}</dd>
    </div>
  );
}

/* ========================================================================== *
 * Shared
 * ========================================================================== */

function StepHeading({
  title,
  body,
  action,
}: {
  title: string;
  body: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="mb-5 flex items-start gap-3">
      <div className="min-w-0 flex-1">
        <h1 className="text-[1.45rem] font-semibold leading-tight tracking-[-0.02em]">{title}</h1>
        <p className="mt-2 text-[0.92rem] leading-relaxed text-ink-2">{body}</p>
      </div>
      {action}
    </div>
  );
}
