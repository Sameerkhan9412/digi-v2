import { ActivityIndicator, View } from 'react-native';
import { WebView } from 'react-native-webview';
import { useLocalSearchParams } from 'expo-router';
import { colors, SITE_URL } from '@/lib/config';

/**
 * The flipbook viewer (3D page turns, generated page sounds and the spoken welcome) is the same
 * web viewer the site uses, so the app shows that page instead of reimplementing it natively.
 * The first tap on the start screen unlocks audio, so nothing needs forcing here.
 */
export default function FlipbookScreen() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  return (
    <View style={{ flex: 1, backgroundColor: colors.navy }}>
      <WebView
        source={{ uri: `${SITE_URL}/flipbook/${encodeURIComponent(slug ?? '')}` }}
        mediaPlaybackRequiresUserAction
        allowsInlineMediaPlayback
        startInLoadingState
        renderLoading={() => (
          <ActivityIndicator
            color={colors.white}
            size="large"
            style={{ position: 'absolute', top: '45%', alignSelf: 'center' }}
          />
        )}
        // Stay on the Digimart 360 site; links to other hosts are not opened inside the app.
        onShouldStartLoadWithRequest={(request) => request.url.startsWith(SITE_URL)}
      />
    </View>
  );
}
