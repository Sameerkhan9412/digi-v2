import { useEffect, useState } from 'react';
import { FlatList, Pressable, Share, Text, useWindowDimensions, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useQuery } from '@tanstack/react-query';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { api, unwrap } from '@/lib/api';
import { colors, SITE_URL } from '@/lib/config';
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

export default function ProductScreen() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const router = useRouter();
  const [showForm, setShowForm] = useState(false);
  const [shot, setShot] = useState(0);
  const { width } = useWindowDimensions();

  const product = useQuery({
    queryKey: ['product', slug],
    queryFn: async () =>
      unwrap(await api.GET('/api/v1/products/{slug}', { params: { path: { slug: slug } } })),
  });

  // The seller's catalogue (flipbook) exists only on a paid exporter plan; a 404 hides the button.
  const companySlug = product.data?.company.slug;
  const flipbook = useQuery({
    queryKey: ['flipbook-exists', companySlug],
    enabled: !!companySlug,
    retry: false,
    queryFn: async () => {
      const result = await api.GET('/api/v1/flipbooks/{slug}', {
        params: { path: { slug: companySlug ?? '' } },
      });
      return !!result.data;
    },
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
      <Stack.Screen
        options={{
          title: p.name,
          headerRight: () => (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Share this product"
              hitSlop={10}
              onPress={() => {
                const link = `${SITE_URL}/product/${p.slug}`;
                void Share.share({ message: `${p.name} ${link}`, url: link });
              }}
              style={{ padding: 6 }}
            >
              <Ionicons name="share-outline" size={22} color={colors.navy} />
            </Pressable>
          ),
        }}
      />
      <View>
        <FlatList
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          data={gallery}
          keyExtractor={(image, index) => `${image.url}-${index}`}
          onMomentumScrollEnd={(event) =>
            setShot(Math.round(event.nativeEvent.contentOffset.x / width))
          }
          renderItem={({ item }) => (
            <Photo image={item} size="full" style={{ width, height: width * 0.8 }} />
          )}
          ListEmptyComponent={
            <Photo image={null} size="full" style={{ width, height: width * 0.6 }} />
          }
        />
        {gallery.length > 1 ? (
          <View
            pointerEvents="none"
            style={{
              position: 'absolute',
              bottom: 10,
              alignSelf: 'center',
              flexDirection: 'row',
              gap: 6,
              backgroundColor: 'rgba(0,0,0,0.35)',
              paddingHorizontal: 10,
              paddingVertical: 6,
              borderRadius: 999,
            }}
          >
            {gallery.map((image, index) => (
              <View
                key={`${image.url}-${index}`}
                style={{
                  width: 7,
                  height: 7,
                  borderRadius: 4,
                  backgroundColor: index === shot ? colors.white : 'rgba(255,255,255,0.5)',
                }}
              />
            ))}
          </View>
        ) : null}
      </View>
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

        {flipbook.data ? (
          <Button
            label="View the seller's catalogue"
            variant="neutral"
            onPress={() => router.push(`/flipbook/${p.company.slug}`)}
          />
        ) : null}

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
