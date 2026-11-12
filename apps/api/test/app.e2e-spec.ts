import { type NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { createTestApp } from './utils';

describe('API platform (e2e)', () => {
  let app: NestExpressApplication;

  beforeAll(async () => {
    ({ app } = await createTestApp());
  });

  afterAll(async () => {
    await app.close();
  });

  it('GET /health returns the success envelope and a request id', async () => {
    const res = await request(app.getHttpServer()).get('/health').expect(200);
    expect(res.body).toMatchObject({ data: { status: 'ok', service: 'api' }, meta: {} });
    expect(res.headers['x-request-id']).toEqual(expect.any(String));
  });

  it('GET /ready reports PostgreSQL and Redis as up', async () => {
    const res = await request(app.getHttpServer()).get('/ready').expect(200);
    expect(res.body.data.status).toBe('ok');
    expect(res.body.data.checks).toEqual([
      { name: 'database', status: 'up', latencyMs: expect.any(Number) },
      { name: 'redis', status: 'up', latencyMs: expect.any(Number) },
    ]);
  });

  it('unknown routes return the error envelope with the caller request id', async () => {
    const requestId = 'test-request-0001';
    const res = await request(app.getHttpServer())
      .get('/api/v1/does-not-exist')
      .set('x-request-id', requestId)
      .expect(404);
    expect(res.body).toEqual({
      error: { code: 'ROUTE_NOT_FOUND', message: expect.any(String) },
      requestId,
    });
    expect(res.headers['x-request-id']).toBe(requestId);
  });

  it('rejects oversized JSON bodies with PAYLOAD_TOO_LARGE', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/anything')
      .set('content-type', 'application/json')
      .send(JSON.stringify({ blob: 'x'.repeat(2 * 1024 * 1024) }))
      .expect(413);
    expect(res.body.error.code).toBe('PAYLOAD_TOO_LARGE');
  });

  it('rejects malformed JSON with INVALID_JSON', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/anything')
      .set('content-type', 'application/json')
      .send('{"broken":')
      .expect(400);
    expect(res.body.error.code).toBe('INVALID_JSON');
  });

  it('sets security headers and honours the CORS allow-list', async () => {
    const allowed = await request(app.getHttpServer())
      .get('/health')
      .set('origin', 'http://localhost:3000');
    expect(allowed.headers['access-control-allow-origin']).toBe('http://localhost:3000');
    expect(allowed.headers['x-content-type-options']).toBe('nosniff');
    expect(allowed.headers['x-powered-by']).toBeUndefined();

    const blocked = await request(app.getHttpServer())
      .get('/health')
      .set('origin', 'https://evil.example');
    expect(blocked.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('serves the OpenAPI spec at /api/docs-json', async () => {
    const res = await request(app.getHttpServer()).get('/api/docs-json').expect(200);
    const spec = res.body as { paths: Record<string, unknown> };
    expect(Object.keys(spec.paths)).toEqual(expect.arrayContaining(['/health', '/ready']));
  });
});
