import { z } from 'zod';
import { AUTH_RULES, CLIENT_PLATFORMS, USER_ROLES } from '../constants';

/** Trimmed, lower-cased email. Max 254 chars (RFC 5321). */
export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .max(254)
  .pipe(z.email({ error: 'Enter a valid email address' }));

export const otpCodeSchema = z
  .string()
  .trim()
  .regex(new RegExp(`^\\d{${AUTH_RULES.OTP_LENGTH}}$`), {
    error: `Enter the ${AUTH_RULES.OTP_LENGTH}-digit code`,
  });

const deviceFields = {
  /** Shown in "signed-in devices", e.g. "Chrome on Windows" or "Pixel 8". */
  deviceName: z.string().trim().min(1).max(100).optional(),
  platform: z.enum(CLIENT_PLATFORMS).default('WEB'),
};

export const otpRequestSchema = z.object({ email: emailSchema });
export type OtpRequestInput = z.input<typeof otpRequestSchema>;

export const otpVerifySchema = z.object({
  email: emailSchema,
  code: otpCodeSchema,
  ...deviceFields,
});
export type OtpVerifyInput = z.input<typeof otpVerifySchema>;

/** Rules for a NEW password. Sign-in only checks it is non-empty, so old passwords keep working. */
export const newPasswordSchema = z
  .string()
  .min(AUTH_RULES.PASSWORD_MIN_LENGTH, {
    error: `Use at least ${AUTH_RULES.PASSWORD_MIN_LENGTH} characters`,
  })
  .max(AUTH_RULES.PASSWORD_MAX_LENGTH, {
    error: `Use at most ${AUTH_RULES.PASSWORD_MAX_LENGTH} characters`,
  })
  .refine((value) => /[A-Za-z]/.test(value) && /\d/.test(value), {
    error: 'Include at least one letter and one number',
  });

export const passwordLoginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, { error: 'Enter your password' }).max(AUTH_RULES.PASSWORD_MAX_LENGTH),
  ...deviceFields,
});
export type PasswordLoginInput = z.input<typeof passwordLoginSchema>;

export const setPasswordSchema = z.object({
  /** Required when the account already has a password. */
  currentPassword: z.string().max(AUTH_RULES.PASSWORD_MAX_LENGTH).optional(),
  newPassword: newPasswordSchema,
});
export type SetPasswordInput = z.input<typeof setPasswordSchema>;

export const googleSignInSchema = z.object({
  /** Google ID token (JWT) from Google Identity Services (web) or Credential Manager (Android). */
  idToken: z.string().min(20).max(4096),
  ...deviceFields,
});
export type GoogleSignInInput = z.input<typeof googleSignInSchema>;

export const refreshTokenSchema = z.object({
  refreshToken: z.string().min(20).max(200),
});
export type RefreshTokenInput = z.input<typeof refreshTokenSchema>;

/* ---------- responses ---------- */

export const otpRequestResultSchema = z.object({
  /** Seconds until the code expires. */
  expiresInSeconds: z.int(),
  /** Seconds before another code may be requested. */
  resendAfterSeconds: z.int(),
});
export type OtpRequestResult = z.output<typeof otpRequestResultSchema>;

export const companySummarySchema = z.object({
  id: z.string(),
  name: z.string(),
  slug: z.string(),
  logo: z.string().nullable(),
  isVerified: z.boolean(),
});

/** The signed-in user (`GET /auth/me`). Includes the user's own contact details only. */
export const meSchema = z.object({
  id: z.string(),
  name: z.string().nullable(),
  email: z.string(),
  emailVerified: z.boolean(),
  phone: z.string().nullable(),
  image: z.string().nullable(),
  role: z.enum(USER_ROLES),
  company: companySummarySchema.nullable(),
  /** False until name and mobile are set: clients then ask for them. */
  profileComplete: z.boolean(),
  /** True when a password is set, so the account can sign in with it as well as with a code. */
  hasPassword: z.boolean(),
  /** Smart TeleCRM team role when the person is an active team member, else null. */
  crmRole: z.enum(['SALES_MANAGER', 'TELECALLER', 'VIEWER']).nullable(),
  createdAt: z.iso.datetime(),
});
export type Me = z.output<typeof meSchema>;

export const authSessionSchema = z.object({
  accessToken: z.string(),
  accessTokenExpiresAt: z.iso.datetime(),
  refreshToken: z.string(),
  refreshTokenExpiresAt: z.iso.datetime(),
  /** True when this sign-in created the account. */
  isNewUser: z.boolean(),
  user: meSchema,
});
export type AuthSession = z.output<typeof authSessionSchema>;

export const tokenPairSchema = authSessionSchema.omit({ isNewUser: true, user: true });
export type TokenPair = z.output<typeof tokenPairSchema>;

/** Claims inside the access token (ADR-0004). */
export interface AccessTokenClaims {
  sub: string;
  role: (typeof USER_ROLES)[number];
  companyId: string | null;
  iat?: number;
  exp?: number;
}
