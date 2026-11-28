import { FlatList, Pressable, Text, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { api, unwrap } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { colors } from '@/lib/config';
import { timeAgo } from '@/lib/format';
import { Button, Empty, ErrorState, Loading, Photo } from '@/components/ui';

export default function MessagesScreen() {
  const router = useRouter();
  const { user, ready } = useAuth();
  const threads = useQuery({
    queryKey: ['threads'],
    enabled: !!user,
    refetchInterval: 15_000,
    queryFn: async () => unwrap(await api.GET('/api/v1/threads')),
  });

  if (!ready) return <Loading />;
  if (!user) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', padding: 24, gap: 12 }}>
        <Empty title="Sign in to see messages" hint="Enquiries and quotations appear here." />
        <Button label="Sign in" onPress={() => router.push('/login')} />
      </View>
    );
  }
  if (threads.isLoading) return <Loading />;
  if (threads.isError) {
    return <ErrorState message="Could not load messages." onRetry={() => void threads.refetch()} />;
  }
  if (!threads.data || threads.data.length === 0) {
    return (
      <Empty title="No conversations yet" hint="Send an enquiry to a supplier to start one." />
    );
  }

  return (
    <FlatList
      data={threads.data}
      keyExtractor={(thread) => thread.id}
      refreshing={threads.isRefetching}
      onRefresh={() => void threads.refetch()}
      contentContainerStyle={{ padding: 12, gap: 10 }}
      renderItem={({ item }) => (
        <Pressable
          accessibilityRole="button"
          onPress={() => router.push(`/thread/${item.id}`)}
          style={{
            flexDirection: 'row',
            gap: 12,
            padding: 12,
            borderRadius: 16,
            borderWidth: 1,
            borderColor: '#d5dfe4',
            alignItems: 'center',
          }}
        >
          <Photo
            image={item.counterpart.image}
            size="thumb"
            style={{ width: 48, height: 48, borderRadius: 24 }}
          />
          <View style={{ flex: 1, gap: 2 }}>
            <Text numberOfLines={1} style={{ fontWeight: '700', color: colors.navy }}>
              {item.counterpart.name}
            </Text>
            <Text numberOfLines={1} style={{ fontSize: 12, color: colors.teal }}>
              {item.subject}
            </Text>
            <Text numberOfLines={1} style={{ fontSize: 13, color: colors.muted }}>
              {item.lastMessage}
            </Text>
          </View>
          <View style={{ alignItems: 'flex-end', gap: 4 }}>
            <Text style={{ fontSize: 11, color: colors.muted }}>{timeAgo(item.lastMessageAt)}</Text>
            {item.unreadCount > 0 ? (
              <View
                style={{
                  minWidth: 20,
                  paddingHorizontal: 6,
                  borderRadius: 10,
                  backgroundColor: colors.accent,
                  alignItems: 'center',
                }}
              >
                <Text style={{ color: colors.white, fontSize: 11, fontWeight: '700' }}>
                  {item.unreadCount}
                </Text>
              </View>
            ) : null}
          </View>
        </Pressable>
      )}
    />
  );
}
