import { useState } from 'react';
import { Text } from 'react-native';
import { useMutation } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { api, ApiError, unwrap } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { colors } from '@/lib/config';
import { Body, Button, Card, Field, H1, H2, Screen } from '@/components/ui';

export default function PostRequirementScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [quantity, setQuantity] = useState('');
  const [unit, setUnit] = useState('');
  const [city, setCity] = useState('');
  const [name, setName] = useState(user?.name ?? '');
  const [email, setEmail] = useState(user?.email ?? '');
  const [phone, setPhone] = useState(user?.phone ?? '');

  const post = useMutation({
    mutationFn: async () =>
      unwrap(
        await api.POST('/api/v1/requirements', {
          body: {
            title: title.trim(),
            description: description.trim() || undefined,
            quantity: quantity.trim() || undefined,
            unit: unit.trim() || undefined,
            city: city.trim() || undefined,
            contactName: name.trim(),
            contactEmail: email.trim(),
            contactPhone: phone.trim() || undefined,
            attachments: [],
          },
        }),
      ),
  });

  if (post.isSuccess) {
    return (
      <Screen>
        <Card style={{ gap: 8 }}>
          <H2>Requirement posted</H2>
          <Body muted>Matching suppliers will be notified and can send you quotations.</Body>
          <Button
            label="Done"
            onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
          />
        </Card>
      </Screen>
    );
  }

  const error =
    post.error instanceof ApiError
      ? post.error.message
      : post.isError
        ? 'Could not post. Check your connection.'
        : null;

  return (
    <Screen>
      <H1>What do you need?</H1>
      <Field
        label="Product or service"
        value={title}
        onChangeText={setTitle}
        placeholder="e.g. Stainless steel door locks"
      />
      <Field
        label="Details"
        value={description}
        onChangeText={setDescription}
        multiline
        placeholder="Size, material, finish, delivery timeline"
      />
      <Field label="Quantity" value={quantity} onChangeText={setQuantity} keyboardType="numeric" />
      <Field label="Unit" value={unit} onChangeText={setUnit} placeholder="pieces, kg, metres" />
      <Field label="Delivery city" value={city} onChangeText={setCity} />
      <Field label="Your name" value={name} onChangeText={setName} />
      <Field
        label="Email"
        value={email}
        onChangeText={setEmail}
        keyboardType="email-address"
        autoCapitalize="none"
      />
      <Field
        label="Mobile (optional)"
        value={phone}
        onChangeText={setPhone}
        keyboardType="phone-pad"
      />
      {error ? <Text style={{ color: colors.danger }}>{error}</Text> : null}
      <Button
        label="Post requirement"
        variant="accent"
        loading={post.isPending}
        disabled={title.trim().length < 3 || !name.trim() || !email.includes('@')}
        onPress={() => post.mutate()}
      />
    </Screen>
  );
}
