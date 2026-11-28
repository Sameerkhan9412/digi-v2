import * as SecureStore from 'expo-secure-store';

const KEY = 'digimart.session';

export interface StoredSession {
  accessToken: string;
  refreshToken: string;
}

let cache: StoredSession | null = null;
let loaded = false;

/** Tokens live in the OS keychain / keystore, never in plain storage. */
export async function loadSession(): Promise<StoredSession | null> {
  if (loaded) return cache;
  try {
    const raw = await SecureStore.getItemAsync(KEY);
    cache = raw ? (JSON.parse(raw) as StoredSession) : null;
  } catch {
    cache = null;
  }
  loaded = true;
  return cache;
}

export function currentSession(): StoredSession | null {
  return cache;
}

export async function saveSession(session: StoredSession | null): Promise<void> {
  cache = session;
  loaded = true;
  try {
    if (session) await SecureStore.setItemAsync(KEY, JSON.stringify(session));
    else await SecureStore.deleteItemAsync(KEY);
  } catch {
    /* keychain unavailable: the session then lasts until the app closes */
  }
}
