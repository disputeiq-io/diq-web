import { describe, expect, it } from 'vitest';

import { computeSlaStatus } from './slaStatus';

describe('computeSlaStatus', () => {
  const refNow = Date.parse('2026-12-01T00:00:00Z');

  it('returns Closed status for resolved or responded terminal/post-review states', () => {
    for (const state of ['WON', 'LOST', 'ACCEPTED_LIABILITY', 'RESPONDED'] as const) {
      expect(computeSlaStatus('2026-11-20T00:00:00Z', state, refNow)).toEqual({
        symbol: '✓',
        label: 'Closed',
        tone: 'closed',
      });
    }
  });

  it('returns Expired when state is EXPIRED or deadline has passed', () => {
    expect(computeSlaStatus('2026-12-10T00:00:00Z', 'EXPIRED', refNow)).toEqual({
      symbol: '!',
      label: 'Expired',
      tone: 'expired',
    });
    expect(computeSlaStatus('2026-11-30T23:59:00Z', 'FILED', refNow)).toEqual({
      symbol: '!',
      label: 'Expired',
      tone: 'expired',
    });
    expect(computeSlaStatus('2026-12-01T00:00:00Z', 'FILED', refNow)).toEqual({
      symbol: '!',
      label: 'Expired',
      tone: 'expired',
    });
  });

  it('returns < 24h critical badge when deadline is under 24 hours away', () => {
    expect(computeSlaStatus('2026-12-01T12:00:00Z', 'AWAITING_REVIEW', refNow)).toEqual({
      symbol: '▲',
      label: '< 24h',
      tone: 'critical',
    });
  });

  it('returns < 72h warning badge when deadline is between 24h and 72h away', () => {
    expect(computeSlaStatus('2026-12-02T12:00:00Z', 'AI_TRIAGE', refNow)).toEqual({
      symbol: '◆',
      label: '< 72h',
      tone: 'warning',
    });
  });

  it('returns On Track when deadline is 72h or more in the future', () => {
    expect(computeSlaStatus('2026-12-04T00:00:00Z', 'EVIDENCE_COLLECTION', refNow)).toEqual({
      symbol: '●',
      label: 'On Track',
      tone: 'ok',
    });
  });
});
