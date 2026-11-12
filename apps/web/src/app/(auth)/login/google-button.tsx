'use client';

import type { Me } from '@digimart/shared';
import Script from 'next/script';
import { useCallback, useEffect, useRef, useState } from 'react';

interface GoogleCredentialResponse {
  credential: string;
}

interface GoogleAccountsId {
  initialize: (options: {
    client_id: string;
    callback: (response: GoogleCredentialResponse) => void;
    ux_mode?: 'popup' | 'redirect';
    use_fedcm_for_prompt?: boolean;
    context?: 'signin' | 'signup' | 'use';
  }) => void;
  renderButton: (
    element: HTMLElement,
    options: {
      type?: 'standard';
      theme?: 'outline' | 'filled_blue';
      size?: 'large';
      text?: 'continue_with';
      shape?: 'pill';
      width?: number;
      logo_alignment?: 'left' | 'center';
    },
  ) => void;
}

declare global {
  interface Window {
    google?: { accounts: { id: GoogleAccountsId } };
  }
}

/**
 * Google Identity Services button. GIS returns an ID token; our BFF route sends it to the
 * API (POST /auth/google), which verifies it and sets the session cookies. The Android app
 * sends a Credential Manager ID token to the same API endpoint.
 */
export function GoogleSignInButton({
  clientId,
  onSuccess,
  onError,
}: {
  clientId: string;
  onSuccess: (user: Me, isNewUser: boolean) => void;
  onError: (message: string) => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);

  const handleCredential = useCallback(
    async ({ credential }: GoogleCredentialResponse) => {
      setBusy(true);
      try {
        const response = await fetch('/api/auth/google', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ idToken: credential }),
        });
        const json = (await response.json().catch(() => ({}))) as {
          data?: { user: Me; isNewUser: boolean };
          error?: { message?: string };
        };
        if (response.ok && json.data) onSuccess(json.data.user, json.data.isNewUser);
        else onError(json.error?.message ?? 'Please try again or use email sign-in.');
      } catch {
        onError('You appear to be offline.');
      } finally {
        setBusy(false);
      }
    },
    [onError, onSuccess],
  );

  useEffect(() => {
    if (!ready || !containerRef.current || !window.google) return;
    window.google.accounts.id.initialize({
      client_id: clientId,
      callback: (response) => void handleCredential(response),
      ux_mode: 'popup',
      use_fedcm_for_prompt: true,
      context: 'signin',
    });
    window.google.accounts.id.renderButton(containerRef.current, {
      type: 'standard',
      theme: 'outline',
      size: 'large',
      text: 'continue_with',
      shape: 'pill',
      logo_alignment: 'center',
      width: Math.min(containerRef.current.offsetWidth || 360, 400),
    });
  }, [ready, clientId, handleCredential]);

  return (
    <div aria-busy={busy || undefined}>
      <Script
        src="https://accounts.google.com/gsi/client"
        strategy="afterInteractive"
        onReady={() => setReady(true)}
      />
      <div ref={containerRef} className="flex min-h-11 w-full justify-center" />
      {busy ? (
        <p role="status" className="mt-2 text-center text-sm text-muted">
          Signing you in…
        </p>
      ) : null}
    </div>
  );
}
