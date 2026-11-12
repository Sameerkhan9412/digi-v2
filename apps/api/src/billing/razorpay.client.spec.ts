import { createHmac } from 'node:crypto';
import { checkoutSignatureValid, webhookSignatureValid } from './razorpay.client';

describe('Razorpay signatures', () => {
  const secret = 'key_secret_123';

  it('accepts the checkout signature Razorpay computes and rejects anything else', () => {
    const signature = createHmac('sha256', secret).update('order_A|pay_B').digest('hex');
    const input = { orderId: 'order_A', paymentId: 'pay_B', signature };
    expect(checkoutSignatureValid(input, secret)).toBe(true);
    expect(checkoutSignatureValid({ ...input, paymentId: 'pay_C' }, secret)).toBe(false);
    expect(checkoutSignatureValid(input, 'other_secret')).toBe(false);
    expect(checkoutSignatureValid({ ...input, signature: 'zz' }, secret)).toBe(false);
    expect(checkoutSignatureValid({ ...input, signature: signature.slice(0, 10) }, secret)).toBe(
      false,
    );
  });

  it('checks webhooks over the exact raw body', () => {
    const body = Buffer.from('{"event":"payment.captured","payload":{}}');
    const signature = createHmac('sha256', 'hook').update(body).digest('hex');
    expect(webhookSignatureValid(body, signature, 'hook')).toBe(true);
    // Re-serialised JSON (different whitespace) must fail.
    const reformatted = Buffer.from('{"event": "payment.captured", "payload": {}}');
    expect(webhookSignatureValid(reformatted, signature, 'hook')).toBe(false);
  });
});
