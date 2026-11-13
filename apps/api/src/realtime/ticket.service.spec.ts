import { REALTIME } from '@digimart/shared';
import { type AuthUser } from '../auth/auth.types';
import { type RedisService } from '../redis/redis.service';
import { TicketService } from './ticket.service';

const user: AuthUser = { id: 'u1', role: 'SELLER', companyId: 'c1' };

function setup(failing = false) {
  const store = new Map<string, { value: string; ttl: number }>();
  const client = {
    set: jest.fn((key: string, value: string, _ex: string, ttl: number) => {
      if (failing) return Promise.reject(new Error('redis down'));
      store.set(key, { value, ttl });
      return Promise.resolve('OK');
    }),
    getdel: jest.fn((key: string) => {
      const entry = store.get(key);
      store.delete(key);
      return Promise.resolve(entry?.value ?? null);
    }),
  };
  return { service: new TicketService({ client } as unknown as RedisService), client, store };
}

describe('TicketService', () => {
  it('issues a short-lived ticket and stores only its hash', async () => {
    const { service, client, store } = setup();
    const issued = await service.issue(user);
    expect(issued.expiresIn).toBe(REALTIME.TICKET_TTL_SECONDS);
    expect(issued.ticket.length).toBeGreaterThanOrEqual(16);
    expect(client.set.mock.calls[0]?.[3]).toBe(REALTIME.TICKET_TTL_SECONDS);
    expect([...store.keys()].some((key) => key.includes(issued.ticket))).toBe(false);
  });

  it('redeems a ticket once', async () => {
    const { service } = setup();
    const { ticket } = await service.issue(user);
    expect(await service.redeem(ticket)).toEqual(user);
    expect(await service.redeem(ticket)).toBeNull();
  });

  it('does not redeem an unknown ticket', async () => {
    expect(await setup().service.redeem('nope')).toBeNull();
  });

  it('reports Redis being down as unavailable, not as a server error', async () => {
    await expect(setup(true).service.issue(user)).rejects.toMatchObject({
      code: 'REALTIME_UNAVAILABLE',
      status: 503,
    });
  });
});
