import type { DocumentType, EvidenceDocument } from '../types/dispute';

export interface EvidenceChecklistRequirement {
  readonly id: string;
  readonly label: string;
  readonly requiredTypes: readonly DocumentType[];
}

export interface EvidenceChecklistItem extends EvidenceChecklistRequirement {
  readonly satisfied: boolean;
}

export interface EvidenceChecklistSummary {
  readonly reasonCode: string;
  readonly ruleTitle: string;
  readonly items: readonly EvidenceChecklistItem[];
  readonly completedCount: number;
  readonly totalCount: number;
  readonly isComplete: boolean;
}

interface ChecklistProfile {
  readonly prefix: string;
  readonly ruleTitle: string;
  readonly requirements: readonly EvidenceChecklistRequirement[];
}

const CHECKLIST_PROFILES: readonly ChecklistProfile[] = [
  {
    prefix: '10.4',
    ruleTitle: '10.4 Compelling Evidence 3.0 Checklist',
    requirements: [
      {
        id: '10.4-receipt',
        label: 'Itemized order receipt / invoice',
        requiredTypes: ['RECEIPT'],
      },
      {
        id: '10.4-ce30',
        label: 'CE 3.0 device / IP telemetry & 2 prior undisputed txns',
        requiredTypes: ['TERMS_OF_SERVICE', 'MERCHANT_REBUTTAL'],
      },
    ],
  },
  {
    prefix: '13.1',
    ruleTitle: '13.1 Merchandise Not Received Checklist',
    requirements: [
      {
        id: '13.1-receipt',
        label: 'Order invoice & billing address match',
        requiredTypes: ['RECEIPT'],
      },
      {
        id: '13.1-pod',
        label: 'Signed carrier Proof of Delivery (POD)',
        requiredTypes: ['TRACKING'],
      },
    ],
  },
  {
    prefix: '12.6',
    ruleTitle: '12.6 Duplicate Processing Checklist',
    requirements: [
      {
        id: '12.6-statement',
        label: 'Settlement log / cardholder statement',
        requiredTypes: ['CARDHOLDER_STATEMENT'],
      },
      {
        id: '12.6-rebuttal',
        label: 'Distinct itemized invoices or credit rebuttal',
        requiredTypes: ['RECEIPT', 'MERCHANT_REBUTTAL'],
      },
    ],
  },
  {
    prefix: '13.7',
    ruleTitle: '13.7 Cancelled Recurring Checklist',
    requirements: [
      {
        id: '13.7-tos',
        label: 'Accepted cancellation terms & renewal disclosure',
        requiredTypes: ['TERMS_OF_SERVICE'],
      },
      {
        id: '13.7-usage',
        label: 'Post-charge service usage or rebuttal log',
        requiredTypes: ['MERCHANT_REBUTTAL', 'RECEIPT'],
      },
    ],
  },
];

const DEFAULT_PROFILE: ChecklistProfile = {
  prefix: 'DEFAULT',
  ruleTitle: 'Standard Representment Evidence Checklist',
  requirements: [
    {
      id: 'default-receipt',
      label: 'Primary transaction / return receipt',
      requiredTypes: ['RECEIPT'],
    },
    {
      id: 'default-supporting',
      label: 'Supporting rebuttal, tracking, or statement proof',
      requiredTypes: ['MERCHANT_REBUTTAL', 'TRACKING', 'CARDHOLDER_STATEMENT', 'TERMS_OF_SERVICE'],
    },
  ],
};

export function evaluateEvidenceChecklist(
  reasonCode: string,
  evidenceDocs: readonly EvidenceDocument[],
): EvidenceChecklistSummary {
  const normalized = reasonCode.trim().toUpperCase();
  const profile =
    CHECKLIST_PROFILES.find((entry) => normalized.startsWith(entry.prefix)) ?? DEFAULT_PROFILE;

  const attachedTypes = new Set(evidenceDocs.map((doc) => doc.documentType));
  const items: readonly EvidenceChecklistItem[] = profile.requirements.map((req) => ({
    ...req,
    satisfied: req.requiredTypes.some((type) => attachedTypes.has(type)),
  }));
  const completedCount = items.filter((item) => item.satisfied).length;

  return {
    reasonCode,
    ruleTitle: profile.ruleTitle,
    items,
    completedCount,
    totalCount: items.length,
    isComplete: completedCount === items.length,
  };
}
