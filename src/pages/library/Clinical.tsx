import { useMemo, useState } from 'react';
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  Field,
  Input,
  Sheet,
  Stat,
  Textarea,
  useToast,
} from '@/components/ui/primitives';
import { Page, PageHeader } from '@/components/ui/layout';
import { formatDateKey, todayKey } from '@/lib/date';
import { plural } from '@/lib/format';
import { newId } from '@/lib/id';
import { useClinicalLogs, useSettings } from '@/hooks/useData';
import { deleteClinicalLog, putClinicalLog } from '@/db/repo';
import type { ClinicalLog } from '@/db/types';

/**
 * The clinical logbook.
 *
 * Kept deliberately separate from academic study — placement hours are not
 * focused-study minutes and must never be mixed into the study metrics — but
 * reachable from the same app, because it is the same degree.
 */
export default function Clinical() {
  const settings = useSettings();
  const logs = useClinicalLogs();
  const [editing, setEditing] = useState<ClinicalLog | null>(null);
  const [creating, setCreating] = useState(false);
  const [deleting, setDeleting] = useState<ClinicalLog | null>(null);

  const totals = useMemo(() => {
    const hours = logs.reduce((s, l) => s + l.hours, 0);
    const departments = new Set(logs.map((l) => l.department).filter(Boolean));
    const performed = new Set(logs.flatMap((l) => l.skillsPerformed));
    return { hours, departments: departments.size, performed: performed.size };
  }, [logs]);

  return (
    <Page>
      <PageHeader
        back="/library"
        title="Clinical logbook"
        subtitle={plural(logs.length, 'entry')}
        actions={
          <Button size="sm" icon="plus" onClick={() => setCreating(true)}>
            New
          </Button>
        }
      />

      {logs.length ? (
        <Card className="mb-4">
          <div className="grid grid-cols-3 gap-3">
            <Stat label="Hours" value={String(Math.round(totals.hours))} />
            <Stat label="Departments" value={String(totals.departments)} />
            <Stat label="Skills performed" value={String(totals.performed)} />
          </div>
        </Card>
      ) : null}

      {logs.length === 0 ? (
        <Card padded={false}>
          <EmptyState
            icon="stethoscope"
            title="No entries yet"
            body="Record placements as they happen: what you saw, what you did, and what you would do differently."
            action={
              <Button variant="primary" onClick={() => setCreating(true)}>
                Add your first entry
              </Button>
            }
          />
        </Card>
      ) : (
        <div className="space-y-2">
          {logs.map((log) => (
            <Card key={log.id}>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h3 className="text-[0.98rem] font-semibold">
                    {log.department || 'Placement'}
                  </h3>
                  <p className="mt-0.5 text-[0.8rem] text-ink-3">
                    {formatDateKey(log.date, settings.dateFormat, true)}
                    {log.location ? ` · ${log.location}` : ''}
                    {log.supervisor ? ` · ${log.supervisor}` : ''}
                  </p>
                </div>
                <Badge tone="neutral">{log.hours}h</Badge>
              </div>

              {log.activities ? (
                <p className="mt-2 text-[0.86rem] leading-relaxed text-ink-2">{log.activities}</p>
              ) : null}

              {log.skillsObserved.length || log.skillsPerformed.length ? (
                <div className="mt-2.5 space-y-1.5">
                  {log.skillsPerformed.length ? (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[0.74rem] font-medium text-ink-3">Performed:</span>
                      {log.skillsPerformed.map((s) => (
                        <Badge key={s} tone="ok">
                          {s}
                        </Badge>
                      ))}
                    </div>
                  ) : null}
                  {log.skillsObserved.length ? (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[0.74rem] font-medium text-ink-3">Observed:</span>
                      {log.skillsObserved.map((s) => (
                        <Badge key={s} tone="neutral">
                          {s}
                        </Badge>
                      ))}
                    </div>
                  ) : null}
                </div>
              ) : null}

              {log.reflection ? (
                <div className="mt-3 rounded-md bg-surface-2 px-3 py-2.5">
                  <p className="mb-1 text-[0.72rem] font-semibold uppercase tracking-[0.08em] text-ink-3">
                    Reflection
                  </p>
                  <p className="text-[0.85rem] leading-relaxed text-ink-2">{log.reflection}</p>
                </div>
              ) : null}

              <div className="mt-3 flex justify-end gap-1">
                <Button
                  size="sm"
                  variant="ghost"
                  icon="edit"
                  aria-label="Edit entry"
                  onClick={() => setEditing(log)}
                />
                <Button
                  size="sm"
                  variant="ghost"
                  icon="trash"
                  aria-label="Delete entry"
                  onClick={() => setDeleting(log)}
                />
              </div>
            </Card>
          ))}
        </div>
      )}

      <LogSheet
        open={creating || !!editing}
        log={editing}
        onClose={() => {
          setCreating(false);
          setEditing(null);
        }}
      />

      <ConfirmDialog
        open={!!deleting}
        title="Delete this entry?"
        body="This cannot be undone."
        onCancel={() => setDeleting(null)}
        onConfirm={async () => {
          if (deleting) await deleteClinicalLog(deleting.id);
          setDeleting(null);
        }}
      />
    </Page>
  );
}

function LogSheet({
  open,
  log,
  onClose,
}: {
  open: boolean;
  log: ClinicalLog | null;
  onClose: () => void;
}) {
  const toast = useToast();
  const [date, setDate] = useState(todayKey());
  const [department, setDepartment] = useState('');
  const [location, setLocation] = useState('');
  const [supervisor, setSupervisor] = useState('');
  const [hours, setHours] = useState(4);
  const [activities, setActivities] = useState('');
  const [observed, setObserved] = useState('');
  const [performed, setPerformed] = useState('');
  const [notes, setNotes] = useState('');
  const [reflection, setReflection] = useState('');
  const [loadedId, setLoadedId] = useState<string | null>(null);

  const key = log?.id ?? (open ? 'new' : null);
  if (key !== loadedId) {
    setLoadedId(key);
    setDate(log?.date ?? todayKey());
    setDepartment(log?.department ?? '');
    setLocation(log?.location ?? '');
    setSupervisor(log?.supervisor ?? '');
    setHours(log?.hours ?? 4);
    setActivities(log?.activities ?? '');
    setObserved((log?.skillsObserved ?? []).join(', '));
    setPerformed((log?.skillsPerformed ?? []).join(', '));
    setNotes(log?.notes ?? '');
    setReflection(log?.reflection ?? '');
  }

  const split = (v: string) =>
    v
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

  return (
    <Sheet open={open} onClose={onClose} title={log ? 'Edit entry' : 'New logbook entry'}>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Date">
          <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
        <Field label="Hours">
          <Input
            type="number"
            min={0}
            step={0.5}
            value={hours}
            onChange={(e) => setHours(Number(e.target.value))}
          />
        </Field>
      </div>

      <Field className="mt-3" label="Department">
        <Input
          value={department}
          onChange={(e) => setDepartment(e.target.value)}
          placeholder="e.g. Internal Medicine"
          data-autofocus
        />
      </Field>
      <Field className="mt-3" label="Location">
        <Input value={location} onChange={(e) => setLocation(e.target.value)} placeholder="Hospital or clinic" />
      </Field>
      <Field className="mt-3" label="Supervisor">
        <Input value={supervisor} onChange={(e) => setSupervisor(e.target.value)} />
      </Field>

      <Field className="mt-3" label="Activities">
        <Textarea
          rows={3}
          value={activities}
          onChange={(e) => setActivities(e.target.value)}
          placeholder="What the session involved."
        />
      </Field>

      <Field className="mt-3" label="Skills observed" hint="Comma separated.">
        <Input value={observed} onChange={(e) => setObserved(e.target.value)} />
      </Field>
      <Field className="mt-3" label="Skills performed" hint="Comma separated.">
        <Input value={performed} onChange={(e) => setPerformed(e.target.value)} />
      </Field>

      <Field className="mt-3" label="Notes">
        <Textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
      </Field>
      <Field className="mt-3" label="Reflection" hint="What would you do differently?">
        <Textarea rows={3} value={reflection} onChange={(e) => setReflection(e.target.value)} />
      </Field>

      <Button
        className="mt-5"
        block
        variant="primary"
        disabled={!date}
        onClick={async () => {
          await putClinicalLog({
            id: log?.id ?? newId(),
            date,
            department: department.trim(),
            location: location.trim(),
            supervisor: supervisor.trim(),
            hours,
            activities: activities.trim(),
            skillsObserved: split(observed),
            skillsPerformed: split(performed),
            notes: notes.trim(),
            reflection: reflection.trim(),
            createdAt: log?.createdAt ?? Date.now(),
            updatedAt: Date.now(),
          });
          toast.push(log ? 'Entry updated.' : 'Entry added.', 'neutral');
          onClose();
        }}
      >
        {log ? 'Save' : 'Add entry'}
      </Button>
    </Sheet>
  );
}
