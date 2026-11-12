import { createHmac, timingSafeEqual } from 'node:crypto';
import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import { ERROR_CODES } from '@digimart/shared';
import { AppException } from '../common/errors/app.exception';
import { type ApiEnv, ENV } from '../config/env';

/*
 * Razorpay over plain HTTPS (ADR-0014): Orders, Payments, Refunds and signature checks are a
 * handful of calls, so no SDK. Only the fields we use are typed.
 */

export interface RazorpayOrder {
  id: string;
  amount: number;
  currency: string;
  receipt: string | null;
  status: string;
}

export interface RazorpayPayment {
  id: string;
  order_id: string | null;
  amount: number;
  currency: string;
  /** created | authorized | captured | refunded | failed */
  status: string;
  method: string | null;
  error_description?: string | null;
  notes?: Record<string, string> | unknown[];
}

export interface RazorpayRefund {
  id: string;
  payment_id: string;
  amount: number;
  /** pending | processed | failed */
  status: string;
  notes?: Record<string, string> | unknown[];
}

/** Constant-time comparison of two hex HMACs. */
function safeEqualHex(expected: string, received: string): boolean {
  if (!/^[a-f0-9]+$/i.test(received) || received.length !== expected.length) return false;
  return timingSafeEqual(Buffer.from(expected, 'hex'), Buffer.from(received, 'hex'));
}

/** Checkout success handler: HMAC-SHA256(order_id + "|" + payment_id, key secret). */
export function checkoutSignatureValid(
  input: { orderId: string; paymentId: string; signature: string },
  keySecret: string,
): boolean {
  const expected = createHmac('sha256', keySecret)
    .update(`${input.orderId}|${input.paymentId}`)
    .digest('hex');
  return safeEqualHex(expected, input.signature);
}

/** Webhooks: HMAC-SHA256 of the exact raw request body with the webhook secret. */
export function webhookSignatureValid(
  rawBody: Buffer,
  signature: string,
  webhookSecret: string,
): boolean {
  const expected = createHmac('sha256', webhookSecret).update(rawBody).digest('hex');
  return safeEqualHex(expected, signature);
}

/** Injection token and contract; tests replace it with a fake. */
export abstract class RazorpayClient {
  abstract get enabled(): boolean;
  abstract get keyId(): string;
  abstract verifyCheckout(input: {
    orderId: string;
    paymentId: string;
    signature: string;
  }): boolean;
  abstract verifyWebhook(rawBody: Buffer, signature: string): boolean;
  abstract createOrder(input: {
    amountPaise: number;
    receipt: string;
    notes: Record<string, string>;
  }): Promise<RazorpayOrder>;
  abstract fetchPayment(paymentId: string): Promise<RazorpayPayment>;
  abstract fetchOrderPayments(orderId: string): Promise<RazorpayPayment[]>;
  abstract capturePayment(paymentId: string, amountPaise: number): Promise<RazorpayPayment>;
  abstract refund(input: {
    paymentId: string;
    amountPaise: number;
    receipt: string;
    notes: Record<string, string>;
  }): Promise<RazorpayRefund>;
}

@Injectable()
export class HttpRazorpayClient extends RazorpayClient {
  private readonly logger = new Logger(RazorpayClient.name);

  constructor(@Inject(ENV) private readonly env: ApiEnv) {
    super();
  }

  get enabled(): boolean {
    return Boolean(this.env.RAZORPAY_KEY_ID && this.env.RAZORPAY_KEY_SECRET);
  }

  get keyId(): string {
    return this.credentials().keyId;
  }

  verifyCheckout(input: { orderId: string; paymentId: string; signature: string }): boolean {
    return checkoutSignatureValid(input, this.credentials().keySecret);
  }

  verifyWebhook(rawBody: Buffer, signature: string): boolean {
    const secret = this.env.RAZORPAY_WEBHOOK_SECRET;
    return Boolean(secret) && webhookSignatureValid(rawBody, signature, secret!);
  }

  createOrder(input: { amountPaise: number; receipt: string; notes: Record<string, string> }) {
    return this.call<RazorpayOrder>('POST', '/v1/orders', {
      amount: input.amountPaise,
      currency: 'INR',
      receipt: input.receipt,
      notes: input.notes,
    });
  }

  fetchPayment(paymentId: string) {
    return this.call<RazorpayPayment>('GET', `/v1/payments/${encodeURIComponent(paymentId)}`);
  }

  async fetchOrderPayments(orderId: string) {
    const list = await this.call<{ items: RazorpayPayment[] }>(
      'GET',
      `/v1/orders/${encodeURIComponent(orderId)}/payments`,
    );
    return list.items;
  }

  capturePayment(paymentId: string, amountPaise: number) {
    return this.call<RazorpayPayment>(
      'POST',
      `/v1/payments/${encodeURIComponent(paymentId)}/capture`,
      { amount: amountPaise, currency: 'INR' },
    );
  }

  refund(input: {
    paymentId: string;
    amountPaise: number;
    receipt: string;
    notes: Record<string, string>;
  }) {
    return this.call<RazorpayRefund>(
      'POST',
      `/v1/payments/${encodeURIComponent(input.paymentId)}/refund`,
      { amount: input.amountPaise, receipt: input.receipt, notes: input.notes, speed: 'normal' },
    );
  }

  private credentials() {
    const { RAZORPAY_KEY_ID: keyId, RAZORPAY_KEY_SECRET: keySecret } = this.env;
    if (!keyId || !keySecret) {
      throw new AppException(
        ERROR_CODES.PAYMENTS_UNAVAILABLE,
        'Online payments are not available right now.',
        HttpStatus.SERVICE_UNAVAILABLE,
      );
    }
    return { keyId, keySecret };
  }

  private async call<T>(method: 'GET' | 'POST', path: string, body?: unknown): Promise<T> {
    const { keyId, keySecret } = this.credentials();
    let response: Response;
    try {
      response = await fetch(`${this.env.RAZORPAY_API_URL}${path}`, {
        method,
        headers: {
          authorization: `Basic ${Buffer.from(`${keyId}:${keySecret}`).toString('base64')}`,
          ...(body ? { 'content-type': 'application/json' } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(15_000),
      });
    } catch (error) {
      this.logger.error({ path, err: (error as Error).message }, 'Razorpay unreachable');
      throw this.providerError('The payment provider is not reachable. Please try again.');
    }
    const payload = (await response.json().catch(() => null)) as
      (T & { error?: { code?: string; description?: string } }) | null;
    if (!response.ok || !payload) {
      const description = payload?.error?.description ?? `HTTP ${response.status}`;
      this.logger.error({ path, status: response.status, description }, 'Razorpay error');
      throw this.providerError(description);
    }
    return payload;
  }

  private providerError(message: string) {
    return new AppException(ERROR_CODES.PAYMENT_PROVIDER_ERROR, message, HttpStatus.BAD_GATEWAY);
  }
}
