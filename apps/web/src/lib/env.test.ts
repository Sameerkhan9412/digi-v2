import { parseEnv } from '@digimart/shared';
import { describe, expect, it } from 'vitest';
import { webServerEnvSchema } from './env';

describe('webServerEnvSchema', () => {
  it('accepts a complete local configuration', () => {
    const env = parseEnv(
      webServerEnvSchema,
      {
        API_URL: 'http://localhost:4000',
        NEXT_PUBLIC_SITE_URL: 'http://localhost:3000',
        NEXT_PUBLIC_API_URL: 'http://localhost:4000',
      },
      'web',
    );
    expect(env.APP_ENV).toBe('development');
  });

  it('fails fast on a missing API_URL', () => {
    expect(() =>
      parseEnv(
        webServerEnvSchema,
        { NEXT_PUBLIC_SITE_URL: 'http://localhost:3000', NEXT_PUBLIC_API_URL: 'http://x' },
        'web',
      ),
    ).toThrow(/API_URL/);
  });
});
