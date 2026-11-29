import { FlatList, Linking, Pressable, ScrollView, Text, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { api, unwrap } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { colors, SITE_URL } from '@/lib/config';
import { timeAgo } from '@/lib/format';
import {
  Button,
  Card,
  CompanyCard,
  ErrorState,
  Loading,
  Photo,
  ProductCard,
  QuickAction,
  Screen,
  SearchBar,
  SectionHeader,
} from '@/components/ui';

export default function HomeScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const home = useQuery({
    queryKey: ['home'],
    queryFn: async () => unwrap(await api.GET('/api/v1/home')),
  });

  if (home.isLoading) return <Loading />;
  if (home.isError || !home.data) {
    return (
      <ErrorState message="Could not load the home page." onRetry={() => void home.refetch()} />
    );
  }
  const data = home.data;
  const isSeller = user?.role === 'SELLER';
  const openSearch = (params?: Record<string, string>) =>
    router.push({ pathname: '/search', params });

  return (
    <Screen onRefresh={() => void home.refetch()} refreshing={home.isRefetching}>
      <SearchBar onPress={() => openSearch()} />

      <View
        style={{
          backgroundColor: colors.navy,
          borderRadius: 20,
          padding: 18,
          gap: 12,
        }}
      >
        <Text style={{ color: colors.white, fontSize: 20, fontWeight: '800', lineHeight: 26 }}>
          Get quotes from verified suppliers
        </Text>
        <Text style={{ color: '#cfe6ec', fontSize: 14, lineHeight: 20 }}>
          Tell us what you need, or list your products free and receive buyer enquiries.
        </Text>
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <View style={{ flex: 1 }}>
            <Button
              label="Get quotes"
              variant="accent"
              onPress={() => router.push('/post-requirement')}
            />
          </View>
          {!isSeller ? (
            <View style={{ flex: 1 }}>
              <Button
                label="Start selling"
                variant="neutral"
                onPress={() => void Linking.openURL(`${SITE_URL}/sell`)}
              />
            </View>
          ) : null}
        </View>
      </View>

      <View style={{ flexDirection: 'row', gap: 8 }}>
        <QuickAction icon="cube-outline" label="Products" onPress={() => openSearch()} />
        <QuickAction
          icon="business-outline"
          label="Companies"
          onPress={() => openSearch({ kind: 'companies' })}
        />
        <QuickAction
          icon="megaphone-outline"
          label="Buy leads"
          onPress={() => openSearch({ kind: 'buy-leads' })}
        />
        <QuickAction
          icon="chatbubbles-outline"
          label="Messages"
          onPress={() => router.push('/messages')}
        />
      </View>

      {data.stats.length > 0 ? (
        <View
          style={{
            flexDirection: 'row',
            justifyContent: 'space-between',
            paddingVertical: 4,
          }}
        >
          {data.stats.slice(0, 3).map((stat) => (
            <View key={stat.key} style={{ alignItems: 'center', flex: 1 }}>
              <Text style={{ fontSize: 20, fontWeight: '700', color: colors.brand }}>
                {stat.value}
              </Text>
              <Text style={{ fontSize: 11, color: colors.muted, textAlign: 'center' }}>
                {stat.label}
              </Text>
            </View>
          ))}
        </View>
      ) : null}

      <SectionHeader title="Trending categories" onSeeAll={() => openSearch()} />
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: 12 }}
      >
        {data.trendingCategories.map((category) => (
          <Pressable
            key={category.id}
            accessibilityRole="button"
            accessibilityLabel={category.name}
            onPress={() => openSearch({ category: category.slug })}
            style={{ width: 96, gap: 6 }}
          >
            <Photo
              image={category.image}
              size="card"
              style={{ width: 96, height: 96, borderRadius: 16 }}
            />
            <Text
              numberOfLines={2}
              style={{ fontSize: 12, textAlign: 'center', color: colors.navy }}
            >
              {category.name}
            </Text>
          </Pressable>
        ))}
      </ScrollView>

      <SectionHeader title="Featured products" onSeeAll={() => openSearch()} />
      <FlatList
        data={data.featuredProducts}
        keyExtractor={(item) => item.id}
        numColumns={2}
        scrollEnabled={false}
        columnWrapperStyle={{ gap: 12 }}
        contentContainerStyle={{ gap: 12 }}
        renderItem={({ item }) => <ProductCard product={item} />}
      />

      <SectionHeader title="Top exporters" onSeeAll={() => openSearch({ kind: 'companies' })} />
      <View style={{ gap: 12 }}>
        {data.topExporters.slice(0, 6).map((company) => (
          <CompanyCard key={company.id} company={company} />
        ))}
      </View>

      <SectionHeader title="Latest buy leads" onSeeAll={() => openSearch({ kind: 'buy-leads' })} />
      <View style={{ gap: 12 }}>
        {data.latestBuyLeads.slice(0, 5).map((lead) => (
          <Card key={lead.id} style={{ gap: 2 }}>
            <Text style={{ fontWeight: '600', color: colors.navy }}>{lead.title}</Text>
            <Text style={{ fontSize: 12, color: colors.muted }}>
              {[lead.quantity && `${lead.quantity} ${lead.unit ?? ''}`.trim(), lead.city]
                .filter(Boolean)
                .join(' · ')}
              {' · '}
              {timeAgo(lead.createdAt)}
            </Text>
          </Card>
        ))}
      </View>
    </Screen>
  );
}
