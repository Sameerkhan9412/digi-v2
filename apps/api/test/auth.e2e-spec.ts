import { Controller, Get } from '@nestjs/common';
import { AUTH_RULES } from '@digimart/shared';
import request from 'supertest';
import { type AuthUser } from '../src/auth/auth.types';
import { CurrentUser, Public, Roles } from '../src/auth/decorators';
import { CategoriesService } from '../src/catalog/categories.service';
import { createTestApp, FakeGoogleVerifier, resetDatabase, type TestContext } from './utils';

/** Test-only routes to exercise the role guard. */
@Controller('e2e-roles')
class RolesProbeController {
  @Get('admin')
  @Roles('ADMIN')
  admin(@CurrentUser() user: AuthUser) {
    return { id: user.id };
  }

  @Get('seller')
  @Roles('SELLER')
  seller(@CurrentUser() user: AuthUser) {
    return { id: user.id, companyId: user.companyId };
  }

  @Get('public')
  @Public()
  viewer(@CurrentUser() user: AuthUser | undefined) {
    return { signedIn: Boolean(user) };
  }
}

interface Session {
  accessToken: string;
  refreshToken: string;
  isNewUser: boolean;
  user: {
    id: string;
    email: string;
    role: string;
    profileComplete: boolean;
    emailVerified: boolean;
    hasPassword: boolean;
  };
}

describe('Auth (e2e)', () => {
  let ctx: TestContext;
  const http = () => request(ctx.app.getHttpServer());

  async function signIn(email: string, extra: Record<string, unknown> = {}): Promise<Session> {
    await http().post('/api/v1/auth/otp/request').send({ email }).expect(202);
    const code = ctx.mail.lastCodeFor(email.trim().toLowerCase());
    const res = await http()
      .post('/api/v1/auth/otp/verify')
      .send({ email, code, ...extra })
      .expect(200);
    return (res.body as { data: Session }).data;
  }

  /** Lets a test request another code without waiting 60 s. */
  async function ageOtps(seconds: number): Promise<void> {
    await ctx.prisma.$executeRawUnsafe(
      `UPDATE "EmailOtp" SET "createdAt" = "createdAt" - interval '${seconds} seconds'`,
    );
  }

  beforeAll(async () => {
    ctx = await createTestApp([RolesProbeController]);
  });

  beforeEach(async () => {
    await resetDatabase(ctx.prisma);
    ctx.mail.sent.length = 0;
  });

  afterAll(async () => {
    await ctx.app.close();
  });

  describe('email OTP', () => {
    it('signs up a new user as BUYER and returns a token pair', async () => {
      const session = await signIn('  Priya.Sharma@Buyer.Example ');
      expect(session.isNewUser).toBe(true);
      expect(session.user).toMatchObject({
        email: 'priya.sharma@buyer.example',
        role: 'BUYER',
        emailVerified: true,
        profileComplete: false,
        crmRole: null,
      });
      expect(session.accessToken.split('.')).toHaveLength(3);
      expect(session.refreshToken.length).toBeGreaterThanOrEqual(40);

      const stored = await ctx.prisma.emailOtp.findFirstOrThrow({
        select: { codeHash: true, usedAt: true },
      });
      expect(stored.usedAt).not.toBeNull();
      expect(stored.codeHash).not.toContain(ctx.mail.sent[0]?.code);
    });

    it('signs in an existing user without creating a duplicate', async () => {
      await signIn('arjun@buyer.example');
      await ageOtps(61);
      const second = await signIn('arjun@buyer.example');
      expect(second.isNewUser).toBe(false);
      expect(await ctx.prisma.user.count()).toBe(1);
    });

    it('validates input with field-level details', async () => {
      const res = await http().post('/api/v1/auth/otp/request').send({ email: 'nope' }).expect(400);
      expect(res.body.error.code).toBe('VALIDATION_FAILED');
      expect(res.body.error.details[0]).toMatchObject({ path: 'email' });
    });

    it('limits resends to one per 60 seconds', async () => {
      await http().post('/api/v1/auth/otp/request').send({ email: 'a@buyer.example' }).expect(202);
      const res = await http()
        .post('/api/v1/auth/otp/request')
        .send({ email: 'a@buyer.example' })
        .expect(429);
      expect(res.body.error.code).toBe('OTP_RESEND_TOO_SOON');
      expect(res.body.error.details[0].retryAfterSeconds).toBeGreaterThan(0);
    });

    it('limits codes to 5 per email per hour', async () => {
      for (let i = 0; i < AUTH_RULES.OTP_MAX_PER_HOUR; i += 1) {
        await http()
          .post('/api/v1/auth/otp/request')
          .send({ email: 'b@buyer.example' })
          .expect(202);
        await ageOtps(61);
      }
      const res = await http()
        .post('/api/v1/auth/otp/request')
        .send({ email: 'b@buyer.example' })
        .expect(429);
      expect(res.body.error.code).toBe('OTP_HOURLY_LIMIT');
    });

    it('counts wrong attempts and locks the code after 5', async () => {
      const email = 'c@buyer.example';
      await http().post('/api/v1/auth/otp/request').send({ email }).expect(202);
      const code = ctx.mail.lastCodeFor(email);
      const wrong = code === '999999' ? '000000' : '999999';

      const first = await http()
        .post('/api/v1/auth/otp/verify')
        .send({ email, code: wrong })
        .expect(400);
      expect(first.body.error).toMatchObject({
        code: 'OTP_INVALID',
        details: [{ attemptsRemaining: 4 }],
      });
      for (let i = 2; i < AUTH_RULES.OTP_MAX_ATTEMPTS; i += 1) {
        await http().post('/api/v1/auth/otp/verify').send({ email, code: wrong }).expect(400);
      }
      const locked = await http()
        .post('/api/v1/auth/otp/verify')
        .send({ email, code: wrong })
        .expect(429);
      expect(locked.body.error.code).toBe('OTP_TOO_MANY_ATTEMPTS');
      await http().post('/api/v1/auth/otp/verify').send({ email, code }).expect(429);
    });

    it('rejects expired codes', async () => {
      const email = 'd@buyer.example';
      await http().post('/api/v1/auth/otp/request').send({ email }).expect(202);
      await ctx.prisma.emailOtp.updateMany({ data: { expiresAt: new Date(Date.now() - 1000) } });
      const res = await http()
        .post('/api/v1/auth/otp/verify')
        .send({ email, code: ctx.mail.lastCodeFor(email) })
        .expect(400);
      expect(res.body.error.code).toBe('OTP_EXPIRED');
    });

    it('refuses blocked accounts', async () => {
      await ctx.prisma.user.create({ data: { email: 'blocked@buyer.example', isBlocked: true } });
      await http()
        .post('/api/v1/auth/otp/request')
        .send({ email: 'blocked@buyer.example' })
        .expect(202);
      const res = await http()
        .post('/api/v1/auth/otp/verify')
        .send({
          email: 'blocked@buyer.example',
          code: ctx.mail.lastCodeFor('blocked@buyer.example'),
        })
        .expect(403);
      expect(res.body.error.code).toBe('ACCOUNT_BLOCKED');
    });
  });

  describe('password sign-in', () => {
    const PASSWORD = 'Spice-Route-42';

    async function withPassword(email: string): Promise<Session> {
      const session = await signIn(email);
      await http()
        .put('/api/v1/auth/password')
        .set('Authorization', `Bearer ${session.accessToken}`)
        .send({ newPassword: PASSWORD })
        .expect(204);
      return session;
    }

    const login = (email: string, password: string) =>
      http().post('/api/v1/auth/password/login').send({ email, password });

    it('lets a user set a password after an email-code sign-in, then sign in with it', async () => {
      const first = await signIn('priya.sharma@buyer.example');
      expect(first.user.hasPassword).toBe(false);
      await withPasswordFor(first);
      const res = await login('Priya.Sharma@Buyer.Example', PASSWORD).expect(200);
      const data = (res.body as { data: Session & { user: { hasPassword: boolean } } }).data;
      expect(data.user.email).toBe('priya.sharma@buyer.example');
      expect(data.user.hasPassword).toBe(true);
      expect(data.accessToken).toBeTruthy();
      await http()
        .get('/api/v1/auth/me')
        .set('Authorization', `Bearer ${data.accessToken}`)
        .expect(200);
    });

    async function withPasswordFor(session: Session): Promise<void> {
      await http()
        .put('/api/v1/auth/password')
        .set('Authorization', `Bearer ${session.accessToken}`)
        .send({ newPassword: PASSWORD })
        .expect(204);
    }

    it('gives the same answer for a wrong password, an unknown email and a code-only account', async () => {
      await withPassword('priya.sharma@buyer.example');
      await signIn('codeonly@buyer.example');
      const codes: string[] = [];
      for (const [email, password] of [
        ['priya.sharma@buyer.example', 'wrong-Password-1'],
        ['nobody@buyer.example', PASSWORD],
        ['codeonly@buyer.example', PASSWORD],
      ] as const) {
        const res = await login(email, password).expect(401);
        const body = res.body as { error: { code: string; message: string } };
        codes.push(`${body.error.code}|${body.error.message}`);
      }
      expect(new Set(codes).size).toBe(1);
      expect(codes[0]).toContain('INVALID_CREDENTIALS');
    });

    it('pauses password sign-in after 5 wrong passwords but email codes still work', async () => {
      await withPassword('priya.sharma@buyer.example');
      for (let i = 0; i < AUTH_RULES.PASSWORD_MAX_FAILURES; i += 1) {
        await login('priya.sharma@buyer.example', 'wrong-Password-1').expect(401);
      }
      const locked = await login('priya.sharma@buyer.example', PASSWORD).expect(429);
      const body = locked.body as {
        error: { code: string; details: { retryAfterSeconds: number }[] };
      };
      expect(body.error.code).toBe('PASSWORD_LOGIN_LOCKED');
      expect(body.error.details[0]?.retryAfterSeconds).toBeGreaterThan(0);

      await ageOtps(120);
      await signIn('priya.sharma@buyer.example');

      await ctx.prisma.user.update({
        where: { email: 'priya.sharma@buyer.example' },
        data: { lockedUntil: new Date(Date.now() - 1000) },
      });
      await login('priya.sharma@buyer.example', PASSWORD).expect(200);
    });

    it('requires the current password to change it, and never stores plain text', async () => {
      const session = await withPassword('priya.sharma@buyer.example');
      const auth = { Authorization: `Bearer ${session.accessToken}` };
      await http()
        .put('/api/v1/auth/password')
        .set(auth)
        .send({ newPassword: 'Another-Pass-9' })
        .expect(400);
      await http()
        .put('/api/v1/auth/password')
        .set(auth)
        .send({ currentPassword: 'wrong-Password-1', newPassword: 'Another-Pass-9' })
        .expect(400);
      await http()
        .put('/api/v1/auth/password')
        .set(auth)
        .send({ currentPassword: PASSWORD, newPassword: 'Another-Pass-9' })
        .expect(204);
      await login('priya.sharma@buyer.example', PASSWORD).expect(401);
      await login('priya.sharma@buyer.example', 'Another-Pass-9').expect(200);

      const row = await ctx.prisma.user.findUniqueOrThrow({
        where: { email: 'priya.sharma@buyer.example' },
        select: { passwordHash: true },
      });
      expect(row.passwordHash).toMatch(/^scrypt\$/);
      expect(row.passwordHash).not.toContain('Another-Pass-9');
    });

    it('rejects weak new passwords and unauthenticated changes', async () => {
      const session = await signIn('priya.sharma@buyer.example');
      const auth = { Authorization: `Bearer ${session.accessToken}` };
      await http()
        .put('/api/v1/auth/password')
        .set(auth)
        .send({ newPassword: 'short1' })
        .expect(400);
      await http()
        .put('/api/v1/auth/password')
        .set(auth)
        .send({ newPassword: 'onlyletterspassword' })
        .expect(400);
      await http().put('/api/v1/auth/password').send({ newPassword: PASSWORD }).expect(401);
    });

    it('refuses blocked accounts', async () => {
      await withPassword('priya.sharma@buyer.example');
      await ctx.prisma.user.update({
        where: { email: 'priya.sharma@buyer.example' },
        data: { isBlocked: true },
      });
      const res = await login('priya.sharma@buyer.example', PASSWORD).expect(403);
      expect((res.body as { error: { code: string } }).error.code).toBe('ACCOUNT_BLOCKED');
    });
  });

  describe('Google sign-in', () => {
    it('creates a verified user and links the Google account', async () => {
      const idToken = FakeGoogleVerifier.token({
        sub: 'g-123',
        email: 'neha@buyer.example',
        name: 'Neha Iyer',
      });
      const res = await http()
        .post('/api/v1/auth/google')
        .send({ idToken, platform: 'ANDROID' })
        .expect(200);
      expect(res.body.data).toMatchObject({
        isNewUser: true,
        user: { email: 'neha@buyer.example', name: 'Neha Iyer', emailVerified: true },
      });
      const account = await ctx.prisma.oAuthAccount.findFirstOrThrow();
      expect(account).toMatchObject({ provider: 'GOOGLE', providerAccountId: 'g-123' });
      const token = await ctx.prisma.refreshToken.findFirstOrThrow();
      expect(token.platform).toBe('ANDROID');
    });

    it('links to an existing email-OTP account by verified email', async () => {
      const otpSession = await signIn('rohit@buyer.example');
      const idToken = FakeGoogleVerifier.token({
        sub: 'g-456',
        email: 'rohit@buyer.example',
        name: 'Rohit Verma',
      });
      const res = await http().post('/api/v1/auth/google').send({ idToken }).expect(200);
      expect(res.body.data.isNewUser).toBe(false);
      expect(res.body.data.user.id).toBe(otpSession.user.id);
      expect(res.body.data.user.name).toBe('Rohit Verma'); // filled because it was empty
    });

    it('signs in by Google id even if the Google email changed', async () => {
      const first = await http()
        .post('/api/v1/auth/google')
        .send({ idToken: FakeGoogleVerifier.token({ sub: 'g-789', email: 'old@buyer.example' }) })
        .expect(200);
      const second = await http()
        .post('/api/v1/auth/google')
        .send({ idToken: FakeGoogleVerifier.token({ sub: 'g-789', email: 'new@buyer.example' }) })
        .expect(200);
      expect(second.body.data.user.id).toBe(first.body.data.user.id);
    });

    it('rejects unverified Google emails and invalid tokens', async () => {
      const unverified = FakeGoogleVerifier.token({
        sub: 'g-1',
        email: 'x@buyer.example',
        emailVerified: false,
      });
      const res = await http()
        .post('/api/v1/auth/google')
        .send({ idToken: unverified })
        .expect(401);
      expect(res.body.error.code).toBe('GOOGLE_EMAIL_UNVERIFIED');

      const bad = await http()
        .post('/api/v1/auth/google')
        .send({ idToken: 'x'.repeat(40) })
        .expect(401);
      expect(bad.body.error.code).toBe('GOOGLE_TOKEN_INVALID');
    });
  });

  describe('tokens', () => {
    it('authorises /auth/me with the access token', async () => {
      const session = await signIn('me@buyer.example');
      const res = await http()
        .get('/api/v1/auth/me')
        .set('authorization', `Bearer ${session.accessToken}`)
        .expect(200);
      expect(res.body.data).toMatchObject({
        id: session.user.id,
        email: 'me@buyer.example',
        company: null,
      });
    });

    it('requires authentication by default with stable codes', async () => {
      const missing = await http().get('/api/v1/auth/me').expect(401);
      expect(missing.body.error.code).toBe('UNAUTHENTICATED');
      const invalid = await http()
        .get('/api/v1/auth/me')
        .set('authorization', 'Bearer not.a.jwt')
        .expect(401);
      expect(invalid.body.error.code).toBe('ACCESS_TOKEN_INVALID');
    });

    it('rotates refresh tokens and detects reuse', async () => {
      const session = await signIn('rotate@buyer.example');

      const rotated = await http()
        .post('/api/v1/auth/refresh')
        .send({ refreshToken: session.refreshToken })
        .expect(200);
      const next = rotated.body.data as { accessToken: string; refreshToken: string };
      expect(next.refreshToken).not.toBe(session.refreshToken);
      await http()
        .get('/api/v1/auth/me')
        .set('authorization', `Bearer ${next.accessToken}`)
        .expect(200);

      // Immediate replay (parallel tab): soft failure, session kept.
      const race = await http()
        .post('/api/v1/auth/refresh')
        .send({ refreshToken: session.refreshToken })
        .expect(401);
      expect(race.body.error.code).toBe('REFRESH_TOKEN_ALREADY_ROTATED');

      // Replay after the grace window: theft assumed, the whole device session is revoked.
      await ctx.prisma.refreshToken.updateMany({
        where: { revokedReason: 'rotated' },
        data: {
          revokedAt: new Date(Date.now() - (AUTH_RULES.REFRESH_REUSE_GRACE_SECONDS + 5) * 1000),
        },
      });
      const reuse = await http()
        .post('/api/v1/auth/refresh')
        .send({ refreshToken: session.refreshToken })
        .expect(401);
      expect(reuse.body.error.code).toBe('REFRESH_TOKEN_REUSED');
      const after = await http()
        .post('/api/v1/auth/refresh')
        .send({ refreshToken: next.refreshToken })
        .expect(401);
      expect(after.body.error.code).toBe('REFRESH_TOKEN_INVALID');
    });

    it('logout revokes only this device; logout-all revokes every device', async () => {
      const web = await signIn('multi@buyer.example');
      await ageOtps(61);
      const android = await signIn('multi@buyer.example', {
        platform: 'ANDROID',
        deviceName: 'Pixel 8',
      });
      await ageOtps(61);
      const tablet = await signIn('multi@buyer.example', {
        platform: 'ANDROID',
        deviceName: 'Tab S9',
      });

      await http().post('/api/v1/auth/logout').send({ refreshToken: web.refreshToken }).expect(204);
      await http()
        .post('/api/v1/auth/refresh')
        .send({ refreshToken: web.refreshToken })
        .expect(401);
      await http()
        .post('/api/v1/auth/refresh')
        .send({ refreshToken: android.refreshToken })
        .expect(200);

      await http()
        .post('/api/v1/auth/logout-all')
        .set('authorization', `Bearer ${tablet.accessToken}`)
        .expect(204);
      const res = await http()
        .post('/api/v1/auth/refresh')
        .send({ refreshToken: tablet.refreshToken })
        .expect(401);
      expect(res.body.error.code).toBe('REFRESH_TOKEN_INVALID');
    });

    it('blocking a user stops refresh', async () => {
      const session = await signIn('soon-blocked@buyer.example');
      await ctx.prisma.user.update({ where: { id: session.user.id }, data: { isBlocked: true } });
      const res = await http()
        .post('/api/v1/auth/refresh')
        .send({ refreshToken: session.refreshToken })
        .expect(403);
      expect(res.body.error.code).toBe('ACCOUNT_BLOCKED');
    });
  });

  describe('roles', () => {
    it('enforces @Roles and puts companyId in the token', async () => {
      const buyer = await signIn('buyer@buyer.example');
      await http()
        .get('/api/v1/e2e-roles/admin')
        .set('authorization', `Bearer ${buyer.accessToken}`)
        .expect(403);
      await http()
        .get('/api/v1/e2e-roles/seller')
        .set('authorization', `Bearer ${buyer.accessToken}`)
        .expect(403);

      const seller = await ctx.prisma.user.create({
        data: { email: 'owner@acme.example', role: 'SELLER', emailVerified: new Date() },
      });
      const company = await ctx.prisma.company.create({
        data: {
          ownerId: seller.id,
          name: 'Acme Industries',
          slug: 'acme-industries',
          businessType: 'MANUFACTURER',
          city: 'Pune',
          state: 'Maharashtra',
        },
      });
      const sellerSession = await signIn('owner@acme.example');
      const res = await http()
        .get('/api/v1/e2e-roles/seller')
        .set('authorization', `Bearer ${sellerSession.accessToken}`)
        .expect(200);
      expect(res.body.data).toEqual({ id: seller.id, companyId: company.id });

      await ctx.prisma.user.create({ data: { email: 'admin@digimart360.example', role: 'ADMIN' } });
      const admin = await signIn('admin@digimart360.example');
      await http()
        .get('/api/v1/e2e-roles/admin')
        .set('authorization', `Bearer ${admin.accessToken}`)
        .expect(200);
    });

    it('public routes see the viewer when a valid token is sent and ignore bad ones', async () => {
      const session = await signIn('viewer@buyer.example');
      const anon = await http().get('/api/v1/e2e-roles/public').expect(200);
      expect(anon.body.data.signedIn).toBe(false);
      const viewer = await http()
        .get('/api/v1/e2e-roles/public')
        .set('authorization', `Bearer ${session.accessToken}`)
        .expect(200);
      expect(viewer.body.data.signedIn).toBe(true);
      await http()
        .get('/api/v1/e2e-roles/public')
        .set('authorization', 'Bearer garbage')
        .expect(200);
    });
  });

  describe('profile', () => {
    it('updates name and normalises the mobile number', async () => {
      const session = await signIn('profile@buyer.example');
      const res = await http()
        .patch('/api/v1/users/me')
        .set('authorization', `Bearer ${session.accessToken}`)
        .send({ name: 'Fatima Khan', phone: '98765 43210' })
        .expect(200);
      expect(res.body.data).toMatchObject({
        name: 'Fatima Khan',
        phone: '+919876543210',
        profileComplete: true,
      });

      const bad = await http()
        .patch('/api/v1/users/me')
        .set('authorization', `Bearer ${session.accessToken}`)
        .send({ phone: '12345' })
        .expect(400);
      expect(bad.body.error.details[0].path).toBe('phone');
    });
  });

  describe('categories', () => {
    it('returns the active tree publicly', async () => {
      const parent = await ctx.prisma.category.create({
        data: { name: 'Food & Agriculture', slug: 'food-and-agriculture' },
      });
      await ctx.prisma.category.create({
        data: { name: 'Spices', slug: 'spices', parentId: parent.id },
      });
      await ctx.prisma.category.create({
        data: { name: 'Hidden', slug: 'hidden', parentId: parent.id, isActive: false },
      });
      await ctx.app.get(CategoriesService).invalidate();

      const res = await http().get('/api/v1/categories').expect(200);
      expect(res.body.data).toEqual([
        expect.objectContaining({
          slug: 'food-and-agriculture',
          children: [expect.objectContaining({ slug: 'spices' })],
        }),
      ]);
    });
  });
});
