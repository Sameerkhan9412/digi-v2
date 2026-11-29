import { useEffect, useState } from 'react';
import { FlatList, Pressable, Text, TextInput, View } from 'react-native';
import { useInfiniteQuery } from '@tanstack/react-query';
import { useLocalSearchParams } from 'expo-router';
import type { Schemas } from '@digimart/api-client';
import { api, unwrapPage } from '@/lib/api';
import { colors } from '@/lib/config';
import { formatPrice, timeAgo } from '@/lib/format';
import { Card, CompanyCard, Empty, ErrorState, Loading, ProductCard } from '@/components/ui';

type Kind = 'products' | 'companies' | 'buy-leads';
const KINDS: { key: Kind; label: string }[] = [
  { key: 'products', label: 'Products' },
  { key: 'companies', label: 'Companies' },
  { key: 'buy-leads', label: 'Buy leads' },
];

function toKind(value: string | undefined): Kind {
  return KINDS.some((k) => k.key === value) ? (value as Kind) : 'products';
}

export default function SearchScreen() {
  const params = useLocalSearchParams<{ category?: string; q?: string; kind?: string }>();
  const [kind, setKind] = useState<Kind>(toKind(params.kind));
  const [text, setText] = useState(params.q ?? '');
  const [submitted, setSubmitted] = useState(params.q ?? '');
  const category = params.category;
  // The Search tab stays mounted, so a shortcut from the home screen arrives as a new parameter.
  useEffect(() => {
    setKind(toKind(params.kind));
  }, [params.kind]);
  useEffect(() => {
    setText(params.q ?? '');
    setSubmitted(params.q ?? '');
  }, [params.q]);

  const query = useInfiniteQuery({
    queryKey: ['search', kind, submitted, category],
    initialPageParam: undefined as string | undefined,
    queryFn: async ({ pageParam }) =>
      unwrapPage(
        await api.GET('/api/v1/search', {
          params: {
            query: {
              type: kind,
              q: submitted || undefined,
              category,
              cursor: pageParam,
              limit: 20,
            },
          },
        }),
      ),
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });

  const items = (query.data?.pages ?? []).flatMap((page) => page.items.items as unknown[]);

  return (
    <View style={{ flex: 1, backgroundColor: colors.surface }}>
      <View style={{ padding: 12, gap: 10 }}>
        <TextInput
          value={text}
          onChangeText={setText}
          onSubmitEditing={() => setSubmitted(text.trim())}
          returnKeyType="search"
          placeholder="Search products, companies, buy leads"
          placeholderTextColor={colors.muted}
          accessibilityLabel="Search"
          style={{
            minHeight: 46,
            borderRadius: 999,
            paddingHorizontal: 16,
            backgroundColor: '#dfe7eb',
            borderWidth: 1,
            borderColor: colors.shadowDark,
            color: colors.navy,
          }}
        />
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {KINDS.map((k) => (
            <Pressable
              key={k.key}
              accessibilityRole="tab"
              accessibilityState={{ selected: kind === k.key }}
              onPress={() => setKind(k.key)}
              style={{
                paddingHorizontal: 14,
                paddingVertical: 8,
                borderRadius: 999,
                backgroundColor: kind === k.key ? colors.brand : '#dfe7eb',
              }}
            >
              <Text
                style={{ color: kind === k.key ? colors.white : colors.navy, fontWeight: '600' }}
              >
                {k.label}
              </Text>
            </Pressable>
          ))}
        </View>
      </View>

      {query.isLoading ? (
        <Loading />
      ) : query.isError ? (
        <ErrorState message="Search failed." onRetry={() => void query.refetch()} />
      ) : items.length === 0 ? (
        <Empty title="No results" hint="Try another word, or post your requirement." />
      ) : (
        <FlatList
          key={kind}
          data={items as { id: string }[]}
          keyExtractor={(item) => item.id}
          numColumns={kind === 'products' ? 2 : 1}
          columnWrapperStyle={kind === 'products' ? { gap: 12 } : undefined}
          contentContainerStyle={{ padding: 12, gap: 12 }}
          onEndReached={() => {
            if (query.hasNextPage && !query.isFetchingNextPage) void query.fetchNextPage();
          }}
          refreshing={query.isRefetching}
          onRefresh={() => void query.refetch()}
          renderItem={({ item }) => {
            if (kind === 'products') {
              return <ProductCard product={item as never} />;
            }
            if (kind === 'companies') {
              return <CompanyCard company={item as never} />;
            }
            const lead = item as Schemas['BuyLeadList'][number];
            return (
              <Card style={{ gap: 2 }}>
                <Text style={{ fontWeight: '600', color: colors.navy }}>{lead.title}</Text>
                <Text style={{ fontSize: 12, color: colors.muted }}>
                  {[lead.quantity && `${lead.quantity} ${lead.unit ?? ''}`.trim(), lead.city]
                    .filter(Boolean)
                    .join(' · ')}
                  {' · '}
                  {timeAgo(lead.createdAt)}
                  {lead.budget ? ` · ${formatPrice({ priceMin: lead.budget })}` : ''}
                </Text>
              </Card>
            );
          }}
        />
      )}
    </View>
  );
}
