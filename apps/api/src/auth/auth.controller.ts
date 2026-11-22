import { Body, Controller, Get, HttpCode, HttpStatus, Post, Put } from '@nestjs/common';
import {
  authSessionSchema,
  googleSignInSchema,
  meSchema,
  type Me,
  otpRequestResultSchema,
  otpRequestSchema,
  otpVerifySchema,
  passwordLoginSchema,
  setPasswordSchema,
  refreshTokenSchema,
  tokenPairSchema,
  type AuthSession,
  type OtpRequestResult,
  type TokenPair,
} from '@digimart/shared';
import { ApiBearerAuth, ApiNoContentResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { type z } from 'zod';
import { ApiErrorResponses } from '../common/swagger/api-envelope.decorator';
import { ApiOkEnvelope, ApiZodBody } from '../common/zod/zod-openapi';
import { ZodValidationPipe } from '../common/zod/zod-validation.pipe';
import { AuthService } from './auth.service';
import { type AuthUser, type ClientContext } from './auth.types';
import { Client, CurrentUser, Public } from './decorators';

const STRICT = { default: { limit: 5, ttl: 60_000 } };
const MODERATE = { default: { limit: 20, ttl: 60_000 } };

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Public()
  @Post('otp/request')
  @HttpCode(HttpStatus.ACCEPTED)
  @Throttle(STRICT)
  @ApiOperation({
    operationId: 'requestOtp',
    summary: 'Email a 6-digit sign-in code',
    description:
      'Sign-up and sign-in are the same flow. The code is valid for 10 minutes. Limits: 1 code per 60 s and 5 per hour per email.',
  })
  @ApiZodBody('OtpRequestInput', otpRequestSchema)
  @ApiOkEnvelope({ name: 'OtpRequestResult', schema: otpRequestResultSchema }, { status: 202 })
  @ApiErrorResponses(
    { status: 400, description: 'VALIDATION_FAILED' },
    {
      status: 429,
      description:
        'OTP_RESEND_TOO_SOON / OTP_HOURLY_LIMIT / RATE_LIMITED (details[0].retryAfterSeconds)',
    },
    { status: 503, description: 'SERVICE_UNAVAILABLE: email could not be queued' },
  )
  requestOtp(
    @Body(new ZodValidationPipe(otpRequestSchema)) body: z.output<typeof otpRequestSchema>,
    @Client() client: ClientContext,
  ): Promise<OtpRequestResult> {
    return this.auth.requestOtp(body.email, client);
  }

  @Public()
  @Post('otp/verify')
  @HttpCode(HttpStatus.OK)
  @Throttle(MODERATE)
  @ApiOperation({
    operationId: 'verifyOtp',
    summary: 'Verify the code and sign in',
    description:
      'Creates the account on first use (role BUYER) and returns an access + refresh token pair.',
  })
  @ApiZodBody('OtpVerifyInput', otpVerifySchema)
  @ApiOkEnvelope({ name: 'AuthSession', schema: authSessionSchema })
  @ApiErrorResponses(
    {
      status: 400,
      description: 'VALIDATION_FAILED / OTP_INVALID (details[0].attemptsRemaining) / OTP_EXPIRED',
    },
    { status: 403, description: 'ACCOUNT_BLOCKED' },
    { status: 429, description: 'OTP_TOO_MANY_ATTEMPTS / RATE_LIMITED' },
  )
  verifyOtp(
    @Body(new ZodValidationPipe(otpVerifySchema)) body: z.output<typeof otpVerifySchema>,
    @Client() client: ClientContext,
  ): Promise<AuthSession> {
    return this.auth.verifyOtp(body.email, body.code, {
      ...client,
      deviceName: body.deviceName ?? null,
      platform: body.platform,
    });
  }

  @Public()
  @Post('password/login')
  @HttpCode(HttpStatus.OK)
  @Throttle(STRICT)
  @ApiOperation({
    operationId: 'signInWithPassword',
    summary: 'Sign in with email and password',
    description:
      'Only for accounts that have set a password (see PUT /auth/password). After 5 wrong passwords in a row password sign-in pauses for 15 minutes; the email code still works.',
  })
  @ApiZodBody('PasswordLoginInput', passwordLoginSchema)
  @ApiOkEnvelope({ name: 'AuthSession', schema: authSessionSchema })
  @ApiErrorResponses(
    { status: 400, description: 'VALIDATION_FAILED' },
    { status: 401, description: 'INVALID_CREDENTIALS' },
    { status: 403, description: 'ACCOUNT_BLOCKED' },
    {
      status: 429,
      description: 'PASSWORD_LOGIN_LOCKED (details[0].retryAfterSeconds) / RATE_LIMITED',
    },
  )
  passwordLogin(
    @Body(new ZodValidationPipe(passwordLoginSchema)) body: z.output<typeof passwordLoginSchema>,
    @Client() client: ClientContext,
  ): Promise<AuthSession> {
    return this.auth.signInWithPassword(body.email, body.password, {
      ...client,
      deviceName: body.deviceName ?? null,
      platform: body.platform,
    });
  }

  @Put('password')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Throttle(STRICT)
  @ApiBearerAuth('accessToken')
  @ApiOperation({
    operationId: 'setPassword',
    summary: 'Set or change your password',
    description:
      'If the account has no password yet, just send newPassword. If it has one, currentPassword is required.',
  })
  @ApiZodBody('SetPasswordInput', setPasswordSchema)
  @ApiNoContentResponse({ description: 'Password saved' })
  @ApiErrorResponses(
    {
      status: 400,
      description: 'VALIDATION_FAILED / INVALID_CREDENTIALS (current password wrong)',
    },
    { status: 401, description: 'UNAUTHENTICATED / ACCESS_TOKEN_EXPIRED' },
  )
  async setPassword(
    @Body(new ZodValidationPipe(setPasswordSchema)) body: z.output<typeof setPasswordSchema>,
    @CurrentUser() user: AuthUser,
  ): Promise<void> {
    await this.auth.setPassword(user.id, body);
  }

  @Public()
  @Post('google')
  @HttpCode(HttpStatus.OK)
  @Throttle(MODERATE)
  @ApiOperation({
    operationId: 'signInWithGoogle',
    summary: 'Sign in with a Google ID token',
    description:
      'Send the ID token from Google Identity Services (web) or Credential Manager (Android). Accounts are linked by verified email.',
  })
  @ApiZodBody('GoogleSignInInput', googleSignInSchema)
  @ApiOkEnvelope({ name: 'AuthSession', schema: authSessionSchema })
  @ApiErrorResponses(
    { status: 401, description: 'GOOGLE_TOKEN_INVALID / GOOGLE_EMAIL_UNVERIFIED' },
    { status: 403, description: 'ACCOUNT_BLOCKED' },
    { status: 503, description: 'GOOGLE_SIGN_IN_UNAVAILABLE' },
  )
  google(
    @Body(new ZodValidationPipe(googleSignInSchema)) body: z.output<typeof googleSignInSchema>,
    @Client() client: ClientContext,
  ): Promise<AuthSession> {
    return this.auth.signInWithGoogle(body.idToken, {
      ...client,
      deviceName: body.deviceName ?? null,
      platform: body.platform,
    });
  }

  @Public()
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @ApiOperation({
    operationId: 'refreshTokens',
    summary: 'Rotate the refresh token and get a new access token',
    description:
      'The presented refresh token is revoked and replaced. Re-using a rotated token revokes that device’s session (REFRESH_TOKEN_REUSED); within 30 s it returns REFRESH_TOKEN_ALREADY_ROTATED instead.',
  })
  @ApiZodBody('RefreshTokenInput', refreshTokenSchema)
  @ApiOkEnvelope({ name: 'TokenPair', schema: tokenPairSchema })
  @ApiErrorResponses(
    {
      status: 401,
      description: 'REFRESH_TOKEN_INVALID / REFRESH_TOKEN_REUSED / REFRESH_TOKEN_ALREADY_ROTATED',
    },
    { status: 403, description: 'ACCOUNT_BLOCKED' },
  )
  refresh(
    @Body(new ZodValidationPipe(refreshTokenSchema)) body: z.output<typeof refreshTokenSchema>,
    @Client() client: ClientContext,
  ): Promise<TokenPair> {
    return this.auth.refresh(body.refreshToken, client);
  }

  @Public()
  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    operationId: 'logout',
    summary: 'Sign out this device',
    description: 'Revokes the refresh token’s session. Idempotent.',
  })
  @ApiZodBody('LogoutInput', refreshTokenSchema)
  @ApiNoContentResponse({ description: 'Signed out' })
  async logout(
    @Body(new ZodValidationPipe(refreshTokenSchema)) body: z.output<typeof refreshTokenSchema>,
  ): Promise<void> {
    await this.auth.logout(body.refreshToken);
  }

  @Post('logout-all')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiBearerAuth('accessToken')
  @ApiOperation({ operationId: 'logoutAll', summary: 'Sign out of all devices' })
  @ApiNoContentResponse({ description: 'All sessions revoked' })
  @ApiErrorResponses({ status: 401, description: 'UNAUTHENTICATED / ACCESS_TOKEN_EXPIRED' })
  async logoutAll(@CurrentUser() user: AuthUser): Promise<void> {
    await this.auth.logoutAll(user.id);
  }

  @Get('me')
  @ApiBearerAuth('accessToken')
  @ApiOperation({ operationId: 'getMe', summary: 'The signed-in user' })
  @ApiOkEnvelope({ name: 'Me', schema: meSchema })
  @ApiErrorResponses({
    status: 401,
    description: 'UNAUTHENTICATED / ACCESS_TOKEN_EXPIRED / ACCESS_TOKEN_INVALID',
  })
  me(@CurrentUser() user: AuthUser): Promise<Me> {
    return this.auth.me(user.id);
  }
}
