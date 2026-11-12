import type { Metadata } from 'next';
import Link from 'next/link';
import { AdminHeader } from '@/components/admin/list-chrome';
import { getAdminPlansAndPacks } from '@/lib/admin';
import { PacksEditor, PlansEditor } from './plan-editors';

export const metadata: Metadata = { title: 'Plans & packs' };

export default async function AdminPlansPage() {
  const { plans, packs } = await getAdminPlansAndPacks();
  return (
    <div className="flex flex-col gap-8">
      <AdminHeader
        title="Plans & credit packs"
        description={
          <>
            What sellers can buy on{' '}
            <Link href="/pricing" className="underline">
              /pricing
            </Link>
            . Prices exclude 18% GST. Changes show on the pricing page at once.
          </>
        }
      />
      <section aria-labelledby="plans-heading" className="flex flex-col gap-3">
        <h2 id="plans-heading" className="text-lg font-semibold">
          Membership plans
        </h2>
        <PlansEditor plans={plans} />
      </section>
      <section aria-labelledby="packs-heading" className="flex flex-col gap-3">
        <h2 id="packs-heading" className="text-lg font-semibold">
          Lead credit packs
        </h2>
        <PacksEditor packs={packs} />
      </section>
    </div>
  );
}
