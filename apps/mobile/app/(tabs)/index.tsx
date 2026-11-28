import { FlatList, Pressable, ScrollView, Text, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { api, unwrap } from '@/lib/api';
import { colors } from '@/lib/config';
import { timeAgo } from '@/lib/format';
import {
  Body,
  Button,
  Card,
  CompanyCard,
  ErrorState,
  H1,
  H2,
  Loading,
  Photo,
  ProductCard,
  Screen,
} from '@/components/ui';

export default function HomeScreen() {
  const router = useRouter();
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

  return (
    <Screen>
      <View style={{ gap: 4 }}>
        <H1>Digimart 360</H1>
        <Body muted>Your Gateway to Global Trade</Body>
      </View>

      <Card style={{ gap: 10 }}>
        <H2>Tell us what you need</H2>
        <Body muted>Post a requirement and get quotes from verified suppliers.</Body>
        <Button
          label="Post requirement"
          variant="accent"
          onPress={() => router.push('/post-requirement')}
        />
      </Card>

      {data.stats.length > 0 ? (
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          {data.stats.slice(0, 3).map((stat) => (
            <View key={stat.key} style={{ alignItems: 'center', flex: 1 }}>
              <Text style={{ fontSize: 20, fontWeight: '700', color: colors.brand }}>
                {stat.value}
              </Text>
              <Text style={{ fontSize: 11, color: colors.muted }}>{stat.label}</Text>
            </View>
          ))}
        </View>
      ) : null}

      <H2>Trending categories</H2>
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
            onPress={() =>
              router.push({ pathname: '/search', params: { category: category.slug } })
            }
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

      <H2>Featured products</H2>
      <FlatList
        data={data.featuredProducts}
        keyExtractor={(item) => item.id}
        numColumns={2}
        scrollEnabled={false}
        columnWrapperStyle={{ gap: 12 }}
        contentContainerStyle={{ gap: 12 }}
        renderItem={({ item }) => <ProductCard product={item} />}
      />

      <H2>Top exporters</H2>
      <View style={{ gap: 12 }}>
        {data.topExporters.slice(0, 6).map((company) => (
          <CompanyCard key={company.id} company={company} />
        ))}
      </View>

      <H2>Latest buy leads</H2>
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
