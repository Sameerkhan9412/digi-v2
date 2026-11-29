import { HttpStatus, type Type } from '@nestjs/common';
import { type NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import {
  type EmailOtpJob,
  ERROR_CODES,
  type NotificationJob,
  type QueueName,
} from '@digimart/shared';
import { createHmac } from 'node:crypto';
import { AppModule } from '../src/app.module';
import {
  checkoutSignatureValid,
  type RazorpayOrder,
  type RazorpayPayment,
  type RazorpayRefund,
  RazorpayClient,
  webhookSignatureValid,
} from '../src/billing/razorpay.client';
import { GoogleIdTokenVerifier, type GoogleProfile } from '../src/auth/google-id-token.verifier';
import { configureApp } from '../src/bootstrap';
import { AppException } from '../src/common/errors/app.exception';
import { type ApiEnv, ENV } from '../src/config/env';
import { PrismaService } from '../src/prisma/prisma.service';
import { JobsQueue } from '../src/queue/jobs.queue';
import { MailQueue } from '../src/queue/mail.queue';

/** Captures OTP emails instead of queueing them, so tests can read the code. */
export class CapturingMailQueue extends MailQueue {
  readonly sent: EmailOtpJob[] = [];

  sendOtp(job: EmailOtpJob): Promise<void> {
    this.sent.push(job);
    return Promise.resolve();
  }

  lastCodeFor(email: string): string {
    const job = [...this.sent].reverse().find((j) => j.to === email);
    if (!job) throw new Error(`No OTP email captured for ${email}`);
    return job.code;
  }
}

/** Accepts tokens of the form "fake-google:<json profile>". */
export class FakeGoogleVerifier extends GoogleIdTokenVerifier {
  static token(profile: Partial<GoogleProfile> & { sub: string; email: string }): string {
    return `fake-google:${JSON.stringify({ emailVerified: true, name: null, picture: null, ...profile })}`;
  }

  verify(idToken: string): Promise<GoogleProfile> {
    if (!idToken.startsWith('fake-google:')) {
      return Promise.reject(
        new AppException(
          ERROR_CODES.GOOGLE_TOKEN_INVALID,
          'Google sign-in failed.',
          HttpStatus.UNAUTHORIZED,
        ),
      );
    }
    return Promise.resolve(JSON.parse(idToken.slice('fake-google:'.length)) as GoogleProfile);
  }
}

/** Captures worker jobs (notifications, media) so tests can assert on them without a worker. */
export class CapturingJobsQueue extends JobsQueue {
  readonly jobs: { queue: QueueName; name: string; data: unknown }[] = [];

  enqueue<T extends object>(queue: QueueName, name: string, data: T): Promise<void> {
    this.jobs.push({ queue, name, data });
    return Promise.resolve();
  }

  notifications(type?: NotificationJob['type']): NotificationJob[] {
    return this.jobs
      .filter((job) => job.queue === 'notifications')
      .map((job) => job.data as NotificationJob)
      .filter((job) => !type || job.type === type);
  }

  clear(): void {
    this.jobs.length = 0;
  }
}

/**
 * In-memory Razorpay: orders, payments and refunds the tests control, with real HMAC
 * signatures so checkout and webhook verification are exercised for real.
 */
export class FakeRazorpayClient extends RazorpayClient {
  static readonly KEY_SECRET = 'e2e_razorpay_key_secret';
  static readonly WEBHOOK_SECRET = 'e2e_razorpay_webhook_secret';
  readonly orders = new Map<string, RazorpayOrder>();
  readonly payments = new Map<string, RazorpayPayment>();
  readonly refunds: RazorpayRefund[] = [];
  /** What the next refund call returns: processed at once, or pending until a webhook. */
  refundStatus: 'processed' | 'pending' = 'processed';
  private sequence = 0;

  get enabled() {
    return true;
  }
  get keyId() {
    return 'rzp_test_e2e';
  }
  verifyCheckout(input: { orderId: string; paymentId: string; signature: string }) {
    return checkoutSignatureValid(input, FakeRazorpayClient.KEY_SECRET);
  }
  verifyWebhook(rawBody: Buffer, signature: string) {
    return webhookSignatureValid(rawBody, signature, FakeRazorpayClient.WEBHOOK_SECRET);
  }
  createOrder(input: { amountPaise: number; receipt: string }) {
    this.sequence += 1;
    const order = {
      id: `order_e2e${this.sequence}`,
      amount: input.amountPaise,
      currency: 'INR',
      receipt: input.receipt,
      status: 'created',
    };
    this.orders.set(order.id, order);
    return Promise.resolve(order);
  }
  fetchPayment(paymentId: string) {
    const payment = this.payments.get(paymentId);
    return payment ? Promise.resolve(payment) : Promise.reject(new Error('not found'));
  }
  fetchOrderPayments(orderId: string) {
    return Promise.resolve([...this.payments.values()].filter((p) => p.order_id === orderId));
  }
  capturePayment(paymentId: string) {
    const payment = this.payments.get(paymentId)!;
    payment.status = 'captured';
    return Promise.resolve(payment);
  }
  refund(input: { paymentId: string; amountPaise: number; notes: Record<string, string> }) {
    this.sequence += 1;
    const refund = {
      id: `rfnd_e2e${this.sequence}`,
      payment_id: input.paymentId,
      amount: input.amountPaise,
      status: this.refundStatus,
      notes: input.notes,
    };
    this.refunds.push(refund);
    return Promise.resolve(refund);
  }

  /** Simulates the buyer paying an order; returns the Razorpay payment. */
  pay(orderId: string, status: 'captured' | 'authorized' | 'failed' = 'captured', amount?: number) {
    const order = this.orders.get(orderId)!;
    this.sequence += 1;
    const payment: RazorpayPayment = {
      id: `pay_e2e${this.sequence}`,
      order_id: orderId,
      amount: amount ?? order.amount,
      currency: 'INR',
      status,
      method: 'upi',
      error_description: status === 'failed' ? 'Payment declined by bank' : null,
    };
    this.payments.set(payment.id, payment);
    return payment;
  }

  /** What Checkout's success handler would hand the browser. */
  checkoutResult(orderId: string, paymentId: string) {
    return {
      razorpayOrderId: orderId,
      razorpayPaymentId: paymentId,
      razorpaySignature: createHmac('sha256', FakeRazorpayClient.KEY_SECRET)
        .update(`${orderId}|${paymentId}`)
        .digest('hex'),
    };
  }

  /** A signed webhook delivery: raw body and headers. */
  webhook(event: string, payload: Record<string, unknown>, eventId = `evt_${Math.random()}`) {
    const body = JSON.stringify({ entity: 'event', event, payload });
    return {
      body,
      headers: {
        'content-type': 'application/json',
        'x-razorpay-event-id': eventId,
        'x-razorpay-signature': createHmac('sha256', FakeRazorpayClient.WEBHOOK_SECRET)
          .update(body)
          .digest('hex'),
      },
    };
  }
}

export interface TestContext {
  app: NestExpressApplication;
  prisma: PrismaService;
  mail: CapturingMailQueue;
  jobs: CapturingJobsQueue;
  razorpay: FakeRazorpayClient;
}

export async function createTestApp(extraControllers: Type<unknown>[] = []): Promise<TestContext> {
  const mail = new CapturingMailQueue();
  const jobs = new CapturingJobsQueue();
  const razorpay = new FakeRazorpayClient();
  const moduleRef = await Test.createTestingModule({
    imports: [AppModule],
    controllers: extraControllers,
  })
    .overrideProvider(MailQueue)
    .useValue(mail)
    .overrideProvider(JobsQueue)
    .useValue(jobs)
    .overrideProvider(GoogleIdTokenVerifier)
    .useValue(new FakeGoogleVerifier())
    .overrideProvider(RazorpayClient)
    .useValue(razorpay)
    .compile();

  const app = moduleRef.createNestApplication<NestExpressApplication>({
    bodyParser: false,
    rawBody: true,
    bufferLogs: true,
  });
  configureApp(app, app.get<ApiEnv>(ENV));
  await app.init();
  return { app, prisma: app.get(PrismaService), mail, jobs, razorpay };
}

/** Empties the tables auth tests touch. Never point DATABASE_URL at real data. */
export async function resetDatabase(prisma: PrismaService): Promise<void> {
  const url = process.env.DATABASE_URL ?? '';
  if (!/test/.test(new URL(url).pathname)) {
    throw new Error(
      `Refusing to wipe "${new URL(url).pathname}": e2e tests need a *_test database`,
    );
  }
  await prisma.$executeRawUnsafe(
    'TRUNCATE "RefreshToken", "OAuthAccount", "EmailOtp", "Notification", "NotificationPreference", "Message", "Quotation", "LeadUnlock", "Enquiry", "Requirement", "CreditTransaction", "Invoice", "InvoiceSequence", "Refund", "PaymentEvent", "Subscription", "Payment", "Plan", "CreditPack", "Company", "User", "Category", "CrmEvent", "CrmSetting", "CrmScoringRule", "CrmAuditLog" RESTART IDENTITY CASCADE',
  );
}
