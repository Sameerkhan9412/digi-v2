import { Linking } from 'react-native';
import { useRouter } from 'expo-router';
import { SITE_URL } from '@/lib/config';
import { useAuth } from '@/lib/auth';
import { Body, Button, Card, H1, H2, Loading, Screen } from '@/components/ui';

export default function AccountScreen() {
  const router = useRouter();
  const { user, ready, signOut } = useAuth();

  if (!ready) return <Loading />;

  if (!user) {
    return (
      <Screen>
        <H1>Account</H1>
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
      </Screen>
    );
  }

  return (
    <Screen>
      <H1>{user.name || 'Your account'}</H1>
      <Card style={{ gap: 4 }}>
        <Body>{user.email}</Body>
        <Body muted>
          {user.role === 'SELLER' && user.company ? user.company.name : 'Buyer account'}
        </Body>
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
      <Button
        label="Terms and privacy"
        variant="neutral"
        onPress={() => void Linking.openURL(`${SITE_URL}/terms`)}
      />
      <Button label="Sign out" variant="neutral" onPress={() => void signOut()} />
    </Screen>
  );
}
