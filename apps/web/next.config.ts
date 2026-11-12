import path from 'node:path';
import { withSentryConfig } from '@sentry/nextjs/config';
import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // Self-contained server bundle for the Docker image (infra/docker/web.Dockerfile).
  output: 'standalone',
  // Trace files from the monorepo root so workspace packages end up in the bundle.
  outputFileTracingRoot: path.join(__dirname, '../..'),
  poweredByHeader: false,
  // Seller sites are served on *.localhost in development (ADR-0017).
  allowedDevOrigins: ['*.localhost'],
  reactStrictMode: true,
  // Linting runs as its own Turborepo task (pnpm lint), not inside next build.
  eslint: { ignoreDuringBuilds: true },
  images: {
    remotePatterns: [{ protocol: 'https', hostname: 'res.cloudinary.com' }],
  },
};

/**
 * Sentry (ADR-0013). Source maps are uploaded only when SENTRY_AUTH_TOKEN, SENTRY_ORG and
 * SENTRY_PROJECT are present at build time (CI); otherwise the build is unchanged.
 */
const uploadSourceMaps = Boolean(
  process.env.SENTRY_AUTH_TOKEN && process.env.SENTRY_ORG && process.env.SENTRY_PROJECT,
);

export default withSentryConfig(nextConfig, {
  org: process.env.SENTRY_ORG,
  project: process.env.SENTRY_PROJECT,
  authToken: process.env.SENTRY_AUTH_TOKEN,
  silent: !process.env.CI,
  telemetry: false,
  sourcemaps: { disable: !uploadSourceMaps },
});
