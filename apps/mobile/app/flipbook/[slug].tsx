import { useState } from 'react';
import { ActivityIndicator, Linking, Pressable, Share, Text, View } from 'react-native';
import { WebView } from 'react-native-webview';
import { Ionicons } from '@expo/vector-icons';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { colors, SITE_URL } from '@/lib/config';
import { Button } from '@/components/ui';

/**
 * The flipbook viewer (3D page turns, generated page sounds and the spoken welcome) is the same
 * web viewer the site uses, so the app shows that page instead of reimplementing it natively.
 * It loads the chrome-free embed page, so the app shows the book and nothing else. The first tap
 * on the start screen unlocks audio, so nothing needs forcing here.
 */
export default function FlipbookScreen() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const router = useRouter();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const page = `${SITE_URL}/flipbook/${encodeURIComponent(slug ?? '')}`;

  return (
    <View style={{ flex: 1, backgroundColor: colors.surface }}>
      <Stack.Screen
        options={{
          title: 'Catalogue',
          headerRight: () => (
            <View style={{ flexDirection: 'row', gap: 4 }}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Share catalogue"
                hitSlop={10}
                onPress={() => void Share.share({ message: page, url: page })}
                style={{ padding: 6 }}
              >
                <Ionicons name="share-outline" size={22} color={colors.navy} />
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Open the company profile"
                hitSlop={10}
                onPress={() => router.push(`/company/${slug}`)}
                style={{ padding: 6 }}
              >
                <Ionicons name="business-outline" size={22} color={colors.navy} />
              </Pressable>
            </View>
          ),
        }}
      />
      {failed ? (
        <View
          style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 12 }}
        >
          <Ionicons name="cloud-offline-outline" size={44} color={colors.muted} />
          <Text
            style={{ color: colors.navy, fontSize: 16, fontWeight: '600', textAlign: 'center' }}
          >
            The catalogue could not be opened
          </Text>
          <Text style={{ color: colors.muted, textAlign: 'center' }}>
            Check your internet connection and try again.
          </Text>
          <Button
            label="Try again"
            onPress={() => {
              setFailed(false);
              setAttempt((n) => n + 1);
            }}
          />
          <Button
            label="Open in browser"
            variant="neutral"
            onPress={() => void Linking.openURL(page)}
          />
        </View>
      ) : (
        <WebView
          key={attempt}
          source={{ uri: `${page}/embed` }}
          style={{ backgroundColor: colors.surface }}
          mediaPlaybackRequiresUserAction
          allowsInlineMediaPlayback
          startInLoadingState
          onError={() => setFailed(true)}
          onHttpError={(event) => {
            if (event.nativeEvent.statusCode >= 400) setFailed(true);
          }}
          renderLoading={() => (
            <ActivityIndicator
              color={colors.brand}
              size="large"
              style={{ position: 'absolute', top: '45%', alignSelf: 'center' }}
            />
          )}
          // Stay on the Digimart 360 site; links to other hosts are not opened inside the app.
          onShouldStartLoadWithRequest={(request) => request.url.startsWith(SITE_URL)}
        />
      )}
    </View>
  );
}
