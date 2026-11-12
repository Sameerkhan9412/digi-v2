// Defaults for local runs; CI provides real values through the environment.
process.env.NODE_ENV = 'test';
process.env.LOG_LEVEL ??= 'silent';
process.env.DATABASE_URL ??= 'postgresql://digimart:digimart@localhost:5432/digimart_test';
process.env.REDIS_URL ??= 'redis://localhost:6379/1';
process.env.CORS_ORIGINS ??= 'http://localhost:3000';
process.env.SWAGGER_ENABLED ??= 'true';
process.env.JWT_ACCESS_SECRET ??= 'e2e-access-secret-0123456789abcdefghijklmnopqrstuvwxyz';
process.env.OTP_HMAC_SECRET ??= 'e2e-otp-hmac-secret-0123456789abcdefghijklmnopqrstuvwxyz';
process.env.GOOGLE_CLIENT_IDS ??= 'e2e-web-client.apps.googleusercontent.com';
process.env.RATE_LIMIT_ENABLED ??= 'false';
process.env.CLOUDINARY_CLOUD_NAME ??= 'e2e-cloud';
process.env.CLOUDINARY_API_KEY ??= 'e2e-key';
process.env.CLOUDINARY_API_SECRET ??= 'e2e-secret';
// GST invoices (ADR-0014): our GSTIN is in Karnataka (29), so Kerala buyers pay IGST.
process.env.INVOICE_LEGAL_NAME ??= 'Digimart 360 Private Limited';
process.env.INVOICE_GSTIN ??= '29AABCD1234E1Z5';
process.env.INVOICE_ADDRESS ??= '100 Feet Road, Indiranagar, Bengaluru 560038';
