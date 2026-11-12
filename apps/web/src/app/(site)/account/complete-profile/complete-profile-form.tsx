'use client';

import { updateMeSchema } from '@digimart/shared';
import { Button, Input, useToast } from '@digimart/ui';
import { Phone, UserRound } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { type FormEvent, useState } from 'react';

type FieldErrors = Partial<Record<'name' | 'phone', string>>;

export function CompleteProfileForm({
  defaultName,
  defaultPhone,
  callbackUrl,
}: {
  defaultName: string;
  defaultPhone: string;
  callbackUrl: string;
}) {
  const router = useRouter();
  const toast = useToast();
  const [errors, setErrors] = useState<FieldErrors>({});
  const [pending, setPending] = useState(false);

  const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const text = (key: string) => {
      const value = form.get(key);
      return typeof value === 'string' ? value : '';
    };
    const input = { name: text('name'), phone: text('phone') };

    // Same Zod schema as the API: instant feedback, identical rules.
    const parsed = updateMeSchema.safeParse(input);
    const next: FieldErrors = {};
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        const key = issue.path[0];
        if ((key === 'name' || key === 'phone') && !next[key]) next[key] = issue.message;
      }
    }
    if (!input.name.trim()) next.name = 'Enter your name';
    if (!input.phone.trim()) next.phone = 'Enter your mobile number';
    setErrors(next);
    if (Object.keys(next).length > 0) return;

    setPending(true);
    try {
      const response = await fetch('/api/account/profile', {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(input),
      });
      const json = (await response.json().catch(() => ({}))) as {
        error?: { message?: string; details?: { path: string; message: string }[] };
      };
      if (!response.ok) {
        const fieldErrors: FieldErrors = {};
        for (const detail of json.error?.details ?? []) {
          if (detail.path === 'name' || detail.path === 'phone')
            fieldErrors[detail.path] = detail.message;
        }
        setErrors(fieldErrors);
        if (Object.keys(fieldErrors).length === 0) {
          toast.show({
            title: 'Could not save your profile',
            description: json.error?.message,
            variant: 'error',
          });
        }
        return;
      }
      toast.show({ title: 'Profile saved', variant: 'success' });
      router.replace(callbackUrl);
      router.refresh();
    } finally {
      setPending(false);
    }
  };

  return (
    <form
      onSubmit={(event) => void onSubmit(event)}
      noValidate
      className="mt-6 flex flex-col gap-5"
    >
      <Input
        label="Full name"
        name="name"
        autoComplete="name"
        required
        leftIcon={<UserRound />}
        defaultValue={defaultName}
        error={errors.name}
      />
      <Input
        label="Mobile number"
        name="phone"
        type="tel"
        inputMode="tel"
        autoComplete="tel-national"
        required
        leftIcon={<Phone />}
        placeholder="98765 43210"
        defaultValue={defaultPhone.replace(/^\+91/, '')}
        error={errors.phone}
        hint="10-digit Indian mobile number. Verification by SMS comes later."
      />
      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
        <Link
          href={callbackUrl}
          className="inline-flex h-11 items-center justify-center px-4 text-sm font-medium text-teal hover:underline"
        >
          Skip for now
        </Link>
        <Button type="submit" variant="primary" loading={pending} loadingLabel="Saving">
          Save and continue
        </Button>
      </div>
    </form>
  );
}
