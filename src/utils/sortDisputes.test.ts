import { describe, expect, it } from 'vitest';

import type { DisputeCase } from '../types/dispute';
import { sortDisputes } from './sortDisputes';

function makeCase(id: string, amountCents: number, responseDeadline: string): DisputeCase {
  return {
    id,
    tenantId: '11111111-1111-1111-1111-111111111111',
    externalReference: id.toUpperCase(),
    cardNetwork: 'CARDNET_SYNTH',
    reasonCode: '10.4-CARD-ABSENT-FRAUD',
    amountCents,
    currency: 'USD',
    merchantName: 'Merchant',
    cardholderClaim: 'Claim',
    state: 'FILED',
    responseDeadline,
    createdAt: '2026-11-29T00:00:00Z',
  };
}

describe('sortDisputes', () => {
  const cases = [
    makeCase('c-mid', 50000, '2026-12-05T00:00:00Z'),
    makeCase('c-high', 90000, '2026-12-02T00:00:00Z'),
    makeCase('c-low', 10000, '2026-12-10T00:00:00Z'),
  ];

  it('preserves input order when sortMode is none', () => {
    expect(sortDisputes(cases, 'none').map((c) => c.id)).toEqual(['c-mid', 'c-high', 'c-low']);
  });

  it('sorts by amount ascending and descending without mutating input', () => {
    expect(sortDisputes(cases, 'amount-asc').map((c) => c.id)).toEqual([
      'c-low',
      'c-mid',
      'c-high',
    ]);
    expect(sortDisputes(cases, 'amount-desc').map((c) => c.id)).toEqual([
      'c-high',
      'c-mid',
      'c-low',
    ]);
    expect(cases.map((c) => c.id)).toEqual(['c-mid', 'c-high', 'c-low']);
  });

  it('sorts by deadline ascending and descending', () => {
    expect(sortDisputes(cases, 'deadline-asc').map((c) => c.id)).toEqual([
      'c-high',
      'c-mid',
      'c-low',
    ]);
    expect(sortDisputes(cases, 'deadline-desc').map((c) => c.id)).toEqual([
      'c-low',
      'c-mid',
      'c-high',
    ]);
  });
});
