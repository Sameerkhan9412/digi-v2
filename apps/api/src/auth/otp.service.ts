import { createHmac, randomInt, timingSafeEqual } from 'node:crypto';
import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import { AUTH_RULES, ERROR_CODES, type OtpRequestResult } from '@digimart/shared';
import { AppException } from '../common/errors/app.exception';
import { type ApiEnv, ENV } from '../config/env';
import { PrismaService } from '../prisma/prisma.service';
import { MailQueue } from '../queue/mail.queue';

export function generateOtpCode(): string {
  return randomInt(0, 10 ** AUTH_RULES.OTP_LENGTH)
    .toString()
    .padStart(AUTH_RULES.OTP_LENGTH, '0');
}

export function hashOtp(secret: string, email: string, code: string): string {
  return createHmac('sha256', secret).update(`${email}:${code}`).digest('hex');
}

export function otpMatches(
  secret: string,
  email: string,
  code: string,
  storedHash: string,
): boolean {
  const candidate = Buffer.from(hashOtp(secret, email, code), 'hex');
  const stored = Buffer.from(storedHash, 'hex');
  return candidate.length === stored.length && timingSafeEqual(candidate, stored);
}

/**
 * Email one-time codes (ADR-0004): 6 digits, 10 minutes, only an HMAC stored,
 * 1 resend per 60 s, 5 wrong attempts per code, 5 codes per email per hour.
 */
@Injectable()
export class OtpService {
  private readonly logger = new Logger(OtpService.name);

  constructor(
    @Inject(ENV) private readonly env: ApiEnv,
    private readonly prisma: PrismaService,
    private readonly mail: MailQueue,
  ) {}

  async requestCode(email: string, ip: string | null): Promise<OtpRequestResult> {
    const now = Date.now();
    const hourAgo = new Date(now - 3600 * 1000);
    const recent = await this.prisma.emailOtp.findMany({
      where: { email, createdAt: { gte: hourAgo } },
      orderBy: { createdAt: 'desc' },
      select: { createdAt: true },
    });

    const latest = recent[0];
    if (latest) {
      const elapsed = Math.floor((now - latest.createdAt.getTime()) / 1000);
      const wait = AUTH_RULES.OTP_RESEND_SECONDS - elapsed;
      if (wait > 0) {
        throw new AppException(
          ERROR_CODES.OTP_RESEND_TOO_SOON,
          `Please wait ${wait} seconds before requesting another code.`,
          HttpStatus.TOO_MANY_REQUESTS,
          [{ retryAfterSeconds: wait }],
        );
      }
    }
    if (recent.length >= AUTH_RULES.OTP_MAX_PER_HOUR) {
      const oldest = recent[recent.length - 1];
      const retryAfterSeconds = oldest
        ? Math.max(1, Math.ceil((oldest.createdAt.getTime() + 3600 * 1000 - now) / 1000))
        : 3600;
      throw new AppException(
        ERROR_CODES.OTP_HOURLY_LIMIT,
        'Too many codes requested for this email. Please try again later.',
        HttpStatus.TOO_MANY_REQUESTS,
        [{ retryAfterSeconds }],
      );
    }

    const code = generateOtpCode();
    const expiresAt = new Date(now + AUTH_RULES.OTP_TTL_MINUTES * 60 * 1000);

    // A new code supersedes any earlier unused one.
    await this.prisma.emailOtp.updateMany({
      where: { email, usedAt: null, expiresAt: { gt: new Date(now) } },
      data: { expiresAt: new Date(now) },
    });
    const otp = await this.prisma.emailOtp.create({
      data: { email, codeHash: hashOtp(this.env.OTP_HMAC_SECRET, email, code), expiresAt, ip },
      select: { id: true },
    });

    try {
      await this.mail.sendOtp({ to: email, code, expiresInMinutes: AUTH_RULES.OTP_TTL_MINUTES });
    } catch (error) {
      await this.prisma.emailOtp.delete({ where: { id: otp.id } }).catch(() => undefined);
      this.logger.error({ err: error }, 'Could not queue OTP email');
      throw new AppException(
        ERROR_CODES.SERVICE_UNAVAILABLE,
        'We could not send the code right now. Please try again in a minute.',
        HttpStatus.SERVICE_UNAVAILABLE,
      );
    }

    return {
      expiresInSeconds: AUTH_RULES.OTP_TTL_MINUTES * 60,
      resendAfterSeconds: AUTH_RULES.OTP_RESEND_SECONDS,
    };
  }

  /** Consumes the latest code for the email or throws a specific, translatable error. */
  async verifyCode(email: string, code: string): Promise<void> {
    const otp = await this.prisma.emailOtp.findFirst({
      where: { email, usedAt: null },
      orderBy: { createdAt: 'desc' },
      select: { id: true, codeHash: true, expiresAt: true, attempts: true },
    });

    if (!otp) {
      throw new AppException(
        ERROR_CODES.OTP_INVALID,
        'That code is not valid. Request a new code.',
        HttpStatus.BAD_REQUEST,
        [{ attemptsRemaining: 0 }],
      );
    }
    if (otp.expiresAt.getTime() <= Date.now()) {
      throw new AppException(
        ERROR_CODES.OTP_EXPIRED,
        'That code has expired. Request a new code.',
        HttpStatus.BAD_REQUEST,
      );
    }
    if (otp.attempts >= AUTH_RULES.OTP_MAX_ATTEMPTS) {
      throw this.tooManyAttempts();
    }

    if (!otpMatches(this.env.OTP_HMAC_SECRET, email, code, otp.codeHash)) {
      const updated = await this.prisma.emailOtp.update({
        where: { id: otp.id },
        data: { attempts: { increment: 1 } },
        select: { attempts: true },
      });
      const attemptsRemaining = Math.max(0, AUTH_RULES.OTP_MAX_ATTEMPTS - updated.attempts);
      if (attemptsRemaining === 0) throw this.tooManyAttempts();
      throw new AppException(
        ERROR_CODES.OTP_INVALID,
        `Incorrect code. ${attemptsRemaining} ${attemptsRemaining === 1 ? 'attempt' : 'attempts'} left.`,
        HttpStatus.BAD_REQUEST,
        [{ attemptsRemaining }],
      );
    }

    const consumed = await this.prisma.emailOtp.updateMany({
      where: { id: otp.id, usedAt: null },
      data: { usedAt: new Date() },
    });
    if (consumed.count !== 1) {
      throw new AppException(
        ERROR_CODES.OTP_INVALID,
        'That code has already been used.',
        HttpStatus.BAD_REQUEST,
      );
    }
  }

  private tooManyAttempts(): AppException {
    return new AppException(
      ERROR_CODES.OTP_TOO_MANY_ATTEMPTS,
      'Too many incorrect attempts. Request a new code.',
      HttpStatus.TOO_MANY_REQUESTS,
    );
  }
}
