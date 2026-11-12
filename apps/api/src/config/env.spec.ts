import { EnvValidationError } from '@digimart/shared';
import { testEnvSource } from '../testing/env.fixture';
import { loadApiEnv } from './env';

const valid = { ...testEnvSource };

describe('loadApiEnv', () => {
  it('applies defaults for local development', () => {
    const env = loadApiEnv({ ...valid });
    expect(env).toMatchObject({
      NODE_ENV: 'development',
      APP_ENV: 'development',
      PORT: 4000,
      CORS_ORIGINS: [],
      SWAGGER_ENABLED: true,
      BODY_LIMIT: '1mb',
    });
  });

  it('requires the database and redis URLs', () => {
    expect(() => loadApiEnv({})).toThrow(EnvValidationError);
  });

  it('requires an explicit CORS allow-list outside development', () => {
    expect(() => loadApiEnv({ ...valid, APP_ENV: 'staging' })).toThrow(/CORS_ORIGINS/);
    const env = loadApiEnv({
      ...valid,
      APP_ENV: 'staging',
      CORS_ORIGINS: 'https://staging.digimart360.com',
    });
    expect(env.CORS_ORIGINS).toEqual(['https://staging.digimart360.com']);
  });

  it('rejects wildcard origins', () => {
    expect(() => loadApiEnv({ ...valid, CORS_ORIGINS: '*' })).toThrow(/wildcard/);
  });

  it('rejects development placeholder secrets outside development', () => {
    expect(() =>
      loadApiEnv({
        ...valid,
        APP_ENV: 'production',
        CORS_ORIGINS: 'https://digimart360.com',
        JWT_ACCESS_SECRET: 'dev-only-access-secret-change-me-0123456789abcdef',
      }),
    ).toThrow(/JWT_ACCESS_SECRET/);
  });

  it('requires secrets of at least 32 characters', () => {
    expect(() => loadApiEnv({ ...valid, OTP_HMAC_SECRET: 'short' })).toThrow(/OTP_HMAC_SECRET/);
  });
});
