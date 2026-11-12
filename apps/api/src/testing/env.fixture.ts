/** Minimal valid API environment for unit tests. */
export const testEnvSource = {
  DATABASE_URL: 'postgresql://digimart:digimart@localhost:5432/digimart',
  REDIS_URL: 'redis://localhost:6379/0',
  JWT_ACCESS_SECRET: 'unit-test-access-secret-0123456789abcdefghijkl',
  OTP_HMAC_SECRET: 'unit-test-otp-hmac-secret-0123456789abcdefghijk',
};
