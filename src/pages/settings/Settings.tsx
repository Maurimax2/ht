import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Badge,
  Button,
  Card,
  ChipGroup,
  Field,
  Input,
  SectionHeader,
  Select,
  Sheet,
  Switch,
  Textarea,
  useToast,
} from '@/components/ui/primitives';
import { Icon } from '@/components/ui/Icon';
import { Page, PageHeader, Row } from '@/components/ui/layout';
import { cn } from '@/lib/cn';
import { formatDateKey, minutesToClock } from '@/lib/date';
import { formatMinutes } from '@/lib/format';
import { newId } from '@/lib/id';
import { usePeriods, useSettings } from '@/hooks/useData';
import { setActivePeriod, updateSettings, upsertPeriod } from '@/db/repo';
import { requestPersistence } from '@/db/backup';
import type { AcademicPeriod, Strictness, StudyBlock, ThemePref } from '@/db/types';

/**
 * Settings.
 *
 * Grouped by what the student is actually trying to change: who they are, how
 * hard the app pushes, when they study, how it looks, and their academic
 * calendar. Everything writes immediately — there is no save button to forget.
 */
export default function Settings() {
  const navigate = useNavigate();
  const toast = useToast();
  const settings = useSettings();
  const periods = usePeriods();

  const [showBlocks, setShowBlocks] = useState(false);
  const [showPeriods, setShowPeriods] = useState(false);

  const set = (patch: Parameters<typeof updateSettings>[0]) => void updateSettings(patch);

  return (
    <Page>
      <PageHeader title="Settings" />

      {/* ------------------------------ profile -------------------------- */}
      <section className="mb-6">
        <SectionHeader title="You" />
        <Card className="space-y-3">
          <Field label="Name">
            <Input
              defaultValue={settings.name}
              onBlur={(e) => set({ name: e.target.value.trim() })}
              placeholder="Your name"
            />
          </Field>
          <Field label="University">
            <Input
              defaultValue={settings.university}
              onBlur={(e) => set({ university: e.target.value.trim() })}
            />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Degree year">
              <Input
                type="number"
                min={1}
                max={settings.degreeLength}
                defaultValue={settings.degreeYear}
                onBlur={(e) => set({ degreeYear: Number(e.target.value) || 2 })}
              />
            </Field>
            <Field label="Academic year">
              <Input
                defaultValue={settings.academicYear}
                onBlur={(e) => set({ academicYear: e.target.value.trim() })}
                placeholder="2026/2027"
              />
            </Field>
          </div>
        </Card>
      </section>

      {/* ------------------------------ targets -------------------------- */}
      <section className="mb-6">
        <SectionHeader
          title="Daily targets"
          hint="Three thresholds so a hard day still has a floor and a good day still has a ceiling."
        />
        <Card className="space-y-4">
          <Slider
            label="Minimum"
            value={settings.dailyMinimumMinutes}
            min={15}
            max={180}
            step={15}
            onChange={(v) => set({ dailyMinimumMinutes: v })}
          />
          <Slider
            label="Target"
            value={settings.dailyTargetMinutes}
            min={30}
            max={480}
            step={15}
            onChange={(v) => set({ dailyTargetMinutes: v })}
          />
          <Slider
            label="Excellent"
            value={settings.dailyExcellentMinutes}
            min={60}
            max={720}
            step={30}
            onChange={(v) => set({ dailyExcellentMinutes: v })}
          />
        </Card>
      </section>

      {/* ------------------------------ strictness ----------------------- */}
      <section className="mb-6">
        <SectionHeader
          title="Strictness"
          hint="This reshapes how the planner prioritises, not just how it words things."
        />
        <Card>
          <div className="space-y-2">
            {(
              [
                ['gentle', 'Gentle', 'Weakness matters more than deadlines. Fewer nudges.'],
                ['balanced', 'Balanced', 'Normal accountability.'],
                ['strict', 'Strict', 'Deadlines, overdue work and avoided topics dominate.'],
              ] as Array<[Strictness, string, string]>
            ).map(([value, label, detail]) => (
              <button
                key={value}
                type="button"
                onClick={() => set({ strictness: value })}
                className={cn(
                  'flex w-full items-start gap-3 rounded-md border p-3 text-left transition-colors',
                  settings.strictness === value
                    ? 'border-accent bg-accent-soft'
                    : 'border-line hover:border-line-strong',
                )}
              >
                <span
                  className={cn(
                    'mt-0.5 flex h-[1.15rem] w-[1.15rem] shrink-0 items-center justify-center rounded-full border-2',
                    settings.strictness === value ? 'border-accent' : 'border-line-strong',
                  )}
                >
                  {settings.strictness === value ? (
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
        </Card>
      </section>

      {/* ------------------------------ sessions ------------------------- */}
      <section className="mb-6">
        <SectionHeader title="Sessions" />
        <Card className="space-y-3">
          <Field label="Default session length">
            <ChipGroup
              value={settings.defaultSessionMinutes}
              onChange={(v) => set({ defaultSessionMinutes: v })}
              options={[10, 25, 45, 60, 90].map((m) => ({ value: m, label: `${m} min` }))}
            />
          </Field>
          <Field label="Break length">
            <ChipGroup
              value={settings.breakMinutes}
              onChange={(v) => set({ breakMinutes: v })}
              options={[5, 10, 15, 20].map((m) => ({ value: m, label: `${m} min` }))}
            />
          </Field>
          <Switch
            checked={settings.disciplineModeDefault}
            onChange={(v) => set({ disciplineModeDefault: v })}
            label="Start sessions in discipline mode"
            hint="Full-screen, no navigation, confirmation before abandoning."
          />
          <Switch
            checked={settings.keepScreenAwake}
            onChange={(v) => set({ keepScreenAwake: v })}
            label="Keep the screen awake during sessions"
          />
        </Card>
      </section>

      {/* ------------------------------ availability --------------------- */}
      <section className="mb-6">
        <SectionHeader title="Availability" />
        <Card padded={false}>
          <Row
            onClick={() => setShowBlocks(true)}
            trailing={<Icon name="chevronRight" size={16} className="text-ink-3" />}
          >
            <span>
              <span className="block text-[0.92rem] font-medium">Typical study hours</span>
              <span className="block text-[0.79rem] text-ink-3">
                {settings.studyBlocks.length
                  ? settings.studyBlocks
                      .map((b) => `${b.label} ${minutesToClock(b.startMin)}–${minutesToClock(b.endMin)}`)
                      .join(' · ')
                  : 'Not set'}
              </span>
            </span>
          </Row>
        </Card>
      </section>

      {/* ------------------------------ academic ------------------------- */}
      <section className="mb-6">
        <SectionHeader title="Academic calendar" />
        <Card padded={false} className="divide-y divide-line">
          {periods.map((period) => (
            <Row
              key={period.id}
              onClick={() => setShowPeriods(true)}
              trailing={
                period.status === 'active' ? (
                  <Badge tone="ok">Active</Badge>
                ) : (
                  <Badge tone="neutral">{period.status}</Badge>
                )
              }
            >
              <span>
                <span className="block text-[0.92rem] font-medium">{period.name}</span>
                <span className="block text-[0.79rem] text-ink-3">
                  {formatDateKey(period.startDate, settings.dateFormat, true)} →{' '}
                  {formatDateKey(period.endDate, settings.dateFormat, true)}
                </span>
              </span>
            </Row>
          ))}
          {periods.length === 0 ? (
            <p className="px-3.5 py-3 text-[0.85rem] text-ink-3">No periods set up.</p>
          ) : null}
        </Card>
      </section>

      {/* ------------------------------ appearance ----------------------- */}
      <section className="mb-6">
        <SectionHeader title="Appearance" />
        <Card className="space-y-3">
          <Field label="Theme">
            <ChipGroup
              value={settings.themePref}
              onChange={(v) => set({ themePref: v as ThemePref })}
              options={[
                { value: 'system', label: 'System' },
                { value: 'light', label: 'Light' },
                { value: 'dark', label: 'Dark' },
              ]}
            />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Week starts">
              <Select
                value={String(settings.firstDayOfWeek)}
                onChange={(e) => set({ firstDayOfWeek: Number(e.target.value) as 0 | 1 })}
              >
                <option value="1">Monday</option>
                <option value="0">Sunday</option>
              </Select>
            </Field>
            <Field label="Date format">
              <Select
                value={settings.dateFormat}
                onChange={(e) => set({ dateFormat: e.target.value as 'dmy' | 'mdy' | 'iso' })}
              >
                <option value="dmy">12 Aug</option>
                <option value="mdy">Aug 12</option>
                <option value="iso">2026-08-12</option>
              </Select>
            </Field>
          </div>
        </Card>
      </section>

      {/* ------------------------------ notifications -------------------- */}
      <section className="mb-6">
        <SectionHeader title="Notifications" />
        <Card>
          <Switch
            checked={settings.notificationsEnabled}
            onChange={async (v) => {
              if (v && 'Notification' in window) {
                const permission = await Notification.requestPermission();
                if (permission !== 'granted') {
                  toast.push('Notifications were blocked by your browser.', 'warn');
                  return;
                }
              }
              set({ notificationsEnabled: v });
            }}
            label="Enable notifications"
            hint="Reminders only — never marketing, never more than a few a day."
          />
          {settings.notificationsEnabled ? (
            <div className="mt-2 space-y-1 border-t border-line pt-2">
              <Switch
                checked={settings.notifyRevisionDue}
                onChange={(v) => set({ notifyRevisionDue: v })}
                label="Revision due"
              />
              <Switch
                checked={settings.notifyDailyTarget}
                onChange={(v) => set({ notifyDailyTarget: v })}
                label="Daily target reminder"
              />
              <Switch
                checked={settings.notifyWeeklyReview}
                onChange={(v) => set({ notifyWeeklyReview: v })}
                label="Weekly review"
              />
            </div>
          ) : null}
        </Card>
      </section>

      {/* ------------------------------ objective ------------------------ */}
      <section className="mb-6">
        <SectionHeader title="Long-term objective" />
        <Card>
          <Field label="Objective">
            <Textarea
              rows={2}
              defaultValue={settings.longTermObjective}
              onBlur={(e) => set({ longTermObjective: e.target.value.trim() })}
            />
          </Field>
          <Button
            className="mt-3"
            variant="ghost"
            iconRight="chevronRight"
            onClick={() => navigate('/progress/objective')}
          >
            Open the objective dashboard
          </Button>
        </Card>
      </section>

      {/* ------------------------------ data ----------------------------- */}
      <section>
        <SectionHeader title="Data" />
        <Card padded={false} className="divide-y divide-line">
          <Row
            to="/settings/data"
            trailing={<Icon name="chevronRight" size={16} className="text-ink-3" />}
          >
            <span>
              <span className="block text-[0.92rem] font-medium">Backup, export and import</span>
              <span className="block text-[0.79rem] text-ink-3">
                Everything is stored on this device
              </span>
            </span>
          </Row>
          <Row
            onClick={async () => {
              const ok = await requestPersistence();
              toast.push(
                ok
                  ? 'Storage is now persistent — the browser will not evict your data.'
                  : 'Your browser declined persistent storage. Export a backup regularly.',
                ok ? 'ok' : 'warn',
              );
            }}
            trailing={<Icon name="shield" size={16} className="text-ink-3" />}
          >
            <span>
              <span className="block text-[0.92rem] font-medium">Protect local storage</span>
              <span className="block text-[0.79rem] text-ink-3">
                Ask the browser not to evict your data
              </span>
            </span>
          </Row>
        </Card>
      </section>

      <p className="mt-6 text-center text-[0.78rem] text-ink-3">
        Anaja · your data never leaves this device
      </p>

      <StudyBlocksSheet open={showBlocks} onClose={() => setShowBlocks(false)} />
      <PeriodsSheet open={showPeriods} onClose={() => setShowPeriods(false)} periods={periods} />
    </Page>
  );
}

function Slider({
  label,
  value,
  min,
  max,
  step,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (v: number) => void;
}) {
  const [local, setLocal] = useState(value);
  return (
    <Field label={`${label} — ${formatMinutes(local)}`}>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={local}
        onChange={(e) => setLocal(Number(e.target.value))}
        onPointerUp={() => onChange(local)}
        onKeyUp={() => onChange(local)}
        className="h-11 w-full accent-[rgb(var(--c-accent))]"
      />
    </Field>
  );
}

function StudyBlocksSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const settings = useSettings();
  const [blocks, setBlocks] = useState<StudyBlock[]>(settings.studyBlocks);
  const [loaded, setLoaded] = useState(false);

  if (open && !loaded) {
    setLoaded(true);
    setBlocks(settings.studyBlocks);
  }
  if (!open && loaded) setLoaded(false);

  const toClock = (min: number) =>
    `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
  const fromClock = (v: string) => {
    const [h, m] = v.split(':').map(Number);
    return (h || 0) * 60 + (m || 0);
  };

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Typical study hours"
      description="Not a fixed schedule — the planner uses this to notice how late you start and to size the day."
    >
      <div className="space-y-2">
        {blocks.map((block) => (
          <div key={block.id} className="flex items-center gap-2">
            <Input
              className="h-10 flex-1"
              value={block.label}
              onChange={(e) =>
                setBlocks((prev) =>
                  prev.map((b) => (b.id === block.id ? { ...b, label: e.target.value } : b)),
                )
              }
              aria-label="Block name"
            />
            <Input
              type="time"
              className="h-10 w-[6.5rem]"
              value={toClock(block.startMin)}
              onChange={(e) =>
                setBlocks((prev) =>
                  prev.map((b) =>
                    b.id === block.id ? { ...b, startMin: fromClock(e.target.value) } : b,
                  ),
                )
              }
              aria-label="Start"
            />
            <Input
              type="time"
              className="h-10 w-[6.5rem]"
              value={toClock(block.endMin)}
              onChange={(e) =>
                setBlocks((prev) =>
                  prev.map((b) =>
                    b.id === block.id ? { ...b, endMin: fromClock(e.target.value) } : b,
                  ),
                )
              }
              aria-label="End"
            />
            <button
              type="button"
              aria-label="Remove block"
              onClick={() => setBlocks((prev) => prev.filter((b) => b.id !== block.id))}
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md text-ink-3 hover:text-danger"
            >
              <Icon name="x" size={16} />
            </button>
          </div>
        ))}
      </div>

      <Button
        className="mt-3"
        size="sm"
        icon="plus"
        onClick={() =>
          setBlocks((prev) => [
            ...prev,
            { id: newId(), label: 'New block', startMin: 9 * 60, endMin: 11 * 60, days: [] },
          ])
        }
      >
        Add a block
      </Button>

      <div className="mt-5 flex gap-2">
        <Button block onClick={onClose}>
          Cancel
        </Button>
        <Button
          block
          variant="primary"
          onClick={async () => {
            await updateSettings({ studyBlocks: blocks });
            onClose();
          }}
        >
          Save
        </Button>
      </div>
    </Sheet>
  );
}

function PeriodsSheet({
  open,
  onClose,
  periods,
}: {
  open: boolean;
  onClose: () => void;
  periods: AcademicPeriod[];
}) {
  const toast = useToast();
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Academic calendar"
      description="Change the dates whenever your university confirms them. The roadmap recalculates immediately."
    >
      <div className="space-y-3">
        {periods.map((period) => (
          <Card key={period.id}>
            <div className="mb-2 flex items-center justify-between gap-2">
              <span className="text-[0.95rem] font-medium">{period.name}</span>
              {period.status === 'active' ? (
                <Badge tone="ok">Active</Badge>
              ) : (
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={async () => {
                    await setActivePeriod(period.id);
                    toast.push(`${period.name} is now the active period.`, 'neutral');
                  }}
                >
                  Make active
                </Button>
              )}
            </div>
            <div className="grid grid-cols-2 gap-2">
              <Field label="Starts">
                <Input
                  type="date"
                  defaultValue={period.startDate}
                  onBlur={(e) => void upsertPeriod({ ...period, startDate: e.target.value })}
                />
              </Field>
              <Field label="Ends">
                <Input
                  type="date"
                  defaultValue={period.endDate}
                  onBlur={(e) => void upsertPeriod({ ...period, endDate: e.target.value })}
                />
              </Field>
            </div>
            {period.type === 'summer' ? (
              <Field className="mt-2" label="University resumes">
                <Input
                  type="date"
                  defaultValue={period.resumeDate ?? ''}
                  onBlur={(e) =>
                    void upsertPeriod({
                      ...period,
                      resumeDate: e.target.value,
                      endDate: e.target.value,
                    })
                  }
                />
              </Field>
            ) : null}
          </Card>
        ))}
      </div>
      <Button className="mt-5" block variant="primary" onClick={onClose}>
        Done
      </Button>
    </Sheet>
  );
}
