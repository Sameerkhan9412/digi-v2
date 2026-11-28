import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { Platform } from 'react-native';
import type { Schemas } from '@digimart/api-client';
import { useQueryClient } from '@tanstack/react-query';
import { api, setSignedOutHandler, unwrap } from './api';
import { registerForPush, unregisterPush } from './push';
import { currentSession, loadSession, saveSession } from './session';

type Me = Schemas['Me'];

interface AuthState {
  user: Me | null;
  ready: boolean;
  requestCode: (email: string) => Promise<void>;
  verifyCode: (email: string, code: string) => Promise<void>;
  signInWithPassword: (email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthState | null>(null);

const platform = Platform.OS === 'ios' ? 'IOS' : 'ANDROID';
const deviceName = `${Platform.OS} app`;

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<Me | null>(null);
  const [ready, setReady] = useState(false);
  const queryClient = useQueryClient();

  const clear = useCallback(() => {
    setUser(null);
    queryClient.clear();
  }, [queryClient]);

  useEffect(() => {
    setSignedOutHandler(clear);
    void (async () => {
      const session = await loadSession();
      if (session) {
        try {
          setUser(unwrap(await api.GET('/api/v1/auth/me')));
        } catch {
          /* a failed refresh already signed the user out */
        }
      }
      setReady(true);
    })();
  }, [clear]);

  // Register this phone for push once someone is signed in (and again after account switches).
  const userId = user?.id;
  useEffect(() => {
    if (userId) void registerForPush();
  }, [userId]);

  const adopt = useCallback(
    async (session: Schemas['AuthSession']) => {
      await saveSession({ accessToken: session.accessToken, refreshToken: session.refreshToken });
      queryClient.clear();
      setUser(unwrap(await api.GET('/api/v1/auth/me')));
    },
    [queryClient],
  );

  const value = useMemo<AuthState>(
    () => ({
      user,
      ready,
      requestCode: async (email) => {
        unwrap(await api.POST('/api/v1/auth/otp/request', { body: { email } }));
      },
      verifyCode: async (email, code) => {
        await adopt(
          unwrap(
            await api.POST('/api/v1/auth/otp/verify', {
              body: { email, code, deviceName, platform },
            }),
          ),
        );
      },
      signInWithPassword: async (email, password) => {
        await adopt(
          unwrap(
            await api.POST('/api/v1/auth/password/login', {
              body: { email, password, deviceName, platform },
            }),
          ),
        );
      },
      signOut: async () => {
        await unregisterPush();
        const session = currentSession();
        if (session) {
          await api
            .POST('/api/v1/auth/logout', { body: { refreshToken: session.refreshToken } })
            .catch(() => undefined);
        }
        await saveSession(null);
        clear();
      },
    }),
    [user, ready, adopt, clear],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
