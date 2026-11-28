import { loadWorkerEnv } from '../config/env';
import { type PrismaService } from '../prisma/prisma.service';
import { PushService } from './push.service';

const baseEnv = {
  REDIS_URL: 'redis://localhost:6379',
  SMTP_URL: 'smtp://localhost:1025',
  DATABASE_URL: 'postgresql://u:p@localhost:5432/db',
};

const devices = [
  { id: 'd1', token: 'ExponentPushToken[aaaaaaaaaaaa]' },
  { id: 'd2', token: 'ExponentPushToken[bbbbbbbbbbbb]' },
];

function setup(pushEnabled = true, rows = devices) {
  const prisma = {
    deviceToken: {
      findMany: jest.fn().mockResolvedValue(rows),
      deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
    },
  };
  const service = new PushService(
    loadWorkerEnv({ ...baseEnv, PUSH_ENABLED: pushEnabled ? 'true' : 'false' }),
    prisma as unknown as PrismaService,
  );
  return { service, prisma };
}

const payload = { title: 'New enquiry', body: 'Need 50 kg', link: '/messages/t1' };

describe('PushService', () => {
  const realFetch = global.fetch;
  afterEach(() => {
    global.fetch = realFetch;
  });

  it('sends one message per device and counts the accepted ones', async () => {
    const fetchMock = jest.fn().mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({ data: [{ status: 'ok' }, { status: 'ok' }] }),
    });
    global.fetch = fetchMock;
    const { service } = setup();
    expect(await service.send('u1', payload)).toBe(2);
    const body = JSON.parse((fetchMock.mock.calls[0] as [string, { body: string }])[1].body) as {
      to: string;
      data: { link: string };
    }[];
    expect(body.map((m) => m.to)).toEqual(devices.map((d) => d.token));
    expect(body[0]?.data.link).toBe('/messages/t1');
  });

  it('removes devices Expo reports as unregistered', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: () =>
        Promise.resolve({
          data: [{ status: 'ok' }, { status: 'error', details: { error: 'DeviceNotRegistered' } }],
        }),
    });
    const { service, prisma } = setup();
    expect(await service.send('u1', payload)).toBe(1);
    expect(prisma.deviceToken.deleteMany).toHaveBeenCalledWith({ where: { id: { in: ['d2'] } } });
  });

  it('never throws when the push service is down', async () => {
    global.fetch = jest.fn().mockRejectedValue(new Error('network'));
    const { service } = setup();
    await expect(service.send('u1', payload)).resolves.toBe(0);
  });

  it('does nothing when push is off or the user has no devices', async () => {
    const fetchMock = jest.fn();
    global.fetch = fetchMock;
    expect(await setup(false).service.send('u1', payload)).toBe(0);
    expect(await setup(true, []).service.send('u1', payload)).toBe(0);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
