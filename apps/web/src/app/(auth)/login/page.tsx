import { APP_NAME } from '@digimart/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getCurrentUser } from '@/lib/auth/session';
import { getServerEnv } from '@/lib/env';
import { safeCallbackUrl } from '@/lib/safe-redirect';
import { LoginForm } from './login-form';

export function generateMetadata(): Metadata {
  return {
    title: 'Sign in or create an account',
    description: `Sign in to ${APP_NAME} with your email or Google to contact suppliers, post requirements and receive quotes.`,
    alternates: { canonical: '/login' },
    robots: { index: false, follow: true },
  };
}

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const callbackUrl = safeCallbackUrl(params.callbackUrl);

  const user = await getCurrentUser();
  if (user) {
    redirect(
      user.profileComplete
        ? callbackUrl
        : `/account/complete-profile?callbackUrl=${encodeURIComponent(callbackUrl)}`,
    );
  }

  return (
    <div className="w-full max-w-md rounded-card bg-surface p-6 shadow-neu-raised sm:p-8">
      <h1 className="text-2xl font-semibold">Sign in or sign up</h1>
      <p className="mt-1 text-sm text-muted">
        One account to buy and sell on {APP_NAME}. New here? We&apos;ll create your account.
      </p>
      <LoginForm
        callbackUrl={callbackUrl}
        googleClientId={getServerEnv().NEXT_PUBLIC_GOOGLE_CLIENT_ID}
      />
      <p className="mt-5 text-center text-sm text-teal">
        New to {APP_NAME}?{' '}
        <Link
          href={
            callbackUrl === '/'
              ? '/signup'
              : `/signup?callbackUrl=${encodeURIComponent(callbackUrl)}`
          }
          className="font-semibold text-brand-strong hover:underline"
        >
          Create a free account
        </Link>
      </p>
    </div>
  );
}
