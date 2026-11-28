import { useState } from 'react';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider } from '@/lib/auth';
import { colors } from '@/lib/config';

export default function RootLayout() {
  const [client] = useState(
    () => new QueryClient({ defaultOptions: { queries: { staleTime: 60_000, retry: 1 } } }),
  );
  return (
    <QueryClientProvider client={client}>
      <AuthProvider>
        <StatusBar style="dark" />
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
