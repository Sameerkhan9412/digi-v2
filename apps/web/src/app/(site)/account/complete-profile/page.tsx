import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { getCurrentUser } from '@/lib/auth/session';
import { safeCallbackUrl } from '@/lib/safe-redirect';
import { CompleteProfileForm } from './complete-profile-form';

export function generateMetadata(): Metadata {
  return { title: 'Complete your profile', robots: { index: false, follow: false } };
}

/** Shown after the first sign-in: name and mobile number (stored, not verified yet). */
export default async function CompleteProfilePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const callbackUrl = safeCallbackUrl(params.callbackUrl);
  const user = await getCurrentUser();
  if (!user) redirect(`/login?callbackUrl=${encodeURIComponent('/account/complete-profile')}`);

  return (
    <div className="mx-auto max-w-lg px-4 py-12">
      <div className="rounded-card bg-surface p-6 shadow-neu-raised sm:p-8">
        <h1 className="text-2xl font-semibold">Tell us about you</h1>
        <p className="mt-1 text-sm text-muted">
          Suppliers use these details to reply to your enquiries. Your mobile number is only shared
          with sellers you contact.
        </p>
        <CompleteProfileForm
          defaultName={user.name ?? ''}
          defaultPhone={user.phone ?? ''}
          callbackUrl={callbackUrl}
        />
      </div>
    </div>
  );
}
