import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { getCurrentUser } from '@/lib/auth/session';
import { OnboardingWizard } from './onboarding-wizard';

export const metadata: Metadata = {
  title: 'Start selling on Digimart 360',
  robots: { index: false, follow: false },
};

/** `/seller/onboarding`: signed-in users without a company (middleware handles the rest). */
export default async function SellerOnboardingPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const companyName = typeof params.company === 'string' ? params.company.trim().slice(0, 120) : '';
  const user = await getCurrentUser();
  if (!user) redirect('/login?callbackUrl=%2Fseller%2Fonboarding');
  if (user.company) redirect('/seller');

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 lg:px-6">
      <h1 className="text-2xl font-semibold sm:text-3xl">Start selling, free</h1>
      <p className="mt-1 max-w-2xl text-teal">
        Three short steps. Buyers across India find you, send enquiries and buy leads arrive in your
        inbox.
      </p>
      <div className="mt-6">
        <OnboardingWizard
          defaults={{
            name: companyName,
            contactPerson: user.name ?? '',
            email: user.email,
            phone: user.phone ?? '',
          }}
        />
      </div>
    </div>
  );
}
