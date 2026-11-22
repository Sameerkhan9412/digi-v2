'use client';

import { newPasswordSchema } from '@digimart/shared';
import { Button, Input, useToast } from '@digimart/ui';
import { KeyRound } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { type FormEvent, useState } from 'react';

export function PasswordForm({ hasPassword }: { hasPassword: boolean }) {
  const router = useRouter();
  const toast = useToast();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [errors, setErrors] = useState<{ current?: string; next?: string; confirm?: string }>({});
  const [pending, setPending] = useState(false);

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const found: typeof errors = {};
    if (hasPassword && !current) found.current = 'Enter your current password';
    const parsed = newPasswordSchema.safeParse(next);
    if (!parsed.success) found.next = parsed.error.issues[0]?.message;
    if (confirm !== next) found.confirm = 'The two passwords do not match';
    setErrors(found);
    if (Object.keys(found).length > 0) return;

    setPending(true);
    try {
      const response = await fetch('/api/account/password', {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          ...(hasPassword && { currentPassword: current }),
          newPassword: next,
        }),
      });
      if (response.ok) {
        toast.show({
          title: hasPassword ? 'Password changed' : 'Password set',
          description: 'You can now sign in with it.',
          variant: 'success',
        });
        setCurrent('');
        setNext('');
        setConfirm('');
        router.refresh();
        return;
      }
      const json = (await response.json().catch(() => ({}))) as {
        error?: { code?: string; message?: string };
      };
      const message = json.error?.message ?? 'Could not save the password. Please try again.';
      setErrors(
        json.error?.code === 'INVALID_CREDENTIALS' ? { current: message } : { next: message },
      );
    } catch {
      setErrors({ next: 'You appear to be offline. Check your connection and try again.' });
    } finally {
      setPending(false);
    }
  };

  return (
    <form
      onSubmit={(event) => void onSubmit(event)}
      noValidate
      className="mt-6 flex flex-col gap-4"
    >
      {hasPassword ? (
        <Input
          label="Current password"
          name="current-password"
          type="password"
          autoComplete="current-password"
          leftIcon={<KeyRound />}
          value={current}
          onChange={(event) => setCurrent(event.target.value)}
          error={errors.current}
          required
        />
      ) : null}
      <Input
        label="New password"
        name="new-password"
        type="password"
        autoComplete="new-password"
        leftIcon={<KeyRound />}
        value={next}
        onChange={(event) => setNext(event.target.value)}
        error={errors.next}
        hint="At least 8 characters, with a letter and a number."
        required
      />
      <Input
        label="Confirm new password"
        name="confirm-password"
        type="password"
        autoComplete="new-password"
        leftIcon={<KeyRound />}
        value={confirm}
        onChange={(event) => setConfirm(event.target.value)}
        error={errors.confirm}
        required
      />
      <Button
        type="submit"
        variant="primary"
        size="lg"
        fullWidth
        loading={pending}
        loadingLabel="Saving"
      >
        {hasPassword ? 'Change password' : 'Set password'}
      </Button>
    </form>
  );
}
