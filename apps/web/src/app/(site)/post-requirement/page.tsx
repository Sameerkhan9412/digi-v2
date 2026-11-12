import { BadgeCheck, MessagesSquare, Timer } from 'lucide-react';
import type { Metadata } from 'next';
import { Breadcrumbs } from '@/components/catalog/breadcrumbs';
import { RequirementForm } from '@/components/leads/requirement-form';
import { getCategoryTree } from '@/lib/api';
import { getCurrentUser } from '@/lib/auth/session';

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

const one = (value: string | string[] | undefined) =>
  (Array.isArray(value) ? value[0] : value)?.trim().slice(0, 160) || undefined;

export function generateMetadata(): Metadata {
  return {
    title: 'Post your requirement and get quotes from verified suppliers',
    description:
      'Tell suppliers what you need: product, quantity and delivery city. Verified manufacturers, wholesalers and exporters send you quotations, free.',
    alternates: { canonical: '/post-requirement' },
  };
}

const PROMISES = [
  { icon: <BadgeCheck />, text: 'Reaches verified suppliers in your category' },
  { icon: <Timer />, text: 'Most buyers get their first quote within hours' },
  { icon: <MessagesSquare />, text: 'Compare quotes and chat with sellers in one place' },
];

/**
 * `/post-requirement`: the full requirement form. Pre-filled from the homepage quick form
 * (`product`, `quantity`, `unit`, `contact`), product pages (`product`, `category`) and
 * search (`q`).
 */
export default async function PostRequirementPage({ searchParams }: Props) {
  const query = await searchParams;
  const [user, tree] = await Promise.all([getCurrentUser(), getCategoryTree()]);

  const contact = one(query.contact);
  const isEmail = contact?.includes('@');
  const categorySlugs = new Set(tree.flatMap((c) => [c.slug, ...c.children.map((s) => s.slug)]));
  const category = one(query.category);
  const categories = tree.flatMap((parent) => [
    { value: parent.slug, label: parent.name },
    ...parent.children.map((child) => ({
      value: child.slug,
      label: `${parent.name} › ${child.name}`,
    })),
  ]);

  return (
    <div className="mx-auto max-w-5xl px-4 py-6 lg:px-6">
      <Breadcrumbs items={[{ name: 'Post requirement', path: '/post-requirement' }]} />
      <div className="mt-5 grid gap-8 lg:grid-cols-[minmax(0,1fr)_16rem]">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold sm:text-3xl">Post your requirement</h1>
          <p className="mt-2 text-teal">
            Describe what you are buying. Matching suppliers send you quotations to compare.
          </p>
          <div className="mt-6">
            <RequirementForm
              categories={categories}
              viewer={user ? { name: user.name, email: user.email, phone: user.phone } : null}
              loginHref={`/login?callbackUrl=${encodeURIComponent('/post-requirement')}`}
              defaults={{
                title: one(query.product) ?? one(query.title) ?? one(query.q),
                category: category && categorySlugs.has(category) ? category : undefined,
                quantity: one(query.quantity),
                unit: one(query.unit),
                email: isEmail ? contact : undefined,
                phone: contact && !isEmail ? contact : undefined,
              }}
            />
          </div>
        </div>
        <aside aria-label="Why post a requirement" className="lg:pt-24">
          <ul className="flex flex-col gap-4">
            {PROMISES.map((promise) => (
              <li
                key={promise.text}
                className="flex items-start gap-3 rounded-card p-4 text-sm shadow-neu-inset"
              >
                <span aria-hidden="true" className="text-brand-strong [&>svg]:size-5">
                  {promise.icon}
                </span>
                {promise.text}
              </li>
            ))}
          </ul>
        </aside>
      </div>
    </div>
  );
}
