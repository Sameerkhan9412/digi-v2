import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { EnvValidationError, parseEnv } from './parse-env';
import { booleanString, commaSeparatedList, postgresUrl, redisUrl } from './schemas';

const schema = z.object({
  DATABASE_URL: postgresUrl,
  REDIS_URL: redisUrl,
  ORIGINS: commaSeparatedList.default([]),
  FLAG: booleanString.default(false),
  SECRET: z.string().min(32),
});

describe('parseEnv', () => {
  it('parses and transforms valid input', () => {
    const env = parseEnv(
      schema,
      {
        DATABASE_URL: 'postgresql://u:p@localhost:5432/db',
        REDIS_URL: 'redis://localhost:6379',
        ORIGINS: 'http://a.test, http://b.test ,',
        FLAG: 'true',
        SECRET: 'x'.repeat(32),
      },
      'test',
    );
    expect(env.ORIGINS).toEqual(['http://a.test', 'http://b.test']);
    expect(env.FLAG).toBe(true);
  });

  it('applies defaults', () => {
    const env = parseEnv(
      schema,
      {
        DATABASE_URL: 'postgres://localhost/db',
        REDIS_URL: 'rediss://cache.example.com:6380',
        SECRET: 'y'.repeat(40),
      },
      'test',
    );
    expect(env.ORIGINS).toEqual([]);
    expect(env.FLAG).toBe(false);
  });

  it('fails fast listing every invalid variable without leaking values', () => {
    const secretValue = 'too-short-secret';
    let error: unknown;
    try {
      parseEnv(
        schema,
        { DATABASE_URL: 'mysql://localhost/db', REDIS_URL: 'nope', SECRET: secretValue },
        'api',
      );
    } catch (caught) {
      error = caught;
    }
    expect(error).toBeInstanceOf(EnvValidationError);
    const message = (error as Error).message;
    expect(message).toContain('[api]');
    expect(message).toContain('DATABASE_URL');
    expect(message).toContain('REDIS_URL');
    expect(message).toContain('SECRET');
    expect(message).not.toContain(secretValue);
  });
});
