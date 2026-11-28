import { useEffect, useState } from 'react';
import { Dimensions, FlatList, Pressable, Text, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { api, unwrap } from '@/lib/api';
import { colors } from '@/lib/config';
import { formatPrice } from '@/lib/format';
import { EnquiryForm } from '@/components/enquiry-form';
import {
  Badge,
  Body,
  Button,
  Card,
  ErrorState,
  H1,
  H2,
  Loading,
  Photo,
  Screen,
} from '@/components/ui';

const WIDTH = Dimensions.get('window').width;

export default function ProductScreen() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const router = useRouter();
  const [showForm, setShowForm] = useState(false);

  const product = useQuery({
    queryKey: ['product', slug],
    queryFn: async () =>
      unwrap(await api.GET('/api/v1/products/{slug}', { params: { path: { slug: slug } } })),
  });

  const productId = product.data?.id;
  useEffect(() => {
    if (productId) {
      void api.POST('/api/v1/products/{id}/views', { params: { path: { id: productId } } });
    }
  }, [productId]);

  if (product.isLoading) return <Loading />;
  if (product.isError || !product.data) {
    return (
      <ErrorState message="This product is not available." onRetry={() => void product.refetch()} />
    );
  }
  const p = product.data;
  const gallery = p.images.length > 0 ? p.images : p.image ? [p.image] : [];

  return (
    <Screen style={{ padding: 0 }}>
      <Stack.Screen options={{ title: p.name }} />
      <FlatList
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        data={gallery}
        keyExtractor={(image, index) => `${image.url}-${index}`}
        renderItem={({ item }) => (
          <Photo image={item} size="full" style={{ width: WIDTH, height: WIDTH * 0.8 }} />
        )}
        ListEmptyComponent={
          <Photo image={null} size="full" style={{ width: WIDTH, height: WIDTH * 0.6 }} />
        }
      />
      <View style={{ padding: 16, gap: 14 }}>
        <H1>{p.name}</H1>
        <Text style={{ fontSize: 22, fontWeight: '700', color: colors.accent }}>
          {formatPrice(p)}
        </Text>
        {p.moq ? <Body muted>Minimum order: {`${p.moq} ${p.moqUnit ?? ''}`.trim()}</Body> : null}
        {p.brand ? <Body muted>Brand: {p.brand}</Body> : null}

        <Button label="Get best price" variant="accent" onPress={() => setShowForm((v) => !v)} />
        {showForm ? <EnquiryForm productId={p.id} /> : null}

        <Pressable
          accessibilityRole="button"
          onPress={() => router.push(`/company/${p.company.slug}`)}
        >
          <Card style={{ gap: 4 }}>
            <Text style={{ fontWeight: '700', color: colors.navy }}>{p.company.name}</Text>
            <Text style={{ color: colors.muted }}>
              {[p.company.city, p.company.state].filter(Boolean).join(', ')}
            </Text>
            <View style={{ flexDirection: 'row', gap: 6 }}>
              {p.company.isVerified ? <Badge label="Verified" /> : null}
              {p.company.isExporter ? <Badge label="Exporter" tone="accent" /> : null}
            </View>
            <Text style={{ color: colors.brand, fontWeight: '600' }}>View company profile</Text>
          </Card>
        </Pressable>

        {p.specs.length > 0 ? (
          <>
            <H2>Specifications</H2>
            {p.specs.map((spec) => (
              <View
                key={spec.label}
                style={{
                  flexDirection: 'row',
                  gap: 10,
                  paddingVertical: 6,
                  borderBottomWidth: 1,
                  borderColor: '#d5dfe4',
                }}
              >
                <Text style={{ flex: 1, color: colors.muted }}>{spec.label}</Text>
                <Text style={{ flex: 1.3, color: colors.navy }}>{spec.value}</Text>
              </View>
            ))}
          </>
        ) : null}

        {p.description ? (
          <>
            <H2>Description</H2>
            <Body>{p.description}</Body>
          </>
        ) : null}
      </View>
    </Screen>
  );
}
