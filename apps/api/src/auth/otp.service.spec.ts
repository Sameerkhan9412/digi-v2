import { AUTH_RULES, type EmailOtpJob, ERROR_CODES } from '@digimart/shared';
import { AppException } from '../common/errors/app.exception';
import { loadApiEnv } from '../config/env';
import { type PrismaService } from '../prisma/prisma.service';
import { testEnvSource } from '../testing/env.fixture';
import { FakePrisma } from '../testing/fake-prisma';
import { generateOtpCode, hashOtp, OtpService } from './otp.service';

const env = loadApiEnv({ ...testEnvSource });
const EMAIL = 'priya.sharma@buyer.example';

class CapturingMailQueue {
  sent: EmailOtpJob[] = [];
  fail = false;
  sendOtp(job: EmailOtpJob): Promise<void> {
    if (this.fail) return Promise.reject(new Error('redis down'));
    this.sent.push(job);
    return Promise.resolve();
  }
}

async function codeOf(promise: Promise<unknown>): Promise<string | undefined> {
  try {
    await promise;
    return undefined;
  } catch (error) {
    return error instanceof AppException ? error.code : String(error);
  }
}

describe('OtpService', () => {
  let prisma: FakePrisma;
  let mail: CapturingMailQueue;
  let otp: OtpService;

  const ageAllCodes = (seconds: number) =>
    prisma.emailOtp.rows.forEach((row) => {
      row.createdAt = new Date(row.createdAt.getTime() - seconds * 1000);
    });

  beforeEach(() => {
    prisma = new FakePrisma();
    mail = new CapturingMailQueue();
    otp = new OtpService(env, prisma as unknown as PrismaService, mail);
  });

  it('generates 6-digit codes', () => {
    for (let i = 0; i < 200; i += 1) expect(generateOtpCode()).toMatch(/^\d{6}$/);
  });

  it('stores only an HMAC and emails the plain code', async () => {
    const result = await otp.requestCode(EMAIL, '203.0.113.7');
    expect(result).toEqual({ expiresInSeconds: 600, resendAfterSeconds: 60 });
    const code = mail.sent[0]?.code ?? '';
    const row = prisma.emailOtp.rows[0];
    expect(row?.codeHash).toBe(hashOtp(env.OTP_HMAC_SECRET, EMAIL, code));
    expect(JSON.stringify(row)).not.toContain(`"${code}"`);
  });

  it('accepts the right code once', async () => {
    await otp.requestCode(EMAIL, null);
    const code = mail.sent[0]?.code ?? '';
    await expect(otp.verifyCode(EMAIL, code)).resolves.toBeUndefined();
    expect(await codeOf(otp.verifyCode(EMAIL, code))).toBe(ERROR_CODES.OTP_INVALID);
  });

  it('enforces the 60-second resend window', async () => {
    await otp.requestCode(EMAIL, null);
    expect(await codeOf(otp.requestCode(EMAIL, null))).toBe(ERROR_CODES.OTP_RESEND_TOO_SOON);
    ageAllCodes(61);
    await expect(otp.requestCode(EMAIL, null)).resolves.toBeDefined();
  });

  it('a new code supersedes the previous one', async () => {
    await otp.requestCode(EMAIL, null);
    const first = mail.sent[0]?.code ?? '';
    ageAllCodes(61);
    await otp.requestCode(EMAIL, null);
    const second = mail.sent[1]?.code ?? '';
    if (first !== second) {
      expect(await codeOf(otp.verifyCode(EMAIL, first))).toBe(ERROR_CODES.OTP_INVALID);
    }
    await expect(otp.verifyCode(EMAIL, second)).resolves.toBeUndefined();
  });

  it('allows 5 codes per hour', async () => {
    for (let i = 0; i < AUTH_RULES.OTP_MAX_PER_HOUR; i += 1) {
      await otp.requestCode(EMAIL, null);
      ageAllCodes(61);
    }
    expect(await codeOf(otp.requestCode(EMAIL, null))).toBe(ERROR_CODES.OTP_HOURLY_LIMIT);
  });

  it('locks a code after 5 wrong attempts', async () => {
    await otp.requestCode(EMAIL, null);
    const code = mail.sent[0]?.code ?? '';
    const wrong = code === '000000' ? '111111' : '000000';
    for (let i = 1; i < AUTH_RULES.OTP_MAX_ATTEMPTS; i += 1) {
      expect(await codeOf(otp.verifyCode(EMAIL, wrong))).toBe(ERROR_CODES.OTP_INVALID);
    }
    expect(await codeOf(otp.verifyCode(EMAIL, wrong))).toBe(ERROR_CODES.OTP_TOO_MANY_ATTEMPTS);
    expect(await codeOf(otp.verifyCode(EMAIL, code))).toBe(ERROR_CODES.OTP_TOO_MANY_ATTEMPTS);
  });

  it('rejects expired codes', async () => {
    await otp.requestCode(EMAIL, null);
    const row = prisma.emailOtp.rows[0];
    if (row) row.expiresAt = new Date(Date.now() - 1000);
    expect(await codeOf(otp.verifyCode(EMAIL, mail.sent[0]?.code ?? ''))).toBe(
      ERROR_CODES.OTP_EXPIRED,
    );
  });

  it('removes the code and returns 503 when the email cannot be queued', async () => {
    mail.fail = true;
    expect(await codeOf(otp.requestCode(EMAIL, null))).toBe(ERROR_CODES.SERVICE_UNAVAILABLE);
    expect(prisma.emailOtp.rows).toHaveLength(0);
  });

  it('binds the hash to the email address', () => {
    expect(hashOtp(env.OTP_HMAC_SECRET, 'a@b.in', '123456')).not.toBe(
      hashOtp(env.OTP_HMAC_SECRET, 'c@d.in', '123456'),
    );
  });
});
