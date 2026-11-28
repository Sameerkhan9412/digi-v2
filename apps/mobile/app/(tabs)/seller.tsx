import { Pressable, Text, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { api, unwrap } from '@/lib/api';
import { colors } from '@/lib/config';
import { timeAgo } from '@/lib/format';
import { Body, Card, ErrorState, H1, H2, Loading, Screen } from '@/components/ui';

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <Card style={{ flex: 1, alignItems: 'center', padding: 10 }}>
      <Text style={{ fontSize: 22, fontWeight: '700', color: colors.brand }}>{value}</Text>
      <Text style={{ fontSize: 11, color: colors.muted, textAlign: 'center' }}>{label}</Text>
    </Card>
  );
}

export default function SellerScreen() {
  const router = useRouter();
  const overview = useQuery({
    queryKey: ['seller-overview'],
    refetchInterval: 30_000,
    queryFn: async () => unwrap(await api.GET('/api/v1/seller/overview')),
  });
  const leads = useQuery({
    queryKey: ['seller-leads'],
    queryFn: async () =>
      unwrap(await api.GET('/api/v1/seller/leads', { params: { query: { limit: 10 } } })),
  });

  if (overview.isLoading) return <Loading />;
  if (overview.isError || !overview.data) {
    return (
      <ErrorState
        message="Could not load your dashboard."
        onRetry={() => void overview.refetch()}
      />
    );
  }
  const { company, stats, latestEnquiries } = overview.data;

  return (
    <Screen>
      <H1>{company.name}</H1>
      {company.status !== 'APPROVED' ? (
        <Body muted>
          Your profile is {company.status.toLowerCase()}; it goes public once approved.
        </Body>
      ) : null}

      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Stat label="New enquiries" value={stats.unreadEnquiries} />
        <Stat label="This month" value={stats.enquiriesThisMonth} />
        <Stat label="Open leads" value={stats.openLeads} />
      </View>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Stat label="Product views" value={stats.productViews} />
        <Stat label="Active products" value={stats.products.active} />
        <Stat label="Quotes sent" value={stats.quotesSentThisMonth} />
      </View>

      <H2>Latest enquiries</H2>
      {latestEnquiries.length === 0 ? <Body muted>No enquiries yet.</Body> : null}
      {latestEnquiries.map((enquiry) => (
        <Pressable
          key={enquiry.id}
          accessibilityRole="button"
          onPress={() => router.push(`/thread/${enquiry.id}`)}
        >
          <Card style={{ gap: 2 }}>
            <Text style={{ fontWeight: '700', color: colors.navy }}>
              {enquiry.buyerName}
              {enquiry.buyerCity ? ` · ${enquiry.buyerCity}` : ''}
            </Text>
            <Text numberOfLines={1} style={{ color: colors.teal }}>
              {enquiry.subject}
            </Text>
            <Text style={{ fontSize: 12, color: colors.muted }}>
              {enquiry.status} · {timeAgo(enquiry.lastMessageAt ?? enquiry.createdAt)}
              {enquiry.unreadCount > 0 ? ` · ${enquiry.unreadCount} unread` : ''}
            </Text>
          </Card>
        </Pressable>
      ))}

      <H2>Buy leads for you</H2>
      {(leads.data ?? []).length === 0 ? <Body muted>No matching leads right now.</Body> : null}
      {(leads.data ?? []).map((lead) => (
        <Card key={lead.id} style={{ gap: 2 }}>
          <Text style={{ fontWeight: '700', color: colors.navy }}>{lead.title}</Text>
          <Text style={{ fontSize: 12, color: colors.muted }}>
            {[lead.quantity && `${lead.quantity} ${lead.unit ?? ''}`.trim(), lead.city]
              .filter(Boolean)
              .join(' · ')}
            {lead.quoted ? ' · Quoted' : lead.unlocked ? ' · Unlocked' : ''}
          </Text>
        </Card>
      ))}
    </Screen>
  );
}
