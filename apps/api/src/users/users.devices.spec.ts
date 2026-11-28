import { MAX_DEVICES_PER_USER } from '@digimart/shared';
import { type PrismaService } from '../prisma/prisma.service';
import { UsersService } from './users.service';

const token = 'ExponentPushToken[aaaaaaaaaaaa]';

function setup(surplus: { id: string }[] = []) {
  const deviceToken = {
    upsert: jest.fn().mockResolvedValue({}),
    findMany: jest.fn().mockResolvedValue(surplus),
    deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
  };
  const service = new UsersService({ deviceToken } as unknown as PrismaService);
  return { service, deviceToken };
}

describe('UsersService devices', () => {
  it('moves a token to the signed-in account', async () => {
    const { service, deviceToken } = setup();
    await service.registerDevice('u2', { token, platform: 'IOS' });
    expect(deviceToken.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { token },
        create: { userId: 'u2', token, platform: 'IOS' },
        update: expect.objectContaining({ userId: 'u2', platform: 'IOS' }) as unknown,
      }),
    );
    expect(deviceToken.deleteMany).not.toHaveBeenCalled();
  });

  it('drops the least recently seen devices beyond the cap', async () => {
    const { service, deviceToken } = setup([{ id: 'old1' }, { id: 'old2' }]);
    await service.registerDevice('u1', { token, platform: 'ANDROID' });
    expect(deviceToken.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ skip: MAX_DEVICES_PER_USER, orderBy: { lastSeenAt: 'desc' } }),
    );
    expect(deviceToken.deleteMany).toHaveBeenCalledWith({
      where: { id: { in: ['old1', 'old2'] } },
    });
  });

  it('only removes the callers own token', async () => {
    const { service, deviceToken } = setup();
    await service.removeDevice('u1', token);
    expect(deviceToken.deleteMany).toHaveBeenCalledWith({ where: { userId: 'u1', token } });
  });
});
