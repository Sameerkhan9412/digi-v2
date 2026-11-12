'use client';

import { emailSchema } from '@digimart/shared';
import { Button, Input, useToast } from '@digimart/ui';
import { type FormEvent, useState } from 'react';

/**
 * Newsletter field. There is no subscription endpoint yet (CMS, Phase 2), so the form says so
 * honestly instead of pretending to save the address.
 */
export function NewsletterForm() {
  const toast = useToast();
  const [error, setError] = useState<string | null>(null);

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const email = new FormData(event.currentTarget).get('email');
    const result = emailSchema.safeParse(email);
    if (!result.success) {
      setError(result.error.issues[0]?.message ?? 'Enter a valid email address');
      return;
    }
    setError(null);
    toast.show({
      title: 'Newsletter sign-up opens soon',
      description: 'We have not saved your email. Please check back after launch.',
      variant: 'info',
    });
  };

  return (
    <form
      onSubmit={onSubmit}
      noValidate
      className="flex max-w-sm flex-col gap-2 sm:flex-row sm:items-start"
    >
      <Input
        label="Get trade updates by email"
        name="email"
        type="email"
        autoComplete="email"
        placeholder="you@company.com"
        error={error}
        className="flex-1"
      />
      <Button type="submit" variant="primary" className="sm:mt-[1.625rem]">
        Subscribe
      </Button>
    </form>
  );
}
