'use client';

import { buttonClasses, cn, useToast } from '@digimart/ui';
import { Heart } from 'lucide-react';
import Link from 'next/link';
import { errorMessage } from '@/lib/client-api';
import { type SavedKind, useSavedIds, useToggleSaved } from '@/lib/queries';

/** Heart toggle for a product or supplier. Signed-out users are sent to sign in. */
export function SaveButton({
  type,
  id,
  signedIn,
  loginHref,
  className,
}: {
  type: SavedKind;
  id: string;
  signedIn: boolean;
  loginHref: string;
  className?: string;
}) {
  const ids = useSavedIds(signedIn);
  const toggle = useToggleSaved();
  const toast = useToast();
  const noun = type === 'products' ? 'product' : 'supplier';
  const saved = Boolean(ids.data?.[type === 'products' ? 'productIds' : 'companyIds'].includes(id));
  const classes = buttonClasses({ size: 'sm', className: cn('gap-1.5', className) });
  const icon = (
    <Heart
      aria-hidden="true"
      className={cn('size-4', saved ? 'fill-danger-strong text-danger-strong' : 'text-teal')}
    />
  );

  if (!signedIn) {
    return (
      <Link href={loginHref} className={classes}>
        {icon}
        Save
      </Link>
    );
  }
  return (
    <button
      type="button"
      className={classes}
      aria-pressed={saved}
      disabled={ids.isPending}
      onClick={() =>
        toggle.mutate(
          { type, id, saved: !saved },
          {
            onSuccess: () =>
              toast.show({
                title: saved ? `Removed from saved` : `Saved ${noun}`,
                description: saved ? undefined : 'Find it under My Dashboard → Saved.',
                variant: 'success',
              }),
            onError: (error) => toast.show({ title: errorMessage(error), variant: 'error' }),
          },
        )
      }
    >
      {icon}
      {saved ? 'Saved' : 'Save'}
    </button>
  );
}
