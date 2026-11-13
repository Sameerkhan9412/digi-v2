'use client';

import { Button } from '@digimart/ui';

export function RetryButton({ label }: { label: string }) {
  return (
    <Button variant="primary" onClick={() => window.location.assign('/')}>
      {label}
    </Button>
  );
}
