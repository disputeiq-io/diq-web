import { describe, expect, it } from 'vitest';

import type { EvidenceDocument } from '../types/dispute';
import { evaluateEvidenceChecklist } from './evidenceChecklist';

function makeDoc(docType: EvidenceDocument['documentType'], id = 'doc-1'): EvidenceDocument {
  return {
    id,
    tenantId: '11111111-1111-1111-1111-111111111111',
    caseId: 'case-1',
    documentType: docType,
    fileName: `${docType.toLowerCase()}.txt`,
    objectKey: `tenants/t/cases/c/${docType.toLowerCase()}.txt`,
    redactedText: 'Redacted evidence text',
    maskedPanCount: 0,
    piiRedactedCount: 0,
    extractedFields: {},
    createdAt: '2026-12-01T00:00:00Z',
  };
}

describe('evaluateEvidenceChecklist', () => {
  it('evaluates 10.4 CE 3.0 requirements against attached evidence docs', () => {
    const partial = evaluateEvidenceChecklist('10.4-CARD-ABSENT-FRAUD', [makeDoc('RECEIPT')]);
    expect(partial.completedCount).toBe(1);
    expect(partial.totalCount).toBe(2);
    expect(partial.isComplete).toBe(false);

    const complete = evaluateEvidenceChecklist('10.4-CARD-ABSENT-FRAUD', [
      makeDoc('RECEIPT', 'd1'),
      makeDoc('TERMS_OF_SERVICE', 'd2'),
    ]);
    expect(complete.completedCount).toBe(2);
    expect(complete.totalCount).toBe(2);
    expect(complete.isComplete).toBe(true);
  });

  it('evaluates 13.1 Merchandise Not Received requirements (receipt + signed POD tracking)', () => {
    const missingPod = evaluateEvidenceChecklist('13.1-MERCHANDISE-NOT-RECEIVED', [
      makeDoc('RECEIPT'),
    ]);
    expect(missingPod.isComplete).toBe(false);
    expect(missingPod.items.some((i) => !i.satisfied && i.requiredTypes.includes('TRACKING'))).toBe(
      true,
    );

    const complete = evaluateEvidenceChecklist('13.1-MERCHANDISE-NOT-RECEIVED', [
      makeDoc('RECEIPT', 'd1'),
      makeDoc('TRACKING', 'd2'),
    ]);
    expect(complete.isComplete).toBe(true);
  });

  it('evaluates 12.6 Duplicate Processing and 13.7 Cancelled Recurring checklists', () => {
    const dup = evaluateEvidenceChecklist('12.6-DUPLICATE-PROCESSING', [
      makeDoc('CARDHOLDER_STATEMENT', 'd1'),
      makeDoc('MERCHANT_REBUTTAL', 'd2'),
    ]);
    expect(dup.isComplete).toBe(true);

    const cancel = evaluateEvidenceChecklist('13.7-CANCELLED-RECURRING', [
      makeDoc('TERMS_OF_SERVICE', 'd1'),
    ]);
    expect(cancel.completedCount).toBe(1);
    expect(cancel.isComplete).toBe(false);
  });

  it('provides a fallback checklist for other reason codes such as 13.6', () => {
    const empty = evaluateEvidenceChecklist('13.6-CREDIT-NOT-PROCESSED', []);
    expect(empty.totalCount).toBeGreaterThanOrEqual(2);
    expect(empty.completedCount).toBe(0);
    expect(empty.isComplete).toBe(false);

    const satisfied = evaluateEvidenceChecklist('13.6-CREDIT-NOT-PROCESSED', [
      makeDoc('RECEIPT', 'd1'),
      makeDoc('MERCHANT_REBUTTAL', 'd2'),
    ]);
    expect(satisfied.isComplete).toBe(true);
  });
});
