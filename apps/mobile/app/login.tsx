import { useState } from 'react';
import { Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { ApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { colors } from '@/lib/config';
import { Body, Button, Field, H1, Screen } from '@/components/ui';

type Mode = 'code' | 'password';

function messageFor(error: unknown): string {
  if (error instanceof ApiError) {
    switch (error.code) {
      case 'OTP_INVALID':
        return 'That code is not correct.';
      case 'OTP_EXPIRED':
        return 'That code has expired. Ask for a new one.';
      case 'OTP_RESEND_TOO_SOON':
        return 'Please wait a minute before asking for another code.';
      case 'INVALID_CREDENTIALS':
        return 'Wrong email or password.';
      default:
        return error.message;
    }
  }
  const detail = error instanceof Error ? ` (${error.message.slice(0, 120)})` : '';
  return `Something went wrong. Check your connection and try again.${detail}`;
}

export default function LoginScreen() {
  const router = useRouter();
  const auth = useAuth();
  const [mode, setMode] = useState<Mode>('code');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run(action: () => Promise<void>, done?: () => void) {
    setBusy(true);
    setError(null);
    try {
      await action();
      done?.();
    } catch (err) {
      setError(messageFor(err));
    } finally {
      setBusy(false);
    }
  }

  const close = () => (router.canGoBack() ? router.back() : router.replace('/'));

  return (
    <Screen>
      <H1>Welcome to Digimart 360</H1>
      <Body muted>
        Sign in or create an account. New here? Enter your email and we will send a code.
      </Body>

      <Field
        label="Email"
        value={email}
        onChangeText={setEmail}
        keyboardType="email-address"
        autoCapitalize="none"
        autoComplete="email"
        placeholder="you@company.com"
      />

      {mode === 'code' ? (
        <>
          {sent ? (
            <Field
              label="6-digit code"
              value={code}
              onChangeText={setCode}
              keyboardType="number-pad"
              maxLength={6}
              placeholder="123456"
            />
          ) : null}
          <Button
            label={sent ? 'Verify and sign in' : 'Email me a code'}
            loading={busy}
            disabled={!email.includes('@') || (sent && code.length !== 6)}
            onPress={() =>
              void run(
                sent
                  ? () => auth.verifyCode(email.trim(), code)
                  : () => auth.requestCode(email.trim()),
                sent ? close : () => setSent(true),
              )
            }
          />
        </>
      ) : (
        <>
          <Field
            label="Password"
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            autoCapitalize="none"
          />
          <Button
            label="Sign in"
            loading={busy}
            disabled={!email.includes('@') || password.length < 1}
            onPress={() => void run(() => auth.signInWithPassword(email.trim(), password), close)}
          />
        </>
      )}

      {error ? <Text style={{ color: colors.danger }}>{error}</Text> : null}

      <View style={{ alignItems: 'center' }}>
        <Button
          variant="neutral"
          label={mode === 'code' ? 'Use a password instead' : 'Use an email code instead'}
          onPress={() => {
            setMode(mode === 'code' ? 'password' : 'code');
            setError(null);
          }}
        />
      </View>
    </Screen>
  );
}
