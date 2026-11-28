import { useState } from 'react';
import { FlatList, KeyboardAvoidingView, Platform, Text, TextInput, View } from 'react-native';
import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useLocalSearchParams } from 'expo-router';
import { api, unwrap } from '@/lib/api';
import { colors } from '@/lib/config';
import { timeAgo } from '@/lib/format';
import { Button, ErrorState, Loading } from '@/components/ui';

export default function ThreadScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState('');

  const messages = useInfiniteQuery({
    queryKey: ['thread', id],
    initialPageParam: undefined as string | undefined,
    refetchInterval: 5_000,
    queryFn: async ({ pageParam }) => {
      const result = await api.GET('/api/v1/threads/{id}/messages', {
        params: { path: { id: id }, query: { cursor: pageParam, limit: 50 } },
      });
      const meta = (result.data?.meta ?? {}) as { nextCursor?: string | null };
      return { items: unwrap(result), nextCursor: meta.nextCursor ?? null };
    },
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });

  const send = useMutation({
    mutationFn: async (body: string) =>
      unwrap(
        await api.POST('/api/v1/threads/{id}/messages', {
          params: { path: { id: id } },
          body: { body, attachments: [] },
        }),
      ),
    onSuccess: async () => {
      setDraft('');
      await queryClient.invalidateQueries({ queryKey: ['thread', id] });
      await queryClient.invalidateQueries({ queryKey: ['threads'] });
    },
  });

  if (messages.isLoading) return <Loading />;
  if (messages.isError) {
    return (
      <ErrorState
        message="Could not load this conversation."
        onRetry={() => void messages.refetch()}
      />
    );
  }

  // The API returns newest first; an inverted list shows them oldest at the top.
  const items = (messages.data?.pages ?? []).flatMap((page) => page.items);

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: colors.surface }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={90}
    >
      <FlatList
        inverted
        data={items}
        keyExtractor={(message) => message.id}
        contentContainerStyle={{ padding: 12, gap: 8 }}
        onEndReached={() => {
          if (messages.hasNextPage) void messages.fetchNextPage();
        }}
        renderItem={({ item }) => (
          <View
            style={{
              alignSelf: item.mine ? 'flex-end' : 'flex-start',
              maxWidth: '82%',
              padding: 10,
              borderRadius: 14,
              backgroundColor:
                item.kind === 'SYSTEM' ? '#dbe4e8' : item.mine ? colors.brand : colors.white,
            }}
          >
            {!item.mine && item.senderName ? (
              <Text style={{ fontSize: 11, color: colors.teal, fontWeight: '700' }}>
                {item.senderName}
              </Text>
            ) : null}
            <Text style={{ color: item.mine ? colors.white : colors.navy }}>
              {item.kind === 'QUOTATION' ? `Quotation: ${item.body}` : item.body}
            </Text>
            <Text
              style={{ fontSize: 10, color: item.mine ? '#d4f1e4' : colors.muted, marginTop: 2 }}
            >
              {timeAgo(item.createdAt)}
            </Text>
          </View>
        )}
      />
      <View style={{ flexDirection: 'row', gap: 8, padding: 10, alignItems: 'flex-end' }}>
        <TextInput
          value={draft}
          onChangeText={setDraft}
          placeholder="Write a message"
          placeholderTextColor={colors.muted}
          multiline
          accessibilityLabel="Message"
          style={{
            flex: 1,
            maxHeight: 110,
            minHeight: 44,
            borderRadius: 14,
            paddingHorizontal: 12,
            paddingVertical: 8,
            backgroundColor: '#dfe7eb',
            color: colors.navy,
          }}
        />
        <View style={{ width: 90 }}>
          <Button
            label="Send"
            loading={send.isPending}
            disabled={draft.trim().length === 0}
            onPress={() => send.mutate(draft.trim())}
          />
        </View>
      </View>
      {send.isError ? (
        <Text style={{ color: colors.danger, paddingHorizontal: 12, paddingBottom: 8 }}>
          Message not sent. Try again.
        </Text>
      ) : null}
    </KeyboardAvoidingView>
  );
}
