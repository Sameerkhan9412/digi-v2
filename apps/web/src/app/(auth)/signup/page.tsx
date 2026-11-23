import { APP_NAME } from '@digimart/shared';
import { BadgeCheck, Inbox, Send } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getCurrentUser } from '@/lib/auth/session';
import { getServerEnv } from '@/lib/env';
import { safeCallbackUrl } from '@/lib/safe-redirect';
import { LoginForm } from '../login/login-form';

export function generateMetadata(): Metadata {
  return {
    title: 'Create your free account',
    description: `Sign up for ${APP_NAME} with your email or Google. Free for buyers and sellers: contact suppliers, post requirements and receive quotes.`,
    alternates: { canonical: '/signup' },
    robots: { index: false, follow: true },
  };
}

const PERKS = [
  { icon: Send, text: 'Post a requirement and get quotes from verified suppliers' },
  { icon: Inbox, text: 'Send enquiries and chat with sellers in one inbox' },
  { icon: BadgeCheck, text: 'Sell too: list your products free from the same account' },
];

export default async function SignupPage({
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

  const loginHref =
    callbackUrl === '/' ? '/login' : `/login?callbackUrl=${encodeURIComponent(callbackUrl)}`;

  return (
    <div className="w-full max-w-md rounded-card bg-surface p-6 shadow-neu-raised sm:p-8">
      <h1 className="text-2xl font-semibold">Create your free account</h1>
      <p className="mt-1 text-sm text-muted">
        One account to buy and sell on {APP_NAME}. Enter your email and we will send a sign-up code.
        No password needed.
      </p>
      <ul className="mt-4 flex flex-col gap-2">
        {PERKS.map(({ icon: Icon, text }) => (
          <li key={text} className="flex items-start gap-2 text-sm text-teal">
            <Icon aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-brand-strong" />
            {text}
          </li>
        ))}
      </ul>
      <LoginForm
        callbackUrl={callbackUrl}
        googleClientId={getServerEnv().NEXT_PUBLIC_GOOGLE_CLIENT_ID}
      />
      <p className="mt-5 text-center text-sm text-teal">
        Already have an account?{' '}
        <Link href={loginHref} className="font-semibold text-brand-strong hover:underline">
          Sign in
        </Link>
      </p>
    </div>
  );
}
