import { useEffect, useState } from 'react';
import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import { Stack, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider } from '@/lib/auth';
import { colors } from '@/lib/config';
import { configureNotifications } from '@/lib/push';
import { linkToRoute } from '@/lib/push-links';

configureNotifications();

/** Opens the right screen when a notification is tapped, also when it launched the app. */
function PushNavigation() {
  const router = useRouter();
  useEffect(() => {
    // Push notifications only exist in the native app, not in the browser preview.
    if (Platform.OS === 'web') return;
    const open = (response: Notifications.NotificationResponse | null) => {
      const link = response?.notification.request.content.data?.link;
      if (response) router.push(linkToRoute(typeof link === 'string' ? link : null));
    };
    void Notifications.getLastNotificationResponseAsync().then(open);
    const subscription = Notifications.addNotificationResponseReceivedListener(open);
    return () => subscription.remove();
  }, [router]);
  return null;
}

export default function RootLayout() {
  const [client] = useState(
    () => new QueryClient({ defaultOptions: { queries: { staleTime: 60_000, retry: 1 } } }),
  );
  return (
    <QueryClientProvider client={client}>
      <AuthProvider>
        <StatusBar style="dark" />
        <PushNavigation />
        <Stack
          screenOptions={{
            headerStyle: { backgroundColor: colors.surface },
            headerTintColor: colors.navy,
            contentStyle: { backgroundColor: colors.surface },
          }}
        >
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen name="login" options={{ title: 'Sign in', presentation: 'modal' }} />
          <Stack.Screen name="product/[slug]" options={{ title: 'Product' }} />
          <Stack.Screen name="company/[slug]" options={{ title: 'Company' }} />
          <Stack.Screen name="flipbook/[slug]" options={{ title: 'Catalogue' }} />
          <Stack.Screen name="thread/[id]" options={{ title: 'Conversation' }} />
          <Stack.Screen name="post-requirement" options={{ title: 'Post requirement' }} />
        </Stack>
      </AuthProvider>
    </QueryClientProvider>
  );
}
