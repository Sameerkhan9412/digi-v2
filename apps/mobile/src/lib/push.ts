import { Platform } from 'react-native';
import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { api } from './api';

let registeredToken: string | null = null;

/** Show alerts while the app is open too. */
export function configureNotifications(): void {
  Notifications.setNotificationHandler({
    handleNotification: () =>
      Promise.resolve({
        shouldShowBanner: true,
        shouldShowList: true,
        shouldPlaySound: true,
        shouldSetBadge: false,
      }),
  });
}

function projectId(): string | undefined {
  const extra = Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined;
  return extra?.eas?.projectId;
}

/**
 * Asks for permission, gets this phone's Expo push token and registers it with the API for the
 * signed-in account. Returns null (quietly) on simulators, when the user says no, or while the
 * Expo project id is not configured yet.
 */
export async function registerForPush(): Promise<string | null> {
  if (!Device.isDevice) return null;
  const id = projectId();
  if (!id) return null;

  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('default', {
      name: 'Digimart 360',
      importance: Notifications.AndroidImportance.DEFAULT,
    });
  }

  let { status } = await Notifications.getPermissionsAsync();
  if (status !== Notifications.PermissionStatus.GRANTED) {
    ({ status } = await Notifications.requestPermissionsAsync());
  }
  if (status !== Notifications.PermissionStatus.GRANTED) return null;

  try {
    const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId: id });
    const result = await api.POST('/api/v1/users/me/devices', {
      body: { token, platform: Platform.OS === 'ios' ? 'IOS' : 'ANDROID' },
    });
    if (result.response.ok) registeredToken = token;
    return result.response.ok ? token : null;
  } catch {
    return null;
  }
}

/** Stops pushes to this phone; call before the session is cleared on sign-out. */
export async function unregisterPush(): Promise<void> {
  const token = registeredToken;
  registeredToken = null;
  if (!token) return;
  await api.DELETE('/api/v1/users/me/devices', { body: { token } }).catch(() => undefined);
}
