import { z } from 'zod';

/** Thrown at startup when the environment is invalid. Apps print it and exit non-zero. */
export class EnvValidationError extends Error {
  override readonly name = 'EnvValidationError';
}

/**
 * Validate `source` (usually `process.env`) against a Zod schema and fail fast.
 * The message lists every invalid variable but never echoes values (they may be secrets).
 */
export function parseEnv<S extends z.ZodType>(
  schema: S,
  source: Record<string, string | undefined>,
  appName: string,
): z.output<S> {
  const result = schema.safeParse(source);
  if (!result.success) {
    throw new EnvValidationError(
      `[${appName}] Invalid environment configuration:\n${z.prettifyError(result.error)}`,
    );
  }
  return result.data;
}

/**
 * Load `.env` from the working directory outside production (Node >= 21.7 built-in).
 * Variables already present in the real environment win.
 */
export function loadDotEnv(file = '.env'): void {
  if (process.env.NODE_ENV === 'production') return;
  try {
    process.loadEnvFile(file);
  } catch {
    // No .env file: rely on the real environment.
  }
}
