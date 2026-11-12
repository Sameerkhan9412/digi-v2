'use client';

import { Button, DropdownMenu, Modal, useToast } from '@digimart/ui';
import { useMutation } from '@tanstack/react-query';
import { Copy, ExternalLink, MoreHorizontal, Pencil, Sparkles, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { ApiError, clientApi, errorMessage, unwrap } from '@/lib/client-api';

/** Row actions: edit, duplicate (as a draft), view live, delete (with confirmation). */
export function ProductActions({
  id,
  name,
  slug,
  live,
  featured,
}: {
  id: string;
  name: string;
  slug: string;
  live: boolean;
  /** On the homepage (uses a plan slot). */
  featured: boolean;
}) {
  const router = useRouter();
  const toast = useToast();
  const [confirming, setConfirming] = useState(false);

  const duplicate = useMutation({
    mutationFn: () =>
      unwrap(
        clientApi.POST('/api/v1/seller/products/{id}/duplicate', { params: { path: { id } } }),
      ),
    onSuccess: (copy) => {
      toast.show({ title: 'Copied as a draft', description: copy.name, variant: 'success' });
      router.push(`/seller/products/${copy.id}`);
    },
    onError: (error) => toast.show({ title: errorMessage(error), variant: 'error' }),
  });

  const feature = useMutation({
    mutationFn: () =>
      unwrap(
        clientApi.POST('/api/v1/seller/products/{id}/feature', {
          params: { path: { id } },
          body: { featured: !featured },
        }),
      ),
    onSuccess: () => {
      toast.show({
        title: featured ? 'Removed from the homepage' : 'Featured on the homepage',
        variant: 'success',
      });
      router.refresh();
    },
    onError: (error) =>
      toast.show({
        title: errorMessage(error),
        description:
          error instanceof ApiError && error.code === 'FEATURED_LIMIT_REACHED'
            ? 'See Plan & billing for your featured slots.'
            : undefined,
        variant: 'error',
      }),
  });

  const remove = useMutation({
    mutationFn: () =>
      unwrap(clientApi.DELETE('/api/v1/seller/products/{id}', { params: { path: { id } } })),
    onSuccess: () => {
      setConfirming(false);
      toast.show({ title: `Deleted ${name}`, variant: 'success' });
      router.refresh();
    },
  });

  return (
    <>
      <DropdownMenu
        trigger={<MoreHorizontal aria-hidden="true" className="size-5" />}
        triggerLabel={`Actions for ${name}`}
        linkComponent={Link}
        items={[
          { label: 'Edit', icon: <Pencil />, href: `/seller/products/${id}` },
          { label: 'Duplicate', icon: <Copy />, onSelect: () => duplicate.mutate() },
          ...(live || featured
            ? [
                {
                  label: featured ? 'Remove from homepage' : 'Feature on homepage',
                  icon: <Sparkles />,
                  onSelect: () => feature.mutate(),
                },
              ]
            : []),
          ...(live
            ? [{ label: 'View live page', icon: <ExternalLink />, href: `/product/${slug}` }]
            : []),
          'separator' as const,
          { label: 'Delete', icon: <Trash2 />, danger: true, onSelect: () => setConfirming(true) },
        ]}
      />
      <Modal
        open={confirming}
        onClose={() => setConfirming(false)}
        title="Delete this product?"
        description={`“${name}” and its images will be removed. Enquiries about it stay in your inbox.`}
        size="sm"
        footer={
          <>
            <Button onClick={() => setConfirming(false)}>Cancel</Button>
            <Button
              variant="danger"
              loading={remove.isPending}
              loadingLabel="Deleting"
              onClick={() => remove.mutate()}
            >
              Delete product
            </Button>
          </>
        }
      >
        {remove.isError ? (
          <p role="alert" className="text-sm text-danger-strong">
            {errorMessage(remove.error)}
          </p>
        ) : null}
      </Modal>
    </>
  );
}
