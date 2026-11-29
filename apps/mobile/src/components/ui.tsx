import type { ReactNode } from 'react';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type ViewStyle,
} from 'react-native';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import type { Schemas } from '@digimart/api-client';
import { colors } from '@/lib/config';
import { formatPrice } from '@/lib/format';

export function Screen({
  children,
  scroll = true,
  style,
  onRefresh,
  refreshing = false,
}: {
  children: ReactNode;
  scroll?: boolean;
  style?: StyleProp<ViewStyle>;
  /** Adds pull-to-refresh. */
  onRefresh?: () => void;
  refreshing?: boolean;
}) {
  if (!scroll) return <View style={[styles.screen, style]}>{children}</View>;
  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={[{ padding: 16, gap: 16 }, style]}
      keyboardShouldPersistTaps="handled"
      refreshControl={
        onRefresh ? (
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.brand} />
        ) : undefined
      }
    >
      {children}
    </ScrollView>
  );
}

export function H1({ children }: { children: ReactNode }) {
  return <Text style={styles.h1}>{children}</Text>;
}

export function H2({ children }: { children: ReactNode }) {
  return <Text style={styles.h2}>{children}</Text>;
}

export function Body({
  children,
  muted,
  style,
}: {
  children: ReactNode;
  muted?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  return <Text style={[styles.body, muted && { color: colors.muted }, style]}>{children}</Text>;
}

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.card, style]}>{children}</View>;
}

export function Button({
  label,
  onPress,
  variant = 'primary',
  loading,
  disabled,
}: {
  label: string;
  onPress: () => void;
  variant?: 'primary' | 'accent' | 'neutral';
  loading?: boolean;
  disabled?: boolean;
}) {
  const bg =
    variant === 'accent' ? colors.accent : variant === 'primary' ? colors.brand : colors.surface;
  const fg = variant === 'neutral' ? colors.navy : colors.white;
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      disabled={disabled || loading}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: bg, opacity: disabled ? 0.5 : pressed ? 0.85 : 1 },
        variant === 'neutral' && { borderWidth: 1, borderColor: colors.shadowDark },
      ]}
    >
      {loading ? (
        <ActivityIndicator color={fg} />
      ) : (
        <Text style={[styles.buttonLabel, { color: fg }]}>{label}</Text>
      )}
    </Pressable>
  );
}

export function Field({
  label,
  error,
  ...input
}: TextInputProps & { label: string; error?: string | null }) {
  return (
    <View style={{ gap: 4 }}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        placeholderTextColor={colors.muted}
        {...input}
        style={[styles.input, input.multiline && { minHeight: 90, textAlignVertical: 'top' }]}
      />
      {error ? <Text style={styles.error}>{error}</Text> : null}
    </View>
  );
}

export function Loading() {
  return (
    <View style={styles.center}>
      <ActivityIndicator color={colors.brand} size="large" />
    </View>
  );
}

export function Empty({
  title,
  hint,
  action,
}: {
  title: string;
  hint?: string;
  action?: ReactNode;
}) {
  return (
    <View style={styles.center}>
      <Text style={styles.h2}>{title}</Text>
      {hint ? (
        <Text style={[styles.body, { color: colors.muted, textAlign: 'center' }]}>{hint}</Text>
      ) : null}
      {action ? <View style={{ alignSelf: 'stretch', marginTop: 6 }}>{action}</View> : null}
    </View>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <View style={styles.center}>
      <Text style={[styles.body, { color: colors.danger, textAlign: 'center' }]}>{message}</Text>
      {onRetry ? <Button label="Try again" variant="neutral" onPress={onRetry} /> : null}
    </View>
  );
}

export function Badge({ label, tone = 'brand' }: { label: string; tone?: 'brand' | 'accent' }) {
  const color = tone === 'brand' ? colors.brand : colors.accent;
  return (
    <View style={[styles.badge, { borderColor: color }]}>
      <Text style={{ color, fontSize: 11, fontWeight: '600' }}>{label}</Text>
    </View>
  );
}

type Img = Schemas['Home']['featuredProducts'][number]['image'];

export function Photo({
  image,
  size,
  style,
  fallbackLetter,
}: {
  image: Img | null | undefined;
  size: 'thumb' | 'card' | 'full';
  style?: StyleProp<ViewStyle>;
  /** Shown instead of the picture icon when there is no image (a company's first letter). */
  fallbackLetter?: string;
}) {
  const uri = image?.[size] ?? image?.url ?? null;
  return (
    <View style={[{ backgroundColor: '#dbe4e8', overflow: 'hidden' }, style]}>
      {uri ? (
        <Image
          source={{ uri }}
          style={StyleSheet.absoluteFill}
          contentFit="cover"
          transition={150}
        />
      ) : (
        <View style={styles.center}>
          {fallbackLetter ? (
            <Text style={{ fontSize: 26, fontWeight: '700', color: colors.teal }}>
              {fallbackLetter.trim().charAt(0).toUpperCase()}
            </Text>
          ) : (
            <Ionicons name="image-outline" size={28} color={colors.muted} />
          )}
        </View>
      )}
    </View>
  );
}

export function SectionHeader({ title, onSeeAll }: { title: string; onSeeAll?: () => void }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' }}>
      <Text style={styles.h2}>{title}</Text>
      {onSeeAll ? (
        <Pressable accessibilityRole="button" onPress={onSeeAll} hitSlop={10}>
          <Text style={{ color: colors.brand, fontWeight: '700' }}>See all</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

/** A round icon button with a label, for the quick-action row on the home screen. */
export function QuickAction({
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
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => ({
        flex: 1,
        alignItems: 'center',
        gap: 6,
        opacity: pressed ? 0.7 : 1,
      })}
    >
      <View style={styles.quickIcon}>
        <Ionicons name={icon} size={24} color={colors.brand} />
      </View>
      <Text numberOfLines={1} style={{ fontSize: 12, fontWeight: '600', color: colors.navy }}>
        {label}
      </Text>
    </Pressable>
  );
}

/** A search box that opens the Search tab when tapped. */
export function SearchBar({ onPress }: { onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="search"
      accessibilityLabel="Search products, companies and buy leads"
      onPress={onPress}
      style={styles.searchBar}
    >
      <Ionicons name="search-outline" size={20} color={colors.muted} />
      <Text style={{ color: colors.muted, fontSize: 15 }}>
        Search products, companies, buy leads
      </Text>
    </Pressable>
  );
}

type ProductItem = Schemas['Home']['featuredProducts'][number];

export function ProductCard({ product }: { product: ProductItem }) {
  const router = useRouter();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={product.name}
      onPress={() => router.push(`/product/${product.slug}`)}
      style={styles.productCard}
    >
      <Photo image={product.image} size="card" style={{ height: 130 }} />
      <View style={{ padding: 10, gap: 3 }}>
        <Text numberOfLines={2} style={[styles.body, { fontWeight: '600' }]}>
          {product.name}
        </Text>
        <Text style={{ color: colors.accent, fontWeight: '700' }}>{formatPrice(product)}</Text>
        <Text numberOfLines={1} style={styles.small}>
          {product.company.name}
        </Text>
        <Text numberOfLines={1} style={styles.small}>
          {[product.company.city, product.company.state].filter(Boolean).join(', ')}
        </Text>
        {product.company.isVerified ? <Badge label="Verified" /> : null}
      </View>
    </Pressable>
  );
}

type CompanyItem = Schemas['Home']['topExporters'][number];

export function CompanyCard({ company }: { company: CompanyItem }) {
  const router = useRouter();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={company.name}
      onPress={() => router.push(`/company/${company.slug}`)}
      style={[styles.card, { flexDirection: 'row', gap: 12, alignItems: 'center' }]}
    >
      <Photo
        image={company.logo}
        size="thumb"
        style={{ width: 56, height: 56, borderRadius: 12 }}
      />
      <View style={{ flex: 1, gap: 2 }}>
        <Text numberOfLines={1} style={[styles.body, { fontWeight: '600' }]}>
          {company.name}
        </Text>
        <Text numberOfLines={1} style={styles.small}>
          {[company.city, company.state].filter(Boolean).join(', ')}
        </Text>
        <View style={{ flexDirection: 'row', gap: 6, marginTop: 2 }}>
          {company.isVerified ? <Badge label="Verified" /> : null}
          {company.isExporter ? <Badge label="Exporter" tone="accent" /> : null}
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.surface },
  h1: { fontSize: 24, fontWeight: '700', color: colors.navy },
  h2: { fontSize: 18, fontWeight: '700', color: colors.navy },
  body: { fontSize: 15, lineHeight: 22, color: colors.navy },
  small: { fontSize: 12, color: colors.muted },
  label: { fontSize: 13, fontWeight: '600', color: colors.teal },
  error: { fontSize: 12, color: colors.danger },
  card: {
    backgroundColor: colors.surface,
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: '#d5dfe4',
    shadowColor: colors.shadowDark,
    shadowOffset: { width: 4, height: 4 },
    shadowOpacity: 0.9,
    shadowRadius: 8,
    elevation: 3,
  },
  productCard: {
    flex: 1,
    backgroundColor: colors.surface,
    borderRadius: 16,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: '#d5dfe4',
    elevation: 3,
  },
  button: {
    minHeight: 48,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  buttonLabel: { fontSize: 16, fontWeight: '700' },
  input: {
    minHeight: 46,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.shadowDark,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
    color: colors.navy,
    backgroundColor: '#dfe7eb',
  },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 10 },
  quickIcon: {
    width: 56,
    height: 56,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: '#d5dfe4',
    shadowColor: colors.shadowDark,
    shadowOffset: { width: 3, height: 3 },
    shadowOpacity: 0.9,
    shadowRadius: 6,
    elevation: 3,
  },
  searchBar: {
    minHeight: 50,
    borderRadius: 999,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 16,
    backgroundColor: '#dfe7eb',
    borderWidth: 1,
    borderColor: colors.shadowDark,
  },
  badge: {
    alignSelf: 'flex-start',
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 1,
  },
});
