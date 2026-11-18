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
