import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { getCurrentUser } from '@/lib/auth/session';
import { PasswordForm } from './password-form';

export const metadata: Metadata = {
  title: 'Account security',
  robots: { index: false, follow: false },
};

/** Set or change the password. Email-code and Google sign-in keep working either way. */
export default async function SecurityPage() {
  const user = await getCurrentUser();
  if (!user) redirect(`/login?callbackUrl=${encodeURIComponent('/account/security')}`);

  return (
    <div className="mx-auto max-w-lg px-4 py-12">
      <div className="rounded-card bg-surface p-6 shadow-neu-raised sm:p-8">
        <h1 className="text-2xl font-semibold">Account security</h1>
        <p className="mt-1 text-sm text-muted">
          {user.hasPassword
            ? 'You can sign in with your password or with an email code. Change your password below.'
            : 'Add a password to sign in without waiting for an email. You can still use email codes.'}
        </p>
        <PasswordForm hasPassword={user.hasPassword} />
      </div>
    </div>
  );
}
