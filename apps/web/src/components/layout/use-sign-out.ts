'use client';

import { useToast } from '@digimart/ui';
import { useRouter } from 'next/navigation';
import { useCallback } from 'react';

export function useSignOut() {
  const router = useRouter();
  const toast = useToast();
  return useCallback(
    async (allDevices = false) => {
      try {
        await fetch(`/api/auth/logout${allDevices ? '?all=true' : ''}`, { method: 'POST' });
      } finally {
        toast.show({
          title: allDevices ? 'Signed out of all devices' : 'Signed out',
          variant: 'success',
        });
        router.push('/');
        router.refresh();
      }
    },
    [router, toast],
  );
}
