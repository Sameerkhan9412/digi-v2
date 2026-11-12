'use client';

import { AUTH_RULES, emailSchema, type Me } from '@digimart/shared';
import { Button, Input, OtpInput, useToast } from '@digimart/ui';
import { Mail } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { type FormEvent, useEffect, useRef, useState } from 'react';
import { GoogleSignInButton } from './google-button';

interface ApiErrorBody {
  error?: { code?: string; message?: string; details?: { retryAfterSeconds?: number }[] };
}

async function postJson<T>(
  url: string,
  body: unknown,
): Promise<{ ok: true; data: T } | { ok: false; error: ApiErrorBody['error'] }> {
  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
    const json = (await response.json().catch(() => ({}))) as { data?: T } & ApiErrorBody;
    if (response.ok && json.data !== undefined) return { ok: true, data: json.data };
    return {
      ok: false,
      error: json.error ?? { message: 'Something went wrong. Please try again.' },
    };
  } catch {
    return {
      ok: false,
      error: { message: 'You appear to be offline. Check your connection and try again.' },
    };
  }
}

export function LoginForm({
  callbackUrl,
  googleClientId,
}: {
  callbackUrl: string;
  googleClientId: string | null;
}) {
  const router = useRouter();
  const toast = useToast();
  const [step, setStep] = useState<'email' | 'code'>('email');
  const [email, setEmail] = useState('');
  const [emailError, setEmailError] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [codeError, setCodeError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [resendIn, setResendIn] = useState(0);
  const statusRef = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    if (resendIn <= 0) return;
    const timer = window.setTimeout(() => setResendIn((s) => s - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [resendIn]);

  const finish = (user: Me, isNewUser: boolean) => {
    toast.show({ title: isNewUser ? 'Welcome to Digimart 360!' : 'Signed in', variant: 'success' });
    const destination = user.profileComplete
      ? callbackUrl
      : `/account/complete-profile?callbackUrl=${encodeURIComponent(callbackUrl)}`;
    router.replace(destination);
    router.refresh();
  };

  const requestCode = async (): Promise<boolean> => {
    const parsed = emailSchema.safeParse(email);
    if (!parsed.success) {
      setEmailError(parsed.error.issues[0]?.message ?? 'Enter a valid email address');
      return false;
    }
    setPending(true);
    const result = await postJson<{ resendAfterSeconds: number }>('/api/auth/otp/request', {
      email: parsed.data,
    });
    setPending(false);
    if (!result.ok) {
      const retry = result.error?.details?.[0]?.retryAfterSeconds;
      if (result.error?.code === 'OTP_RESEND_TOO_SOON' && retry) {
        // A code is already on its way: let the user enter it.
        setStep('code');
        setResendIn(retry);
        return true;
      }
      setEmailError(result.error?.message ?? 'Could not send the code.');
      return false;
    }
    setEmail(parsed.data);
    setEmailError(null);
    setResendIn(result.data.resendAfterSeconds);
    return true;
  };

  const onEmailSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (await requestCode()) {
      setCode('');
      setCodeError(null);
      setStep('code');
    }
  };

  const verify = async (value: string) => {
    if (value.length !== AUTH_RULES.OTP_LENGTH || pending) return;
    setPending(true);
    const result = await postJson<{ user: Me; isNewUser: boolean }>('/api/auth/otp/verify', {
      email,
      code: value,
    });
    setPending(false);
    if (result.ok) {
      finish(result.data.user, result.data.isNewUser);
      return;
    }
    setCode('');
    setCodeError(result.error?.message ?? 'That code did not work.');
  };

  const onResend = async () => {
    if (await requestCode()) {
      setCode('');
      setCodeError(null);
      toast.show({ title: 'New code sent', description: `Check ${email}`, variant: 'success' });
    }
  };

  return (
    <div className="mt-6 flex flex-col gap-6">
      {step === 'email' ? (
        <>
          {googleClientId ? (
            <>
              <GoogleSignInButton
                clientId={googleClientId}
                onSuccess={finish}
                onError={(message) =>
                  toast.show({
                    title: 'Google sign-in failed',
                    description: message,
                    variant: 'error',
                  })
                }
              />
              <div className="flex items-center gap-3 text-xs uppercase tracking-wide text-muted">
                <span className="h-px flex-1 bg-shadow-dark" />
                or continue with email
                <span className="h-px flex-1 bg-shadow-dark" />
              </div>
            </>
          ) : null}

          <form
            onSubmit={(event) => void onEmailSubmit(event)}
            noValidate
            className="flex flex-col gap-4"
          >
            <Input
              label="Email address"
              name="email"
              type="email"
              autoComplete="email"
              inputMode="email"
              required
              autoFocus={!googleClientId}
              leftIcon={<Mail />}
              placeholder="you@company.com"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              error={emailError}
              hint="We'll email you a 6-digit code. No password needed."
            />
            <Button
              type="submit"
              variant="primary"
              size="lg"
              fullWidth
              loading={pending}
              loadingLabel="Sending code"
            >
              Continue
            </Button>
          </form>
        </>
      ) : (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void verify(code);
          }}
          className="flex flex-col gap-5"
        >
          <p ref={statusRef} role="status" className="text-[15px]">
            We sent a code to <strong className="font-semibold">{email}</strong>. It expires in{' '}
            {AUTH_RULES.OTP_TTL_MINUTES} minutes.
          </p>
          <OtpInput
            label="Enter the 6-digit code"
            value={code}
            onChange={setCode}
            onComplete={(value) => void verify(value)}
            error={codeError}
            disabled={pending}
            autoFocus
          />
          <Button
            type="submit"
            variant="primary"
            size="lg"
            fullWidth
            loading={pending}
            loadingLabel="Verifying"
            disabled={code.length !== AUTH_RULES.OTP_LENGTH}
          >
            Verify and sign in
          </Button>
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <button
              type="button"
              onClick={() => {
                setStep('email');
                setCodeError(null);
              }}
              className="font-medium text-teal underline-offset-4 hover:underline"
            >
              Use a different email
            </button>
            <button
              type="button"
              onClick={() => void onResend()}
              disabled={resendIn > 0 || pending}
              className="font-medium text-brand-strong underline-offset-4 hover:underline disabled:text-muted disabled:no-underline"
            >
              {resendIn > 0 ? `Resend code in ${resendIn}s` : 'Resend code'}
            </button>
          </div>
          <p className="text-xs text-muted">
            Can&apos;t find it? Check your spam folder. Codes come from no-reply@digimart360.com.
          </p>
        </form>
      )}
    </div>
  );
}
