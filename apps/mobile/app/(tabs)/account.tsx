import { Linking, Pressable, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { colors, SITE_URL } from '@/lib/config';
import { useAuth } from '@/lib/auth';
import { Body, Button, Card, H2, Loading, Screen } from '@/components/ui';

function LinkRow({
  icon,
  label,
  onPress,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        paddingVertical: 12,
        opacity: pressed ? 0.6 : 1,
      })}
    >
      <Ionicons name={icon} size={22} color={colors.teal} />
      <Text style={{ flex: 1, fontSize: 15, color: colors.navy }}>{label}</Text>
      <Ionicons name="open-outline" size={16} color={colors.muted} />
    </Pressable>
  );
}

function Links() {
  const open = (path: string) => () => void Linking.openURL(`${SITE_URL}${path}`);
  return (
    <Card style={{ paddingVertical: 4 }}>
      <LinkRow icon="help-circle-outline" label="Help and FAQ" onPress={open('/help')} />
      <LinkRow icon="mail-outline" label="Contact us" onPress={open('/contact')} />
      <LinkRow icon="document-text-outline" label="Terms of use" onPress={open('/terms')} />
      <LinkRow icon="shield-checkmark-outline" label="Privacy policy" onPress={open('/privacy')} />
    </Card>
  );
}

export default function AccountScreen() {
  const router = useRouter();
  const { user, ready, signOut } = useAuth();

  if (!ready) return <Loading />;

  if (!user) {
    return (
      <Screen>
        <Card style={{ gap: 10 }}>
          <H2>Sign in to Digimart 360</H2>
          <Body muted>
            See your enquiries and quotes, chat with suppliers and manage your business.
          </Body>
          <Button label="Sign in / Sign up" onPress={() => router.push('/login')} />
        </Card>
        <Button
          label="Post requirement"
          variant="accent"
          onPress={() => router.push('/post-requirement')}
        />
        <Links />
      </Screen>
    );
  }

  const initial = (user.name || user.email).trim().charAt(0).toUpperCase();
  return (
    <Screen>
      <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
        <View
          style={{
            width: 56,
            height: 56,
            borderRadius: 28,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: colors.brand,
          }}
        >
          <Text style={{ color: colors.white, fontSize: 24, fontWeight: '800' }}>{initial}</Text>
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <Text numberOfLines={1} style={{ fontSize: 18, fontWeight: '700', color: colors.navy }}>
            {user.name || 'Your account'}
          </Text>
          <Text numberOfLines={1} style={{ color: colors.muted }}>
            {user.email}
          </Text>
          <Text style={{ color: colors.teal, fontWeight: '600' }}>
            {user.role === 'SELLER' && user.company ? user.company.name : 'Buyer account'}
          </Text>
        </View>
      </Card>
      <Button
        label="Post requirement"
        variant="accent"
        onPress={() => router.push('/post-requirement')}
      />
      {user.role !== 'SELLER' ? (
        <Button
          label="Start selling (opens website)"
          variant="neutral"
          onPress={() => void Linking.openURL(`${SITE_URL}/seller/onboarding`)}
        />
      ) : null}
      <Links />
      <Button label="Sign out" variant="neutral" onPress={() => void signOut()} />
    </Screen>
  );
}
