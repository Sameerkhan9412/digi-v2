import { describe, expect, it } from 'vitest';
import { pickAssignee } from './crm-work';

const at = (hours: number) => new Date(Date.UTC(2026, 11, 1, hours));

describe('pickAssignee', () => {
  it('gives nobody when no telecaller is available', () => {
    expect(pickAssignee([], 'WORKLOAD')).toBeNull();
  });
  it('workload mode picks the telecaller with the fewest open leads', () => {
    const picked = pickAssignee(
      [
        { userId: 'a', open: 9, lastAssignedAt: at(1) },
        { userId: 'b', open: 2, lastAssignedAt: at(5) },
        { userId: 'c', open: 4, lastAssignedAt: null },
      ],
      'WORKLOAD',
    );
    expect(picked).toBe('b');
  });
  it('round robin picks the telecaller who waited longest, whatever their load', () => {
    const picked = pickAssignee(
      [
        { userId: 'a', open: 1, lastAssignedAt: at(9) },
        { userId: 'b', open: 30, lastAssignedAt: at(2) },
        { userId: 'c', open: 5, lastAssignedAt: at(6) },
      ],
      'ROUND_ROBIN',
    );
    expect(picked).toBe('b');
  });
  it('treats a telecaller who was never assigned as first in line and breaks ties by id', () => {
    expect(
      pickAssignee(
        [
          { userId: 'b', open: 0, lastAssignedAt: null },
          { userId: 'a', open: 0, lastAssignedAt: null },
        ],
        'ROUND_ROBIN',
      ),
    ).toBe('a');
  });
});
