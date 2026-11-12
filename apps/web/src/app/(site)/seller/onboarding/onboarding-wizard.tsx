'use client';

import { createCompanySchema, profileCompleteness } from '@digimart/shared';
import { Button, Stepper } from '@digimart/ui';
import { useMutation } from '@tanstack/react-query';
import { ArrowLeft, ArrowRight, PartyPopper } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { type ImageValue, SingleImageField } from '@/components/media/image-uploader';
import {
  AboutField,
  BusinessFields,
  type CompanyDraft,
  type CompanyErrors,
  ContactFields,
  emptyDraft,
  errorsFrom,
  payloadFrom,
  STEP_FIELDS,
} from '@/components/seller/company-fields';
import { CompletenessMeter } from '@/components/seller/completeness-meter';
import { ApiError, clientApi, errorMessage, unwrap } from '@/lib/client-api';

const STEPS = [
  { label: 'Business', description: 'Name, type, GST' },
  { label: 'Contact', description: 'Address and phone' },
  { label: 'Profile', description: 'Logo, banner, story' },
];

async function createCompany(body: ReturnType<typeof payloadFrom>) {
  const response = await fetch('/api/seller/onboard', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  }).catch(() => null);
  if (!response) throw new ApiError('NETWORK_ERROR', 'You appear to be offline.', 0);
  const json = (await response.json().catch(() => null)) as {
    data?: { company: { id: string; slug: string; name: string } };
    error?: { code: string; message: string; details?: { path: string; message: string }[] };
  } | null;
  if (response.ok && json?.data) return json.data.company;
  throw new ApiError(
    json?.error?.code ?? 'UNKNOWN_ERROR',
    json?.error?.message ?? 'Could not create your company. Please try again.',
    response.status,
    json?.error?.details ?? [],
  );
}

/**
 * Three-step seller onboarding. Steps 1–2 create the company (and switch the session to the
 * seller role); step 3 uploads the logo and banner into the new company's folder.
 */
export function OnboardingWizard({ defaults }: { defaults: Partial<CompanyDraft> }) {
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [draft, setDraft] = useState<CompanyDraft>(() => emptyDraft(defaults));
  const [errors, setErrors] = useState<CompanyErrors>({});
  const [logo, setLogo] = useState<ImageValue | null>(null);
  const [banner, setBanner] = useState<ImageValue | null>(null);
  const [company, setCompany] = useState<{ name: string; slug: string } | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);

  const set = <K extends keyof CompanyDraft>(key: K, value: CompanyDraft[K]) => {
    setDraft((current) => ({ ...current, [key]: value }));
    setErrors((current) => ({ ...current, [key]: undefined }));
  };

  const goTo = (next: number) => {
    setStep(next);
    // Move focus to the step heading so keyboard and screen-reader users follow along.
    requestAnimationFrame(() => heading.current?.focus());
  };

  const create = useMutation({
    mutationFn: () => createCompany(payloadFrom(draft)),
    onSuccess: (created) => {
      setCompany(created);
      goTo(2);
    },
    onError: (error) => {
      if (error instanceof ApiError && error.details.length > 0) {
        const fieldErrors = errorsFrom(error.details);
        setErrors(fieldErrors);
        if (STEP_FIELDS[0]?.some((field) => fieldErrors[field])) goTo(0);
      }
    },
  });

  const finish = useMutation({
    mutationFn: async () => {
      const about = draft.about.trim();
      if (!logo && !banner && !about) return;
      await unwrap(
        clientApi.PATCH('/api/v1/seller/company', {
          body: {
            ...(logo ? { logo: { url: logo.url, publicId: logo.publicId } } : {}),
            ...(banner ? { banner: { url: banner.url, publicId: banner.publicId } } : {}),
            ...(about ? { about } : {}),
          },
        }),
      );
    },
    onSuccess: () => {
      router.push('/seller');
      router.refresh();
    },
  });

  function next() {
    const parsed = createCompanySchema.safeParse(payloadFrom(draft));
    const stepFields = STEP_FIELDS[step] ?? [];
    const stepErrors = parsed.success
      ? {}
      : errorsFrom(
          parsed.error.issues
            .map((issue) => ({ path: issue.path.join('.'), message: issue.message }))
            .filter((issue) => stepFields.includes(issue.path.split('.')[0] as keyof CompanyDraft)),
        );
    if (Object.keys(stepErrors).length > 0) {
      setErrors(stepErrors);
      return;
    }
    if (step === 0) goTo(1);
    else if (step === 1) create.mutate();
  }

  const completeness = profileCompleteness({
    ...payloadFrom(draft),
    logo: logo?.url,
    banner: banner?.url,
    products: 0,
  });

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_18rem]">
      <div className="flex flex-col gap-6 rounded-card bg-surface p-5 shadow-neu-raised sm:p-7">
        <Stepper steps={STEPS} current={step} />
        <h2 ref={heading} tabIndex={-1} className="text-xl font-semibold outline-none">
          {step === 0
            ? 'Tell buyers about your business'
            : step === 1
              ? 'How buyers reach you'
              : `${company?.name ?? 'Your company'} is ready. Make it stand out`}
        </h2>

        {step === 0 ? <BusinessFields draft={draft} set={set} errors={errors} /> : null}
        {step === 1 ? <ContactFields draft={draft} set={set} errors={errors} /> : null}
        {step === 2 ? (
          <div className="flex flex-col gap-5">
            <p className="flex items-start gap-2 rounded-control p-3 text-sm text-teal shadow-neu-inset">
              <PartyPopper
                aria-hidden="true"
                className="mt-0.5 size-4 shrink-0 text-accent-strong"
              />
              Your company has been created and is under review. You can add products and answer buy
              leads now; your public profile goes live after approval.
            </p>
            <div className="grid gap-5 sm:grid-cols-[auto_1fr]">
              <SingleImageField label="Logo" value={logo} onChange={setLogo} />
              <SingleImageField
                label="Banner"
                value={banner}
                onChange={setBanner}
                aspect="banner"
              />
            </div>
            <AboutField draft={draft} set={set} errors={errors} />
          </div>
        ) : null}

        {create.isError && Object.keys(errors).length === 0 ? (
          <p role="alert" className="text-sm text-danger-strong">
            {errorMessage(create.error)}
          </p>
        ) : null}
        {finish.isError ? (
          <p role="alert" className="text-sm text-danger-strong">
            {errorMessage(finish.error)}
          </p>
        ) : null}

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-shadow-dark pt-5">
          {step === 1 ? (
            <Button
              variant="ghost"
              leftIcon={<ArrowLeft aria-hidden="true" className="size-4" />}
              onClick={() => goTo(0)}
            >
              Back
            </Button>
          ) : step === 2 ? (
            <Link href="/seller" className="text-sm font-medium text-teal hover:underline">
              Skip for now
            </Link>
          ) : (
            <span />
          )}
          {step < 2 ? (
            <Button
              variant={step === 1 ? 'accent' : 'primary'}
              loading={create.isPending}
              loadingLabel="Creating your company"
              rightIcon={<ArrowRight aria-hidden="true" className="size-4" />}
              onClick={next}
            >
              {step === 1 ? 'Create my company' : 'Continue'}
            </Button>
          ) : (
            <Button
              variant="accent"
              loading={finish.isPending}
              loadingLabel="Saving profile"
              onClick={() => finish.mutate()}
            >
              Go to my dashboard
            </Button>
          )}
        </div>
      </div>
      <aside className="self-start rounded-card bg-surface p-5 shadow-neu-raised-sm lg:sticky lg:top-40">
        <CompletenessMeter completeness={completeness} compact />
        <p className="mt-4 text-xs text-muted">Adding your first product completes the last 15%.</p>
      </aside>
    </div>
  );
}
