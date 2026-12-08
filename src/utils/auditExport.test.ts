import { describe, expect, it } from 'vitest';

import type { DisputeCase } from '../types/dispute';
import { buildAuditCsv, buildAuditJson } from './auditExport';

const SAMPLE_DISPUTES: readonly DisputeCase[] = [
  {
    id: 'case-1',
    tenantId: '11111111-1111-1111-1111-111111111111',
    externalReference: 'NET-ALPHA-9042',
    cardNetwork: 'CARDNET_SYNTH',
    reasonCode: '10.4-CARD-ABSENT-FRAUD',
    amountCents: 48500,
    currency: 'USD',
    merchantName: 'CloudScale, "Enterprise" Co',
    cardholderClaim: 'Unauthorized charge; line 1\nline 2',
    state: 'AWAITING_REVIEW',
    responseDeadline: '2026-12-02T00:00:00Z',
    createdAt: '2026-11-18T08:15:00Z',
  },
];

describe('auditExport', () => {
  it('formats RFC-4180 CSV with escaped quotes, commas, and newlines', () => {
    const csv = buildAuditCsv(SAMPLE_DISPUTES);
    const lines = csv.split('\n');
    expect(lines[0]).toBe(
      'id,externalReference,tenantId,cardNetwork,reasonCode,amountCents,currency,merchantName,state,responseDeadline,createdAt,cardholderClaim',
    );
    expect(csv).toContain('"CloudScale, ""Enterprise"" Co"');
    expect(csv).toContain('"Unauthorized charge; line 1\nline 2"');
  });

  it('builds structured audit JSON payload with tenant metadata and exported cases', () => {
    const json = buildAuditJson(
      SAMPLE_DISPUTES,
      '11111111-1111-1111-1111-111111111111',
      'Issuer Alpha',
      '2026-12-08T12:00:00Z',
    );
    const parsed = JSON.parse(json) as {
      exportedAt: string;
      tenantId: string;
      tenantName: string;
      count: number;
      cases: readonly DisputeCase[];
    };
    expect(parsed.exportedAt).toBe('2026-12-08T12:00:00Z');
    expect(parsed.tenantId).toBe('11111111-1111-1111-1111-111111111111');
    expect(parsed.tenantName).toBe('Issuer Alpha');
    expect(parsed.count).toBe(1);
    expect(parsed.cases[0]?.externalReference).toBe('NET-ALPHA-9042');
  });
});
