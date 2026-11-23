import { buttonClasses } from '@digimart/ui';
import type { LucideIcon } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { Breadcrumbs } from '@/components/catalog/breadcrumbs';

type Crumb = { name: string; path: string };
type Action = { label: string; href: string; variant?: 'accent' | 'primary' | 'neutral' };

/** Navy hero panel shared by the static pages. */
export function PageHero({
  crumbs,
  eyebrow,
  title,
  lead,
  actions,
  note,
}: {
  crumbs: Crumb[];
  eyebrow: string;
  title: string;
  lead: string;
  actions?: Action[];
  note?: string;
}) {
  return (
    <>
      <Breadcrumbs items={crumbs} />
      <section className="mt-6 overflow-hidden rounded-card bg-navy p-6 text-white shadow-neu-raised sm:p-10">
        <p className="text-sm font-semibold uppercase tracking-wide text-[#7FE0B8]">{eyebrow}</p>
        <h1 className="mt-2 max-w-3xl text-3xl font-semibold leading-tight sm:text-4xl">{title}</h1>
        <p className="mt-3 max-w-2xl text-lg text-white/85">{lead}</p>
        {actions?.length ? (
          <div className="mt-6 flex flex-wrap gap-3">
            {actions.map((action) => (
              <Link
                key={action.href + action.label}
                href={action.href}
                className={buttonClasses({ variant: action.variant ?? 'accent', size: 'lg' })}
              >
                {action.label}
              </Link>
            ))}
          </div>
        ) : null}
        {note ? <p className="mt-5 text-sm text-white/70">{note}</p> : null}
      </section>
    </>
  );
}

export function Section({
  id,
  title,
  intro,
  children,
}: {
  id: string;
  title: string;
  intro?: string;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={id} className="mt-12 scroll-mt-28">
      <h2 id={id} className="text-2xl font-semibold">
        {title}
      </h2>
      {intro ? <p className="mt-2 max-w-3xl text-teal">{intro}</p> : null}
      <div className="mt-5">{children}</div>
    </section>
  );
}

export type Feature = { icon: LucideIcon; title: string; text: string };

export function FeatureGrid({ items, columns = 3 }: { items: Feature[]; columns?: 2 | 3 }) {
  return (
    <ul
      className={
        columns === 2 ? 'grid gap-4 sm:grid-cols-2' : 'grid gap-4 sm:grid-cols-2 lg:grid-cols-3'
      }
    >
      {items.map(({ icon: Icon, title, text }) => (
        <li key={title} className="rounded-card bg-surface p-5 shadow-neu-raised-sm">
          <span className="flex size-11 items-center justify-center rounded-full text-brand-strong shadow-neu-inset">
            <Icon aria-hidden="true" className="size-5" />
          </span>
          <h3 className="mt-3 font-semibold">{title}</h3>
          <p className="mt-1 text-sm text-teal">{text}</p>
        </li>
      ))}
    </ul>
  );
}

export function Steps({ items }: { items: { title: string; text: string }[] }) {
  return (
    <ol className="grid gap-4 md:grid-cols-3">
      {items.map(({ title, text }, index) => (
        <li key={title} className="flex gap-4 rounded-card p-5 shadow-neu-inset">
          <span
            aria-hidden="true"
            className="flex size-10 shrink-0 items-center justify-center rounded-full bg-brand-strong font-semibold text-white"
          >
            {index + 1}
          </span>
          <div>
            <h3 className="font-semibold">{title}</h3>
            <p className="mt-1 text-sm text-teal">{text}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}

/** A detail card with an icon, label and value (or link). Hidden when the value is empty. */
export function ContactCard({
  icon: Icon,
  label,
  value,
  href,
  hint,
}: {
  icon: LucideIcon;
  label: string;
  value: string;
  href?: string;
  hint?: string;
}) {
  if (!value) return null;
  return (
    <li className="flex gap-4 rounded-card bg-surface p-5 shadow-neu-raised-sm">
      <span className="flex size-11 shrink-0 items-center justify-center rounded-full text-brand-strong shadow-neu-inset">
        <Icon aria-hidden="true" className="size-5" />
      </span>
      <div className="min-w-0">
        <p className="text-sm text-muted">{label}</p>
        {href ? (
          <a href={href} className="break-words font-semibold text-brand-strong hover:underline">
            {value}
          </a>
        ) : (
          <p className="break-words font-semibold">{value}</p>
        )}
        {hint ? <p className="mt-0.5 text-sm text-teal">{hint}</p> : null}
      </div>
    </li>
  );
}

export function CtaBand({
  title,
  text,
  actions,
}: {
  title: string;
  text: string;
  actions: Action[];
}) {
  return (
    <section className="mt-12 rounded-card bg-surface p-6 shadow-neu-raised sm:p-8">
      <h2 className="text-2xl font-semibold">{title}</h2>
      <p className="mt-2 max-w-2xl text-teal">{text}</p>
      <div className="mt-5 flex flex-wrap gap-3">
        {actions.map((action) => (
          <Link
            key={action.href + action.label}
            href={action.href}
            className={buttonClasses({ variant: action.variant ?? 'accent', size: 'lg' })}
          >
            {action.label}
          </Link>
        ))}
      </div>
    </section>
  );
}

/** Long legal text: numbered sections beside a contents list. */
export function LegalDoc({
  sections,
}: {
  sections: { id: string; title: string; body: ReactNode }[];
}) {
  return (
    <div className="mt-10 grid gap-8 lg:grid-cols-[16rem_minmax(0,1fr)]">
      <nav aria-label="Contents" className="lg:sticky lg:top-28 lg:self-start">
        <p className="text-sm font-semibold text-muted">On this page</p>
        <ol className="mt-3 flex flex-col gap-1 rounded-card bg-surface p-4 text-sm shadow-neu-raised-sm">
          {sections.map((section, index) => (
            <li key={section.id}>
              <a
                href={`#${section.id}`}
                className="block rounded-md px-2 py-1 text-teal hover:bg-white/60 hover:text-brand-strong"
              >
                {index + 1}. {section.title}
              </a>
            </li>
          ))}
        </ol>
      </nav>
      <article className="rounded-card bg-surface p-6 shadow-neu-raised-sm sm:p-8">
        {sections.map((section, index) => (
          <section
            key={section.id}
            aria-labelledby={section.id}
            className="scroll-mt-28 border-shadow-dark/60 pt-6 [&:not(:first-child)]:mt-6 [&:not(:first-child)]:border-t"
          >
            <h2 id={section.id} className="text-xl font-semibold">
              {index + 1}. {section.title}
            </h2>
            <div className="mt-3 flex flex-col gap-3 text-[15px] leading-relaxed text-navy [&_a]:font-medium [&_a]:text-brand-strong [&_a:hover]:underline [&_ul]:list-disc [&_ul]:pl-6 [&_ul]:text-teal">
              {section.body}
            </div>
          </section>
        ))}
      </article>
    </div>
  );
}
