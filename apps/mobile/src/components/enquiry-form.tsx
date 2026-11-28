import { useState } from 'react';
import { Text } from 'react-native';
import { useMutation } from '@tanstack/react-query';
import { api, ApiError, unwrap } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { colors } from '@/lib/config';
import { Body, Button, Card, Field, H2 } from './ui';

/** Enquiry to a supplier, about one product or the company in general. */
export function EnquiryForm({
  productId,
  companySlug,
}: {
  productId?: string;
  companySlug?: string;
}) {
  const { user } = useAuth();
  const [name, setName] = useState(user?.name ?? '');
  const [email, setEmail] = useState(user?.email ?? '');
  const [phone, setPhone] = useState(user?.phone ?? '');
  const [quantity, setQuantity] = useState('');
  const [message, setMessage] = useState('');

  const send = useMutation({
    mutationFn: async () =>
      unwrap(
        await api.POST('/api/v1/enquiries', {
          body: {
            productId,
            companySlug,
            name: name.trim(),
            email: email.trim(),
            phone: phone.trim() || undefined,
            quantity: quantity.trim() || undefined,
            message: message.trim(),
          },
        }),
      ),
  });

  if (send.isSuccess) {
    return (
      <Card style={{ gap: 6 }}>
        <H2>Enquiry sent</H2>
        <Body muted>The supplier has been notified. You can follow the reply under Messages.</Body>
      </Card>
    );
  }

  const error =
    send.error instanceof ApiError
      ? send.error.code === 'CANNOT_ENQUIRE_OWN_COMPANY'
        ? 'You cannot send an enquiry to your own company.'
        : send.error.message
      : send.isError
        ? 'Could not send. Check your connection.'
        : null;

  return (
    <Card style={{ gap: 10 }}>
      <H2>Get best price</H2>
      <Field label="Your name" value={name} onChangeText={setName} autoComplete="name" />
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
      <Field
        label="Quantity needed"
        value={quantity}
        onChangeText={setQuantity}
        placeholder="e.g. 500 pieces"
      />
      <Field
        label="Requirement details"
        value={message}
        onChangeText={setMessage}
        multiline
        placeholder="Tell the supplier what you need"
      />
      {error ? <Text style={{ color: colors.danger }}>{error}</Text> : null}
      <Button
        label="Send enquiry"
        variant="accent"
        loading={send.isPending}
        disabled={!name.trim() || !email.includes('@') || message.trim().length < 10}
        onPress={() => send.mutate()}
      />
    </Card>
  );
}
