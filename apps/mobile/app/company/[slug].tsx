import { useEffect, useState } from 'react';
import { FlatList, Text, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { api, unwrap } from '@/lib/api';
import { colors } from '@/lib/config';
import { EnquiryForm } from '@/components/enquiry-form';
import {
  Badge,
  Body,
  Button,
  ErrorState,
  H1,
  H2,
  Loading,
  Photo,
  ProductCard,
  Screen,
} from '@/components/ui';

export default function CompanyScreen() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const router = useRouter();
  const [showForm, setShowForm] = useState(false);

  const company = useQuery({
    queryKey: ['company', slug],
    queryFn: async () =>
      unwrap(await api.GET('/api/v1/companies/{slug}', { params: { path: { slug: slug } } })),
  });
  const products = useQuery({
    queryKey: ['company-products', slug],
    queryFn: async () =>
      unwrap(
        await api.GET('/api/v1/companies/{slug}/products', {
          params: { path: { slug: slug }, query: { limit: 20 } },
        }),
      ),
  });
  // A flipbook only exists for exporters on a paid plan; a 404 simply hides the button.
  const flipbook = useQuery({
    queryKey: ['flipbook-exists', slug],
    queryFn: async () => {
      const result = await api.GET('/api/v1/flipbooks/{slug}', {
        params: { path: { slug: slug } },
      });
      return !!result.data;
    },
  });

  const companyId = company.data?.id;
  useEffect(() => {
    if (companyId) {
      void api.POST('/api/v1/companies/{slug}/views', { params: { path: { slug: slug } } });
    }
  }, [companyId, slug]);

  if (company.isLoading) return <Loading />;
  if (company.isError || !company.data) {
    return (
      <ErrorState message="This company is not available." onRetry={() => void company.refetch()} />
    );
  }
  const c = company.data;

  return (
    <Screen>
      <Stack.Screen options={{ title: c.name }} />
      <Photo image={c.banner} size="full" style={{ height: 120, borderRadius: 16 }} />
      <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
        <Photo
          image={c.logo}
          size="thumb"
          fallbackLetter={c.name}
          style={{ width: 64, height: 64, borderRadius: 14 }}
        />
        <View style={{ flex: 1, gap: 4 }}>
          <H1>{c.name}</H1>
          <Text style={{ color: colors.muted }}>
            {[c.city, c.state].filter(Boolean).join(', ')}
          </Text>
          <View style={{ flexDirection: 'row', gap: 6 }}>
            {c.isVerified ? <Badge label="Verified" /> : null}
            {c.gstVerified ? <Badge label="GST" /> : null}
            {c.isExporter ? <Badge label="Exporter" tone="accent" /> : null}
          </View>
        </View>
      </View>

      {flipbook.data ? (
        <Button
          label="View flipbook catalogue"
          onPress={() => router.push(`/flipbook/${c.slug}`)}
        />
      ) : null}
      <Button label="Send enquiry" variant="accent" onPress={() => setShowForm((v) => !v)} />
      {showForm ? <EnquiryForm companySlug={c.slug} /> : null}

      {c.about ? (
        <>
          <H2>About</H2>
          <Body>{c.about}</Body>
        </>
      ) : null}
      {c.exportCountries.length > 0 ? (
        <Body muted>Exports to: {c.exportCountries.join(', ')}</Body>
      ) : null}

      <H2>Products ({c.productCount})</H2>
      <FlatList
        data={products.data ?? []}
        keyExtractor={(item) => item.id}
        numColumns={2}
        scrollEnabled={false}
        columnWrapperStyle={{ gap: 12 }}
        contentContainerStyle={{ gap: 12 }}
        renderItem={({ item }) => <ProductCard product={item} />}
      />
    </Screen>
  );
}
