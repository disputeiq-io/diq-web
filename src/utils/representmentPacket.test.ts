import { describe, expect, it } from 'vitest';

import type {
  AgentTriageResult,
  AnalystFeedbackRecord,
  DisputeCase,
  EvidenceDocument,
} from '../types/dispute';
import { buildNetworkRepresentmentJson, buildRepresentmentPdfBytes } from './representmentPacket';

function makeDispute(overrides: Partial<DisputeCase> = {}): DisputeCase {
  return {
    id: 'a1000001-0000-4000-8000-000000000001',
    tenantId: '11111111-1111-1111-1111-111111111111',
    externalReference: 'NET-ALPHA-9042',
    cardNetwork: 'CARDNET_SYNTH',
    reasonCode: '10.4-CARD-ABSENT-FRAUD',
    amountCents: 48500,
    currency: 'USD',
    merchantName: 'CloudScale Hosting Co',
    cardholderClaim:
      'Card 4111-1111-1111-1111 charged without authorization; contact alice@example.com.',
    state: 'AWAITING_REVIEW',
    responseDeadline: '2026-12-02T00:00:00Z',
    createdAt: '2026-11-18T08:15:00Z',
    ...overrides,
  };
}

function makeRecommendation(): AgentTriageResult {
  return {
    recommendationId: 'rec-alpha-9042',
    tenantId: '11111111-1111-1111-1111-111111111111',
    caseId: 'a1000001-0000-4000-8000-000000000001',
    reasonCode: '10.4-CARD-ABSENT-FRAUD',
    decision: 'RECOMMEND_REPRESENTMENT',
    confidenceScore: 0.94,
    groundednessScore: 1.0,
    citationPrecision: 1.0,
    promptVersion: 'triage-v1',
    evidenceGaps: [],
    representmentDraft:
      'Representment under [RULE-CN-10.4-CE30] for card 4111111111111111 and phone (415) 555-0199.',
    citations: [
      {
        ruleCode: 'RULE-CN-10.4-CE30',
        title: 'Reason Code 10.4 — Compelling Evidence 3.0',
        snippet: 'Two prior undisputed transactions matched device fingerprint dfp_99281a.',
      },
    ],
    stepTraces: [],
    createdAt: '2026-11-18T08:21:30Z',
  };
}

function makeEvidenceDocs(): readonly EvidenceDocument[] {
  return [
    {
      id: 'doc-1',
      tenantId: '11111111-1111-1111-1111-111111111111',
      caseId: 'a1000001-0000-4000-8000-000000000001',
      documentType: 'RECEIPT',
      fileName: 'receipt.txt',
      objectKey: 'tenants/1/cases/1/receipt.txt',
      redactedText: 'Merchant: CloudScale | Card: 5500-0000-0000-0004 | Order: ORD-9042',
      maskedPanCount: 1,
      piiRedactedCount: 0,
      extractedFields: { orderId: 'ORD-9042' },
      createdAt: '2026-11-18T08:20:00Z',
    },
  ];
}

function makeFeedback(): AnalystFeedbackRecord {
  return {
    reviewId: 'rev-1',
    caseId: 'a1000001-0000-4000-8000-000000000001',
    recommendationId: 'rec-alpha-9042',
    action: 'EDITED_BY_ANALYST',
    targetState: 'RESPONDED',
    originalDraft: 'Original draft',
    finalDraft: 'Final reviewed draft',
    wasEdited: true,
    charDelta: 6,
    reviewerId: 'lead@issuer-alpha.example',
    submittedAt: '2026-11-18T09:00:00Z',
  };
}

function decodeAscii(bytes: Uint8Array): string {
  return new TextDecoder('latin1').decode(bytes);
}

function assertValidPdfStructure(bytes: Uint8Array): void {
  const text = decodeAscii(bytes);
  expect(text.startsWith('%PDF-1.4\n')).toBe(true);
  expect(text.trimEnd().endsWith('%%EOF')).toBe(true);

  const startXrefMatch = /startxref\r?\n(\d+)\r?\n%%EOF/.exec(text);
  expect(startXrefMatch).not.toBeNull();
  const xrefOffset = Number.parseInt(startXrefMatch?.[1] ?? '-1', 10);
  expect(xrefOffset).toBeGreaterThan(0);
  expect(text.slice(xrefOffset, xrefOffset + 4)).toBe('xref');

  const xrefSection = text.slice(xrefOffset);
  const countMatch = /^xref\r?\n0 (\d+)\r?\n/.exec(xrefSection);
  expect(countMatch).not.toBeNull();
  const totalEntries = Number.parseInt(countMatch?.[1] ?? '0', 10);
  expect(totalEntries).toBeGreaterThanOrEqual(5);

  const entryRegex = /^(\d{10}) (\d{5}) ([fn]) \r?\n/gm;
  const xrefBodyStart = xrefSection.indexOf('\n') + 1;
  const xrefSecondLineStart = xrefSection.indexOf('\n', xrefBodyStart) + 1;
  const entriesText = xrefSection.slice(xrefSecondLineStart, xrefSection.indexOf('trailer'));

  const entries: { offset: number; gen: number; status: string }[] = [];
  let match: RegExpExecArray | null;
  while ((match = entryRegex.exec(entriesText)) !== null) {
    entries.push({
      offset: Number.parseInt(match[1] ?? '0', 10),
      gen: Number.parseInt(match[2] ?? '0', 10),
      status: match[3] ?? '',
    });
  }
  expect(entries).toHaveLength(totalEntries);
  expect(entries[0]).toEqual({ offset: 0, gen: 65535, status: 'f' });

  for (let i = 1; i < entries.length; i += 1) {
    const entry = entries[i];
    expect(entry).toBeDefined();
    expect(entry?.status).toBe('n');
    const objHeader = `${String(i)} 0 obj`;
    expect(text.slice(entry?.offset, (entry?.offset ?? 0) + objHeader.length)).toBe(objHeader);
  }
}

describe('representmentPacket', () => {
  it('builds synthetic cardnet-packet-1.0 JSON with zero raw PANs or PII leaks', () => {
    const dispute = makeDispute();
    const rec = makeRecommendation();
    const packet = buildNetworkRepresentmentJson({
      dispute,
      recommendation: rec,
      draftText: rec.representmentDraft,
      evidenceDocs: makeEvidenceDocs(),
      analystFeedback: makeFeedback(),
      generatedAt: '2026-12-08T12:00:00Z',
    });

    expect(packet.schemaVersion).toBe('cardnet-packet-1.0');
    expect(packet.generatedAt).toBe('2026-12-08T12:00:00Z');
    expect(packet.case.externalReference).toBe('NET-ALPHA-9042');
    expect(packet.citations).toHaveLength(1);
    expect(packet.evidenceArtifacts).toHaveLength(1);

    const serialized = JSON.stringify(packet);
    const forbiddenBrandPattern = new RegExp(['v' + 'isa', 'v' + 'rol'].join('|'), 'i');
    expect(serialized).not.toMatch(forbiddenBrandPattern);
    expect(serialized).not.toContain('4111-1111-1111-1111');
    expect(serialized).not.toContain('4111111111111111');
    expect(serialized).not.toContain('5500-0000-0000-0004');
    expect(serialized).not.toContain('alice@example.com');
    expect(serialized).not.toContain('lead@issuer-alpha.example');
    expect(serialized).not.toContain('(415) 555-0199');
    expect(serialized).toContain('****-****-****-1111');
    expect(serialized).toContain('****-****-****-0004');
    expect(serialized).toContain('[REDACTED_EMAIL]');
    expect(serialized).toContain('[REDACTED_PHONE]');
  });

  it('builds a valid multi-object PDF 1.4 Uint8Array with exact xref offsets and zero raw PANs', () => {
    const dispute = makeDispute();
    const rec = makeRecommendation();
    const bytes = buildRepresentmentPdfBytes({
      dispute,
      recommendation: rec,
      draftText: rec.representmentDraft,
      evidenceDocs: makeEvidenceDocs(),
      analystFeedback: makeFeedback(),
      generatedAt: '2026-12-08T12:00:00Z',
    });

    expect(bytes).toBeInstanceOf(Uint8Array);
    assertValidPdfStructure(bytes);

    const text = decodeAscii(bytes);
    expect(text).toContain('NET-ALPHA-9042');
    expect(text).toContain('RULE-CN-10.4-CE30');
    const forbiddenBrandPattern = new RegExp(['v' + 'isa', 'v' + 'rol'].join('|'), 'i');
    expect(text).not.toMatch(forbiddenBrandPattern);
    expect(text).toContain('****-****-****-1111');
    expect(text).toContain('****-****-****-0004');
    expect(text).not.toContain('4111-1111-1111-1111');
    expect(text).not.toContain('4111111111111111');
    expect(text).not.toContain('5500-0000-0000-0004');
    expect(text).not.toContain('alice@example.com');
    expect(text).not.toContain('lead@issuer-alpha.example');
  });

  it('paginates long representment packets cleanly while preserving valid xref offsets', () => {
    const dispute = makeDispute();
    const rec = makeRecommendation();
    const longDraft = Array.from(
      { length: 75 },
      (_, idx) => `Paragraph ${String(idx + 1)}: Evidence verified for 4111-1111-1111-1111.`,
    ).join('\n');

    const bytes = buildRepresentmentPdfBytes({
      dispute,
      recommendation: rec,
      draftText: longDraft,
      evidenceDocs: makeEvidenceDocs(),
      generatedAt: '2026-12-08T12:00:00Z',
    });

    assertValidPdfStructure(bytes);
    const text = decodeAscii(bytes);
    expect(text).toContain('/Count 2');
    expect(text).not.toContain('4111-1111-1111-1111');
    expect(text).toContain('****-****-****-1111');
  });
});
