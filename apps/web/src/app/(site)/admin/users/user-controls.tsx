'use client';

import { Button, Checkbox, Modal, Select, Textarea, useToast } from '@digimart/ui';
import { useMutation } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { clientApi, errorMessage, unwrap } from '@/lib/client-api';

type Role = 'BUYER' | 'SELLER' | 'ADMIN';

const ROLE_LABEL: Record<Role, string> = { BUYER: 'Buyer', SELLER: 'Seller', ADMIN: 'Admin' };

/**
 * Role picker with the API's rules built in: sellers own a company, company owners cannot be
 * plain buyers, and nobody changes their own role.
 */
export function RoleSelect({
  id,
  name,
  role,
  hasCompany,
  self,
}: {
  id: string;
  name: string;
  role: Role;
  hasCompany: boolean;
  self: boolean;
}) {
  const router = useRouter();
  const toast = useToast();
  const [pending, setPending] = useState<Role | null>(null);
  const mutation = useMutation({
    mutationFn: (next: Role) =>
      unwrap(
        clientApi.PATCH('/api/v1/admin/users/{id}', {
          params: { path: { id } },
          body: { role: next },
        }),
      ),
    onSuccess: (_user, next) => {
      setPending(null);
      toast.show({
        title: `${name} is now ${ROLE_LABEL[next].toLowerCase()}`,
        variant: 'success',
      });
      router.refresh();
    },
    onError: (error) => toast.show({ title: errorMessage(error), variant: 'error' }),
  });

  const options = (['BUYER', 'SELLER', 'ADMIN'] as const).map((value) => ({
    value,
    label: ROLE_LABEL[value],
    disabled:
      value !== role && ((value === 'SELLER' && !hasCompany) || (value === 'BUYER' && hasCompany)),
  }));

  return (
    <>
      <Select
        label={`Role of ${name}`}
        hideLabel
        value={role}
        options={options}
        disabled={self || mutation.isPending}
        selectClassName="h-9 min-w-28 text-sm"
        onChange={(event) => setPending(event.target.value as Role)}
      />
      <Modal
        open={pending !== null}
        onClose={() => setPending(null)}
        size="sm"
        title={`Make ${name} ${pending ? ROLE_LABEL[pending].toLowerCase() : ''}?`}
        description={
          pending === 'ADMIN'
            ? 'Admins can moderate sellers, edit the homepage and block users.'
            : 'They lose the permissions of their current role.'
        }
        footer={
          <>
            <Button onClick={() => setPending(null)}>Cancel</Button>
            <Button
              variant={pending === 'ADMIN' ? 'danger' : 'primary'}
              loading={mutation.isPending}
              loadingLabel="Saving"
              onClick={() => pending && mutation.mutate(pending)}
            >
              Change role
            </Button>
          </>
        }
      >
        <p className="text-sm text-teal">
          The change applies within 15 minutes, or when they next sign in. Admin access is removed
          at once.
        </p>
      </Modal>
    </>
  );
}

/** Block (with reason, optionally suspending the company) or unblock a user. */
export function BlockControl({
  id,
  name,
  blocked,
  companyName,
  self,
}: {
  id: string;
  name: string;
  blocked: boolean;
  companyName: string | null;
  self: boolean;
}) {
  const router = useRouter();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [suspendCompany, setSuspendCompany] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const mutation = useMutation({
    mutationFn: () =>
      blocked
        ? unwrap(clientApi.POST('/api/v1/admin/users/{id}/unblock', { params: { path: { id } } }))
        : unwrap(
            clientApi.POST('/api/v1/admin/users/{id}/block', {
              params: { path: { id } },
              body: { reason: reason.trim(), suspendCompany },
            }),
          ),
    onSuccess: () => {
      setOpen(false);
      setReason('');
      toast.show({
        title: blocked ? `${name} unblocked` : `${name} blocked and signed out everywhere`,
        variant: 'success',
      });
      router.refresh();
    },
    onError: (cause) => setError(errorMessage(cause)),
  });

  if (self) return <span className="text-xs text-muted">You</span>;

  if (blocked) {
    return (
      <Button
        size="sm"
        loading={mutation.isPending}
        loadingLabel="Unblocking"
        onClick={() => mutation.mutate()}
      >
        Unblock
      </Button>
    );
  }

  return (
    <>
      <Button size="sm" variant="danger" onClick={() => setOpen(true)}>
        Block
      </Button>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={`Block ${name}?`}
        description="They are signed out of every device at once and cannot sign in again until unblocked."
        footer={
          <>
            <Button onClick={() => setOpen(false)}>Cancel</Button>
            <Button
              variant="danger"
              loading={mutation.isPending}
              loadingLabel="Blocking"
              onClick={() => {
                if (reason.trim().length < 5) {
                  setError('Write at least 5 characters.');
                  return;
                }
                setError(null);
                mutation.mutate();
              }}
            >
              Block user
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-4">
          <Textarea
            label="Reason (kept in the activity log)"
            required
            rows={3}
            maxLength={500}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            error={error}
          />
          {companyName ? (
            <Checkbox
              label={`Also suspend ${companyName}`}
              description="Hides the company page and all its listings from buyers."
              checked={suspendCompany}
              onChange={(event) => setSuspendCompany(event.target.checked)}
            />
          ) : null}
        </div>
      </Modal>
    </>
  );
}
