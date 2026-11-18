export type DisputeState =
  | 'FILED'
  | 'EVIDENCE_COLLECTION'
  | 'AI_TRIAGE'
  | 'AWAITING_REVIEW'
  | 'RESPONDED'
  | 'ACCEPTED_LIABILITY'
  | 'WON'
  | 'LOST'
  | 'EXPIRED';

export type DocumentType =
  'RECEIPT' | 'TRACKING' | 'TERMS_OF_SERVICE' | 'MERCHANT_REBUTTAL' | 'CARDHOLDER_STATEMENT';

export interface DisputeCase {
  readonly id: string;
  readonly tenantId: string;
  readonly externalReference: string;
  readonly cardNetwork: string;
  readonly reasonCode: string;
  readonly amountCents: number;
  readonly currency: string;
  readonly merchantName: string;
  readonly cardholderClaim: string;
  readonly state: DisputeState;
  readonly responseDeadline: string;
  readonly createdAt: string;
}

export interface CreateDisputeRequest {
  readonly externalReference: string;
  readonly cardNetwork: string;
  readonly reasonCode: string;
  readonly amountCents: number;
  readonly currency: string;
  readonly merchantName: string;
  readonly cardholderClaim: string;
}

export interface TenantSession {
  readonly tenantId: string;
  readonly tenantName: string;
  readonly analystEmail: string;
  readonly role: string;
}

export interface CaseOutboxEvent {
  readonly eventId: string;
  readonly tenantId: string;
  readonly caseId: string;
  readonly eventType: string;
  readonly topic: string;
  readonly payloadJson: string;
  readonly status: string;
  readonly createdAt: string;
}

export interface EvidenceDocument {
  readonly id: string;
  readonly tenantId: string;
  readonly caseId: string;
  readonly documentType: DocumentType;
  readonly fileName: string;
  readonly objectKey: string;
  readonly redactedText: string;
  readonly maskedPanCount: number;
  readonly piiRedactedCount: number;
  readonly extractedFields: Readonly<Record<string, string>>;
  readonly createdAt: string;
}

export interface TimelineEvent {
  readonly eventId: string;
  readonly tenantId: string;
  readonly caseId: string;
  readonly topic: string;
  readonly summary: string;
  readonly payloadJson: string;
  readonly occurredAt: string;
  readonly ingestedAt: string;
}

export interface DeadLetterMessage {
  readonly dlqId: string;
  readonly tenantId: string;
  readonly consumerGroup: string;
  readonly originalTopic: string;
  readonly dlqTopic: string;
  readonly eventId: string;
  readonly payloadJson: string;
  readonly failureReason: string;
  readonly failedAt: string;
  readonly replayCount: number;
  readonly lastReplayedAt: string | null;
}
