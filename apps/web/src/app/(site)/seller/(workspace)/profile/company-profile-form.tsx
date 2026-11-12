'use client';

import { profileCompleteness, updateCompanySchema } from '@digimart/shared';
import { Button, useToast } from '@digimart/ui';
import { useMutation } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { type ImageValue, SingleImageField } from '@/components/media/image-uploader';
import {
  AboutField,
  BusinessFields,
  type CompanyDraft,
  type CompanyErrors,
  ContactFields,
  draftFrom,
  errorsFrom,
  payloadFrom,
} from '@/components/seller/company-fields';
import { CompletenessMeter } from '@/components/seller/completeness-meter';
import { ApiError, clientApi, errorMessage, unwrap } from '@/lib/client-api';
import type { SellerCompany } from '@/lib/seller';

const imageOf = (image: SellerCompany['logo']): ImageValue | null =>
  image ? { url: image.url, publicId: '', alt: image.alt } : null;

/** Edit the whole company profile, with a live completeness preview. */
export function CompanyProfileForm({
  company,
  liveProducts,
}: {
  company: SellerCompany;
  liveProducts: number;
}) {
  const router = useRouter();
  const toast = useToast();
  const [draft, setDraft] = useState<CompanyDraft>(() => draftFrom(company));
  const [errors, setErrors] = useState<CompanyErrors>({});
  const [logo, setLogo] = useState<ImageValue | null>(() => imageOf(company.logo));
  const [banner, setBanner] = useState<ImageValue | null>(() => imageOf(company.banner));

  const set = <K extends keyof CompanyDraft>(key: K, value: CompanyDraft[K]) => {
    setDraft((current) => ({ ...current, [key]: value }));
    setErrors((current) => ({ ...current, [key]: undefined }));
  };

  // Only send an image when it changed: a new upload, or removed (null).
  const imageChange = (image: ImageValue | null, original: SellerCompany['logo']) => {
    if (image && image.url !== original?.url) return { url: image.url, publicId: image.publicId };
    if (!image && original) return null;
    return undefined;
  };

  const save = useMutation({
    mutationFn: (body: ReturnType<typeof updateCompanySchema.parse>) =>
      unwrap(clientApi.PATCH('/api/v1/seller/company', { body })),
    onSuccess: () => {
      toast.show({ title: 'Company profile saved', variant: 'success' });
      router.refresh();
    },
    onError: (error) => {
      if (error instanceof ApiError) setErrors(errorsFrom(error.details));
    },
  });

  function submit() {
    const logoChange = imageChange(logo, company.logo);
    const bannerChange = imageChange(banner, company.banner);
    const parsed = updateCompanySchema.safeParse({
      ...payloadFrom(draft),
      ...(logoChange !== undefined ? { logo: logoChange } : {}),
      ...(bannerChange !== undefined ? { banner: bannerChange } : {}),
    });
    if (!parsed.success) {
      setErrors(
        errorsFrom(
          parsed.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
        ),
      );
      return;
    }
    save.mutate(parsed.data);
  }

  const completeness = profileCompleteness({
    ...payloadFrom(draft),
    logo: logo?.url,
    banner: banner?.url,
    products: liveProducts,
  });

  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_18rem]">
      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
        className="flex flex-col gap-8"
      >
        <section className="flex flex-col gap-4 rounded-card bg-surface p-5 shadow-neu-raised-sm sm:p-6">
          <h2 className="text-lg font-semibold">Logo, banner and story</h2>
          <div className="grid gap-5 sm:grid-cols-[auto_1fr]">
            <SingleImageField label="Logo" value={logo} onChange={setLogo} />
            <SingleImageField label="Banner" value={banner} onChange={setBanner} aspect="banner" />
          </div>
          <AboutField draft={draft} set={set} errors={errors} />
        </section>
        <section className="flex flex-col gap-4 rounded-card bg-surface p-5 shadow-neu-raised-sm sm:p-6">
          <h2 className="text-lg font-semibold">Business details</h2>
          <BusinessFields draft={draft} set={set} errors={errors} />
        </section>
        <section className="flex flex-col gap-4 rounded-card bg-surface p-5 shadow-neu-raised-sm sm:p-6">
          <h2 className="text-lg font-semibold">Contact and address</h2>
          <ContactFields draft={draft} set={set} errors={errors} />
        </section>
        {save.isError && !(save.error instanceof ApiError && save.error.details.length) ? (
          <p role="alert" className="text-sm text-danger-strong">
            {errorMessage(save.error)}
          </p>
        ) : null}
        <div className="sticky bottom-20 z-10 flex justify-end rounded-card bg-surface p-3 shadow-neu-raised lg:bottom-4">
          <Button type="submit" variant="primary" loading={save.isPending} loadingLabel="Saving">
            Save profile
          </Button>
        </div>
      </form>
      <aside className="self-start rounded-card bg-surface p-5 shadow-neu-raised-sm xl:sticky xl:top-40">
        <CompletenessMeter completeness={completeness} />
        {company.gstNumber && !company.gstVerified ? (
          <p className="mt-4 text-xs text-muted">
            GST badge: our team verifies your GSTIN after approval. Changing it removes the badge
            until it is checked again.
          </p>
        ) : null}
      </aside>
    </div>
  );
}
