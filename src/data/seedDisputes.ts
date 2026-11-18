import type { DisputeCase, TenantSession } from '../types/dispute';

export const TENANT_SESSIONS: readonly TenantSession[] = [
  {
    tenantId: '11111111-1111-1111-1111-111111111111',
    tenantName: 'Issuer Alpha',
    analystEmail: 'analyst.alpha@issuer-alpha.example',
    role: 'DISPUTE_ANALYST',
  },
  {
    tenantId: '22222222-2222-2222-2222-222222222222',
    tenantName: 'Acquirer Beta',
    analystEmail: 'analyst.beta@acquirer-beta.example',
    role: 'DISPUTE_ANALYST',
  },
];

export const INITIAL_DISPUTES: readonly DisputeCase[] = [
  {
    id: 'a1000001-0000-4000-8000-000000000001',
    tenantId: '11111111-1111-1111-1111-111111111111',
    externalReference: 'NET-ALPHA-9042',
    cardNetwork: 'CARDNET_SYNTH',
    reasonCode: '10.4-CARD-ABSENT-FRAUD',
    amountCents: 48500,
    currency: 'USD',
    merchantName: 'CloudScale Hosting Co',
    cardholderClaim: 'Cardholder denies authorizing recurring subscription charge.',
    state: 'AWAITING_REVIEW',
    responseDeadline: '2026-12-02T00:00:00Z',
    createdAt: '2026-11-18T08:15:00Z',
  },
  {
    id: 'a1000002-0000-4000-8000-000000000002',
    tenantId: '11111111-1111-1111-1111-111111111111',
    externalReference: 'NET-ALPHA-9043',
    cardNetwork: 'CARDNET_SYNTH',
    reasonCode: '13.1-MERCHANDISE-NOT-RECEIVED',
    amountCents: 129900,
    currency: 'USD',
    merchantName: 'Nordic Electronics Retail',
    cardholderClaim: 'Order marked delivered, cardholder reports parcel never arrived.',
    state: 'FILED',
    responseDeadline: '2026-12-10T00:00:00Z',
    createdAt: '2026-11-18T09:40:00Z',
  },
  {
    id: 'b2000001-0000-4000-8000-000000000001',
    tenantId: '22222222-2222-2222-2222-222222222222',
    externalReference: 'NET-BETA-3310',
    cardNetwork: 'CARDNET_SYNTH',
    reasonCode: '12.6-DUPLICATE-PROCESSING',
    amountCents: 74250,
    currency: 'USD',
    merchantName: 'Metro Transit Pass',
    cardholderClaim: 'Single tap charged twice within two minutes at terminal 4B.',
    state: 'AI_TRIAGE',
    responseDeadline: '2026-12-05T00:00:00Z',
    createdAt: '2026-11-18T07:55:00Z',
  },
];
