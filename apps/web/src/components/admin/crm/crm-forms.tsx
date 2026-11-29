'use client';

import type { Schemas } from '@digimart/api-client';
import { Button, Card, Input, Select, Textarea, useToast } from '@digimart/ui';
import { useMutation } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { type FormEvent, type ReactNode, useEffect, useState } from 'react';
import { ApiError, clientApi, errorMessage, unwrap } from '@/lib/client-api';
import { CALL_OUTCOMES } from '@/lib/crm-constants';

/** A text field from a submitted form (never a file). */
const field = (form: FormData, key: string): string => {
  const value = form.get(key);
  return typeof value === 'string' ? value : '';
};

/** A datetime-local value (the browser's own time zone) as an ISO instant. */
const toIso = (local: string) => new Date(local).toISOString();

/**
 * Earliest value the date pickers allow: right now in the browser's time zone. Set after the
 * page loads, because the server renders in a different time zone and would not match.
 */
function useNowLocal(): string | undefined {
  const [value, setValue] = useState<string | undefined>();
  useEffect(() => {
    const d = new Date();
    d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
    setValue(d.toISOString().slice(0, 16));
  }, []);
  return value;
}

/** Runs an API call, shows a toast and refreshes the page; errors stay under the form. */
function useAction<T>(run: (input: T) => Promise<unknown>, done: string, onDone?: () => void) {
  const router = useRouter();
  const toast = useToast();
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});
  const mutation = useMutation({
    mutationFn: run,
    onSuccess: () => {
      setError(null);
      setFields({});
      toast.show({ title: done, variant: 'success' });
      onDone?.();
      router.refresh();
    },
    onError: (cause) => {
      if (cause instanceof ApiError) setFields(cause.fieldErrors());
      setError(errorMessage(cause));
    },
  });
  return { mutation, error, fields };
}

function FormCard({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Card elevation="raised-sm" className="flex flex-col gap-3">
      <h2 className="text-base font-semibold">{title}</h2>
      {children}
    </Card>
  );
}

const ErrorLine = ({ message }: { message: string | null }) =>
  message ? (
    <p role="alert" className="text-sm text-danger">
      {message}
    </p>
  ) : null;

/* ───────────── lead actions ───────────── */

export function LogCallForm({ leadId }: { leadId: string }) {
  const minNow = useNowLocal();
  const [outcome, setOutcome] = useState('CONNECTED');
  const { mutation, error, fields } = useAction((form: FormData) => {
    const text = (key: string) => field(form, key).trim() || undefined;
    const next = text('nextFollowUpAt');
    const minutes = text('minutes');
    return unwrap(
      clientApi.POST('/api/v1/admin/crm/leads/{id}/calls', {
        params: { path: { id: leadId } },
        body: {
          outcome: outcome as (typeof CALL_OUTCOMES)[number][0],
          customerResponse: text('customerResponse'),
          interest: text('interest') as 'LOW' | 'MEDIUM' | 'HIGH' | undefined,
          requirements: text('requirements'),
          notes: text('notes'),
          durationSeconds: minutes ? Math.round(Number(minutes) * 60) : undefined,
          nextFollowUpAt: next ? toIso(next) : undefined,
        },
      }),
    );
  }, 'Call recorded');
  const needsTime = outcome === 'CALLBACK_REQUESTED' || outcome === 'FOLLOW_UP_REQUIRED';
  return (
    <FormCard title="Log a call">
      <form
        key={String(mutation.isSuccess)}
        className="flex flex-col gap-3"
        onSubmit={(event: FormEvent<HTMLFormElement>) => {
          event.preventDefault();
          mutation.mutate(new FormData(event.currentTarget));
        }}
      >
        <Select
          label="Outcome"
          value={outcome}
          onChange={(event) => setOutcome(event.target.value)}
          options={CALL_OUTCOMES.map(([value, label]) => ({ value, label }))}
        />
        <Select
          label="How interested did they sound?"
          name="interest"
          defaultValue=""
          placeholder="Not sure"
          options={[
            { value: 'HIGH', label: 'High' },
            { value: 'MEDIUM', label: 'Medium' },
            { value: 'LOW', label: 'Low' },
          ]}
        />
        <Textarea
          label="What the customer said"
          name="customerResponse"
          rows={2}
          maxLength={1000}
        />
        <Textarea label="What they need" name="requirements" rows={2} maxLength={1000} />
        <Textarea label="Notes" name="notes" rows={2} maxLength={2000} />
        <Input
          label="Call length in minutes (only if you know it)"
          name="minutes"
          type="number"
          min={0}
          max={600}
          step={0.5}
        />
        <Input
          label={needsTime ? 'Call again on' : 'Call again on (optional)'}
          name="nextFollowUpAt"
          type="datetime-local"
          min={minNow}
          required={needsTime}
          error={fields.nextFollowUpAt}
        />
        <ErrorLine message={error} />
        <Button type="submit" variant="primary" loading={mutation.isPending}>
          Save call
        </Button>
      </form>
    </FormCard>
  );
}

export function NoteForm({ leadId }: { leadId: string }) {
  const { mutation, error } = useAction(
    (body: string) =>
      unwrap(
        clientApi.POST('/api/v1/admin/crm/leads/{id}/notes', {
          params: { path: { id: leadId } },
          body: { body },
        }),
      ),
    'Note added',
  );
  return (
    <FormCard title="Add a note">
      <form
        key={String(mutation.isSuccess)}
        className="flex flex-col gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          mutation.mutate(field(new FormData(event.currentTarget), 'body'));
        }}
      >
        <Textarea label="Note" hideLabel name="body" rows={3} maxLength={2000} required />
        <ErrorLine message={error} />
        <Button type="submit" loading={mutation.isPending}>
          Add note
        </Button>
      </form>
    </FormCard>
  );
}

export function FollowUpForm({ leadId }: { leadId: string }) {
  const minNow = useNowLocal();
  const { mutation, error, fields } = useAction(
    (form: FormData) =>
      unwrap(
        clientApi.POST('/api/v1/admin/crm/leads/{id}/follow-ups', {
          params: { path: { id: leadId } },
          body: {
            dueAt: toIso(field(form, 'dueAt')),
            kind: form.get('kind') === 'CALLBACK' ? 'CALLBACK' : 'FOLLOW_UP',
            note: field(form, 'note').trim() || undefined,
          },
        }),
      ),
    'Follow-up scheduled',
  );
  return (
    <FormCard title="Schedule a follow-up">
      <form
        key={String(mutation.isSuccess)}
        className="flex flex-col gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          mutation.mutate(new FormData(event.currentTarget));
        }}
      >
        <Input
          label="When"
          name="dueAt"
          type="datetime-local"
          min={minNow}
          required
          error={fields.dueAt}
        />
        <Select
          label="Type"
          name="kind"
          defaultValue="FOLLOW_UP"
          options={[
            { value: 'FOLLOW_UP', label: 'Follow-up' },
            { value: 'CALLBACK', label: 'Customer asked for a callback' },
          ]}
        />
        <Input label="Note (optional)" name="note" maxLength={500} />
        <ErrorLine message={error} />
        <Button type="submit" loading={mutation.isPending}>
          Schedule
        </Button>
      </form>
    </FormCard>
  );
}

const STATUS_OPTIONS = [
  ['NEW', 'New'],
  ['CONTACTED', 'Contacted'],
  ['INTERESTED', 'Interested'],
  ['FOLLOW_UP', 'Follow-up'],
  ['PAYMENT_PENDING', 'Payment pending'],
  ['CONVERTED', 'Converted'],
  ['LOST', 'Lost'],
  ['DO_NOT_CONTACT', 'Do not contact'],
] as const;

export function StatusForm({ leadId, current }: { leadId: string; current: string }) {
  const { mutation, error } = useAction(
    (form: FormData) =>
      unwrap(
        clientApi.PATCH('/api/v1/admin/crm/leads/{id}/status', {
          params: { path: { id: leadId } },
          body: {
            status: field(form, 'status') as (typeof STATUS_OPTIONS)[number][0],
            reason: field(form, 'reason').trim() || undefined,
          },
        }),
      ),
    'Status updated',
  );
  return (
    <FormCard title="Change status">
      <form
        className="flex flex-col gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          mutation.mutate(new FormData(event.currentTarget));
        }}
      >
        <Select
          label="Status"
          name="status"
          defaultValue={current}
          options={STATUS_OPTIONS.map(([value, label]) => ({ value, label }))}
        />
        <Input label="Reason (optional)" name="reason" maxLength={500} />
        <ErrorLine message={error} />
        <Button type="submit" loading={mutation.isPending}>
          Update status
        </Button>
      </form>
    </FormCard>
  );
}

export function AssignForm({
  leadId,
  current,
  team,
}: {
  leadId: string;
  current: string | null;
  team: { userId: string; label: string }[];
}) {
  const { mutation, error } = useAction(
    (form: FormData) =>
      unwrap(
        clientApi.POST('/api/v1/admin/crm/leads/{id}/assign', {
          params: { path: { id: leadId } },
          body: {
            assigneeId: field(form, 'assigneeId') || null,
            reason: field(form, 'reason').trim() || undefined,
          },
        }),
      ),
    'Lead assigned',
  );
  return (
    <FormCard title="Assign">
      <form
        className="flex flex-col gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          mutation.mutate(new FormData(event.currentTarget));
        }}
      >
        <Select
          label="Assigned to"
          name="assigneeId"
          defaultValue={current ?? ''}
          placeholder="Unassigned"
          options={team.map((member) => ({ value: member.userId, label: member.label }))}
        />
        <Input label="Reason (optional)" name="reason" maxLength={500} />
        <ErrorLine message={error} />
        <Button type="submit" loading={mutation.isPending}>
          Save assignment
        </Button>
      </form>
    </FormCard>
  );
}

/** Done / Cancel for one follow-up row. */
export function FollowUpButtons({ id }: { id: string }) {
  const router = useRouter();
  const toast = useToast();
  const mutation = useMutation({
    mutationFn: (action: 'done' | 'cancel') =>
      unwrap(
        clientApi.PATCH('/api/v1/admin/crm/follow-ups/{id}', {
          params: { path: { id } },
          body: { action },
        }),
      ),
    onSuccess: (_data, action) => {
      toast.show({
        title: action === 'done' ? 'Marked done' : 'Follow-up cancelled',
        variant: 'success',
      });
      router.refresh();
    },
    onError: (cause) => toast.show({ title: errorMessage(cause), variant: 'error' }),
  });
  return (
    <span className="flex gap-2">
      <Button size="sm" onClick={() => mutation.mutate('done')} loading={mutation.isPending}>
        Done
      </Button>
      <Button size="sm" variant="ghost" onClick={() => mutation.mutate('cancel')}>
        Cancel
      </Button>
    </span>
  );
}

/* ───────────── team ───────────── */

export function AutoAssignButton() {
  const router = useRouter();
  const toast = useToast();
  const [mode, setMode] = useState<'WORKLOAD' | 'ROUND_ROBIN'>('WORKLOAD');
  const mutation = useMutation({
    mutationFn: () =>
      unwrap(clientApi.POST('/api/v1/admin/crm/assignments/auto', { body: { mode } })),
    onSuccess: (result) => {
      toast.show({
        title: `${result.assigned} lead${result.assigned === 1 ? '' : 's'} assigned`,
        description: result.skipped > 0 ? `${result.skipped} could not be assigned.` : undefined,
        variant: 'success',
      });
      router.refresh();
    },
    onError: (cause) => toast.show({ title: errorMessage(cause), variant: 'error' }),
  });
  return (
    <div className="flex flex-wrap items-end gap-2">
      <Select
        label="Share unassigned leads"
        value={mode}
        onChange={(event) => setMode(event.target.value as typeof mode)}
        options={[
          { value: 'WORKLOAD', label: 'By workload (fewest open leads)' },
          { value: 'ROUND_ROBIN', label: 'Round robin (longest wait)' },
        ]}
      />
      <Button onClick={() => mutation.mutate()} loading={mutation.isPending}>
        Assign now
      </Button>
    </div>
  );
}

const ROLES = [
  ['TELECALLER', 'Telecalling executive'],
  ['SALES_MANAGER', 'Sales manager'],
  ['VIEWER', 'Viewer (read only)'],
] as const;

export function AddMemberForm() {
  const router = useRouter();
  const toast = useToast();
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [formKey, setFormKey] = useState(0);
  const mutation = useMutation({
    mutationFn: (form: FormData) =>
      unwrap(
        clientApi.POST('/api/v1/admin/crm/team', {
          body: {
            email: field(form, 'email').trim(),
            name: field(form, 'name').trim() || undefined,
            phone: field(form, 'phone').trim() || undefined,
            role: field(form, 'role') as (typeof ROLES)[number][0],
            dailyCallTarget: form.get('target') ? Number(form.get('target')) : undefined,
          },
        }),
      ),
    onSuccess: (result) => {
      setError(null);
      setFields({});
      setFormKey((key) => key + 1);
      toast.show({
        title: result.accountCreated ? 'Employee added and account created' : 'Employee added',
        description: 'They have been emailed how to sign in.',
        variant: 'success',
      });
      router.refresh();
    },
    onError: (cause) => {
      if (cause instanceof ApiError) setFields(cause.fieldErrors());
      setError(errorMessage(cause));
    },
  });
  return (
    <FormCard title="Add an employee">
      <p className="text-sm text-teal">
        Enter their work email. If they have no Digimart 360 account yet, fill in their name and we
        create one. They get an email with a link to sign in using a one-time code.
      </p>
      <form
        key={formKey}
        className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3"
        onSubmit={(event) => {
          event.preventDefault();
          mutation.mutate(new FormData(event.currentTarget));
        }}
      >
        <Input label="Email" name="email" type="email" required error={fields.email} />
        <Input
          label="Full name (for new accounts)"
          name="name"
          autoComplete="off"
          maxLength={80}
          error={fields.name}
        />
        <Input
          label="Mobile (optional)"
          name="phone"
          type="tel"
          placeholder="+91 98765 43210"
          error={fields.phone}
        />
        <Select
          label="Role"
          name="role"
          defaultValue="TELECALLER"
          options={ROLES.map(([value, label]) => ({ value, label }))}
        />
        <Input
          label="Daily call target"
          name="target"
          type="number"
          min={0}
          max={1000}
          placeholder="40"
        />
        <div className="flex items-end">
          <Button type="submit" variant="primary" loading={mutation.isPending}>
            Add employee
          </Button>
        </div>
      </form>
      <ErrorLine message={error} />
    </FormCard>
  );
}

export function MemberControls({
  userId,
  role,
  isActive,
  isAvailable,
}: {
  userId: string;
  role: string;
  isActive: boolean;
  isAvailable: boolean;
}) {
  const router = useRouter();
  const toast = useToast();
  const mutation = useMutation({
    mutationFn: (
      body: Partial<{
        role: 'TELECALLER' | 'SALES_MANAGER' | 'VIEWER';
        isActive: boolean;
        isAvailable: boolean;
      }>,
    ) =>
      unwrap(
        clientApi.PATCH('/api/v1/admin/crm/team/{userId}', {
          params: { path: { userId } },
          body,
        }),
      ),
    onSuccess: () => {
      toast.show({ title: 'Team member updated', variant: 'success' });
      router.refresh();
    },
    onError: (cause) => toast.show({ title: errorMessage(cause), variant: 'error' }),
  });
  return (
    <span className="flex flex-wrap items-center gap-2">
      <Select
        label="Role"
        hideLabel
        value={role}
        disabled={mutation.isPending}
        onChange={(event) =>
          mutation.mutate({ role: event.target.value as 'TELECALLER' | 'SALES_MANAGER' | 'VIEWER' })
        }
        options={ROLES.map(([value, label]) => ({ value, label }))}
      />
      <Button
        size="sm"
        onClick={() => mutation.mutate({ isAvailable: !isAvailable })}
        disabled={!isActive}
      >
        {isAvailable ? 'Mark away' : 'Mark available'}
      </Button>
      <Button
        size="sm"
        variant={isActive ? 'danger' : 'primary'}
        onClick={() => mutation.mutate({ isActive: !isActive })}
      >
        {isActive ? 'Remove access' : 'Restore access'}
      </Button>
    </span>
  );
}

/* ───────────── bulk assignment ───────────── */

/** Id of the form the table's row checkboxes belong to (they sit outside this form). */
export const BULK_FORM_ID = 'crm-bulk-assign';

/**
 * Give leads to one employee: the rows ticked in the table, or every lead in the current view.
 * The checkboxes are plain inputs tied to this form with `form="crm-bulk-assign"`, so the table
 * itself stays a server component.
 */
export function BulkAssignBar({
  team,
  filter,
  total,
  shown,
}: {
  team: { userId: string; label: string }[];
  /** The current view and filters, for "assign everything in this view". */
  filter: {
    view: string;
    q?: string;
    temperature?: string;
    status?: string;
    customerType?: string;
    assignedToId?: string;
  };
  total: number;
  shown: number;
}) {
  const router = useRouter();
  const toast = useToast();
  const [error, setError] = useState<string | null>(null);
  const mutation = useMutation({
    mutationFn: (input: { assigneeId: string | null; leadIds?: string[]; all?: boolean }) =>
      unwrap(
        clientApi.POST('/api/v1/admin/crm/assignments/bulk', {
          body: input.all
            ? {
                assigneeId: input.assigneeId,
                filter: filter as Schemas['BulkAssignCrmInput']['filter'],
              }
            : { assigneeId: input.assigneeId, leadIds: input.leadIds },
        }),
      ),
    onSuccess: (result) => {
      setError(null);
      toast.show({
        title: `${result.assigned} lead${result.assigned === 1 ? '' : 's'} assigned`,
        description:
          [
            result.skipped > 0
              ? `${result.skipped} skipped (closed, do not contact, or already theirs).`
              : '',
            result.remaining > 0 ? `${result.remaining} more match: run it again.` : '',
          ]
            .filter(Boolean)
            .join(' ') || undefined,
        variant: 'success',
      });
      router.refresh();
    },
    onError: (cause) => setError(errorMessage(cause)),
  });

  return (
    <form
      id={BULK_FORM_ID}
      aria-label="Assign leads to an employee"
      className="flex flex-col gap-2 rounded-card bg-surface p-4 shadow-neu-raised-sm"
      onSubmit={(event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        const assignee = field(data, 'assigneeId');
        const leadIds = data.getAll('leadId').filter((v): v is string => typeof v === 'string');
        const submitter = event.nativeEvent.submitter as HTMLButtonElement | null;
        const all = submitter?.value === 'all';
        if (!all && leadIds.length === 0) {
          setError('Tick the leads you want to give, or use "Assign every lead in this view".');
          return;
        }
        mutation.mutate({ assigneeId: assignee || null, leadIds, all });
      }}
    >
      <div className="flex flex-wrap items-end gap-2">
        <Select
          label="Give leads to"
          name="assigneeId"
          required
          placeholder="Choose an employee"
          options={team.map((member) => ({ value: member.userId, label: member.label }))}
        />
        <Button type="submit" name="mode" value="selected" loading={mutation.isPending}>
          Assign ticked leads
        </Button>
        <Button type="submit" name="mode" value="all" variant="ghost" disabled={mutation.isPending}>
          Assign every lead in this view ({Math.min(total, 500)}
          {total > shown ? ' at most' : ''})
        </Button>
      </div>
      <p className="text-xs text-muted">
        Their calls, notes and follow-ups move with each lead. Closed and do-not-contact leads are
        left alone.
      </p>
      <ErrorLine message={error} />
    </form>
  );
}

/** Header checkbox that ticks or clears every lead on the page. */
export function SelectAllRows() {
  return (
    <input
      type="checkbox"
      aria-label="Select every lead on this page"
      className="size-4 accent-brand"
      onChange={(event) => {
        const boxes = document.querySelectorAll<HTMLInputElement>(
          `input[name="leadId"][form="${BULK_FORM_ID}"]:not(:disabled)`,
        );
        boxes.forEach((box) => {
          box.checked = event.target.checked;
        });
      }}
    />
  );
}
