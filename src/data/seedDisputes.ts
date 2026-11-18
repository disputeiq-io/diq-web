import type {
  AgentTriageResult,
  CaseOutboxEvent,
  DeadLetterMessage,
  DisputeCase,
  DisputePreset,
  EvidenceDocument,
  EvidencePreset,
  KnowledgeChunkItem,
  TenantSession,
  TimelineEvent,
} from '../types/dispute';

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
    cardholderClaim: 'Cardholder denies authorizing recurring enterprise cloud subscription.',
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
    cardholderClaim:
      'Order marked delivered, cardholder reports parcel never arrived at front door.',
    state: 'EVIDENCE_COLLECTION',
    responseDeadline: '2026-12-10T00:00:00Z',
    createdAt: '2026-11-18T09:40:00Z',
  },
  {
    id: 'a1000003-0000-4000-8000-000000000003',
    tenantId: '11111111-1111-1111-1111-111111111111',
    externalReference: 'NET-ALPHA-9044',
    cardNetwork: 'CARDNET_SYNTH',
    reasonCode: '13.7-CANCELLED-RECURRING',
    amountCents: 29900,
    currency: 'USD',
    merchantName: 'StreamLine SaaS Analytics',
    cardholderClaim: 'Subscription cancelled on Oct 14 prior to Nov 1 annual renewal billing.',
    state: 'AI_TRIAGE',
    responseDeadline: '2026-12-08T00:00:00Z',
    createdAt: '2026-11-18T10:05:00Z',
  },
  {
    id: 'a1000004-0000-4000-8000-000000000004',
    tenantId: '11111111-1111-1111-1111-111111111111',
    externalReference: 'NET-ALPHA-9045',
    cardNetwork: 'CARDNET_SYNTH',
    reasonCode: '12.6-DUPLICATE-PROCESSING',
    amountCents: 64000,
    currency: 'USD',
    merchantName: 'Grand Horizon Hotel & Suites',
    cardholderClaim: 'Check-out folio settled twice on same card terminal within 45 seconds.',
    state: 'FILED',
    responseDeadline: '2026-12-14T00:00:00Z',
    createdAt: '2026-11-18T11:20:00Z',
  },
  {
    id: 'a1000005-0000-4000-8000-000000000005',
    tenantId: '11111111-1111-1111-1111-111111111111',
    externalReference: 'NET-ALPHA-9046',
    cardNetwork: 'CARDNET_SYNTH',
    reasonCode: '13.6-CREDIT-NOT-PROCESSED',
    amountCents: 89500,
    currency: 'USD',
    merchantName: 'AeroJet Global Airlines',
    cardholderClaim:
      'Refundable business class ticket cancelled within 24h window; no credit posted.',
    state: 'RESPONDED',
    responseDeadline: '2026-11-28T00:00:00Z',
    createdAt: '2026-11-17T14:10:00Z',
  },
  {
    id: 'a1000006-0000-4000-8000-000000000006',
    tenantId: '11111111-1111-1111-1111-111111111111',
    externalReference: 'NET-ALPHA-9047',
    cardNetwork: 'CARDNET_SYNTH',
    reasonCode: '10.4-CARD-ABSENT-FRAUD',
    amountCents: 154000,
    currency: 'USD',
    merchantName: 'Apex Precision Instruments',
    cardholderClaim:
      'Cardholder disputed e-commerce purchase; 3DS2 frictionless auth + signed courier log matched.',
    state: 'WON',
    responseDeadline: '2026-11-25T00:00:00Z',
    createdAt: '2026-11-15T16:30:00Z',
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
  {
    id: 'b2000002-0000-4000-8000-000000000002',
    tenantId: '22222222-2222-2222-2222-222222222222',
    externalReference: 'NET-BETA-3311',
    cardNetwork: 'CARDNET_SYNTH',
    reasonCode: '13.1-MERCHANDISE-NOT-RECEIVED',
    amountCents: 215000,
    currency: 'USD',
    merchantName: 'Velox Freight & Logistics',
    cardholderClaim: 'Commercial pallet shipment missing 2 of 4 crates at dock receipt.',
    state: 'EVIDENCE_COLLECTION',
    responseDeadline: '2026-12-11T00:00:00Z',
    createdAt: '2026-11-18T08:45:00Z',
  },
  {
    id: 'b2000003-0000-4000-8000-000000000003',
    tenantId: '22222222-2222-2222-2222-222222222222',
    externalReference: 'NET-BETA-3312',
    cardNetwork: 'CARDNET_SYNTH',
    reasonCode: '10.4-CARD-ABSENT-FRAUD',
    amountCents: 38900,
    currency: 'USD',
    merchantName: 'Lumiere Digital Gift Cards',
    cardholderClaim: 'Account takeover purchased instant digital vouchers from unrecognized IP.',
    state: 'FILED',
    responseDeadline: '2026-12-15T00:00:00Z',
    createdAt: '2026-11-18T10:30:00Z',
  },
  {
    id: 'b2000004-0000-4000-8000-000000000004',
    tenantId: '22222222-2222-2222-2222-222222222222',
    externalReference: 'NET-BETA-3313',
    cardNetwork: 'CARDNET_SYNTH',
    reasonCode: '13.7-CANCELLED-RECURRING',
    amountCents: 19900,
    currency: 'USD',
    merchantName: 'PulseFit Membership Club',
    cardholderClaim: 'Member submitted cancellation form in portal; billed next cycle.',
    state: 'LOST',
    responseDeadline: '2026-11-22T00:00:00Z',
    createdAt: '2026-11-14T12:00:00Z',
  },
];

export const DISPUTE_FILING_PRESETS: readonly DisputePreset[] = [
  {
    id: 'preset-fraud-10-4',
    label: '10.4 Card-Absent Fraud',
    badge: '$920.00 · Cloud GPU Cluster',
    externalReferencePrefix: 'VROL-104',
    cardNetwork: 'CARDNET_SYNTH',
    reasonCode: '10.4-CARD-ABSENT-FRAUD',
    amountCents: 92000,
    merchantName: 'Nebula Compute Cloud',
    cardholderClaim:
      'Cardholder states card was in possession, denies authorizing $920.00 GPU cluster reservation from foreign IP.',
  },
  {
    id: 'preset-mnr-13-1',
    label: '13.1 Merchandise Not Received',
    badge: '$1,450.00 · Laptop Shipment',
    externalReferencePrefix: 'VROL-131',
    cardNetwork: 'CARDNET_SYNTH',
    reasonCode: '13.1-MERCHANDISE-NOT-RECEIVED',
    amountCents: 145000,
    merchantName: 'Vertex Pro Workstations',
    cardholderClaim:
      'Carrier tracking shows label created 18 days ago with no delivery scan or recipient signature.',
  },
  {
    id: 'preset-dup-12-6',
    label: '12.6 Duplicate Processing',
    badge: '$365.00 · POS Terminal Retry',
    externalReferencePrefix: 'VROL-126',
    cardNetwork: 'CARDNET_SYNTH',
    reasonCode: '12.6-DUPLICATE-PROCESSING',
    amountCents: 36500,
    merchantName: 'Harborview Seafood Grille',
    cardholderClaim:
      'POS terminal timed out on first tap and cashier swiped a second time; both authorizations settled.',
  },
  {
    id: 'preset-cancel-13-7',
    label: '13.7 Cancelled Subscription',
    badge: '$540.00 · Annual Seat Renewal',
    externalReferencePrefix: 'VROL-137',
    cardNetwork: 'CARDNET_SYNTH',
    reasonCode: '13.7-CANCELLED-RECURRING',
    amountCents: 54000,
    merchantName: 'Orion DevOps Enterprise',
    cardholderClaim:
      'Customer holds email confirmation #CANC-8821 dated 14 days prior to annual auto-renewal charge.',
  },
  {
    id: 'preset-credit-13-6',
    label: '13.6 Credit Not Processed',
    badge: '$680.00 · Returned Hardware',
    externalReferencePrefix: 'VROL-136',
    cardNetwork: 'CARDNET_SYNTH',
    reasonCode: '13.6-CREDIT-NOT-PROCESSED',
    amountCents: 68000,
    merchantName: 'Kinetix Robotics Supply',
    cardholderClaim:
      'RMA warehouse accepted returned actuator kit on Nov 02; promised refund never credited to statement.',
  },
];

export const SAMPLE_RECEIPT_TEXT = `Merchant: CloudScale Hosting Co
Order ID: ORD-2026-9042
Tracking: TRK-UPS-8841209
Total: $485.00 USD
Card: 4111-1111-1111-1111
Contact: buyer@issuer-alpha.example | (415) 555-0199`;

export const EVIDENCE_IDP_PRESETS: readonly EvidencePreset[] = [
  {
    id: 'ev-receipt-visa',
    label: 'Cloud Receipt (Visa PAN + Email + Phone)',
    documentType: 'RECEIPT',
    fileName: 'cloudscale-receipt.txt',
    rawText: SAMPLE_RECEIPT_TEXT,
  },
  {
    id: 'ev-tracking-ups',
    label: 'UPS Signed Delivery Proof (13.1 Compelling Evidence)',
    documentType: 'TRACKING',
    fileName: 'ups-signed-pod-9043.txt',
    rawText: `Merchant: Nordic Electronics Retail
Order ID: ORD-2026-9043
Tracking: TRK-UPS-77319044
Total: $1299.00 USD
Delivery Address: 742 Evergreen Terrace, Suite 400 (Matches AVS Billing ZIP)
Signed By: A. CARDHOLDER | Geo-Coordinates: 37.7749N, 122.4194W
Recipient Contact: homeowner@issuer-alpha.example | (415) 555-0142`,
  },
  {
    id: 'ev-tos-saas',
    label: 'SaaS Usage & Login Telemetry Log (10.4 CE 3.0)',
    documentType: 'TERMS_OF_SERVICE',
    fileName: 'ce30-device-telemetry.txt',
    rawText: `Merchant: CloudScale Hosting Co
Order ID: ORD-2026-9042
Card: 4111-1111-1111-1111
Prior Undisputed Txn #1: ORD-2026-7100 (95 days prior, same Device ID dfp_99281a, IP 198.51.100.42)
Prior Undisputed Txn #2: ORD-2026-7890 (62 days prior, same Device ID dfp_99281a, AVS=Y, CVV=M)
Account Email: devops.lead@issuer-alpha.example | Support Phone: +1 415-555-0199`,
  },
  {
    id: 'ev-stmt-mc',
    label: 'Cardholder Statement (Mastercard PAN + Duplicate Tap)',
    documentType: 'CARDHOLDER_STATEMENT',
    fileName: 'cardholder-statement-dup.txt',
    rawText: `Merchant: Metro Transit Pass
Invoice: INV-MTA-2026-3310
Total: $742.50 USD
Card: 5500-0000-0000-0004
Posting 1: 07:53:12 UTC · Terminal ID T4B-01 · Auth 88412A · $742.50
Posting 2: 07:53:49 UTC · Terminal ID T4B-01 · Auth 88412A (Duplicate Settlement) · $742.50
Cardholder: commuter.jane@acquirer-beta.example | (212) 555-0177`,
  },
  {
    id: 'ev-rebuttal-hotel',
    label: 'Hotel Folio & Signed Check-In Voucher (Multi-PAN)',
    documentType: 'MERCHANT_REBUTTAL',
    fileName: 'grand-horizon-folio.txt',
    rawText: `Merchant: Grand Horizon Hotel & Suites
Order ID: FOLIO-99401
Total: $640.00 USD
Primary Card: 4111-1111-1111-1111
Backup Incidentals Card: 5500-0000-0000-0004
Guest Email: vip.traveler@issuer-alpha.example | Mobile: 310-555-0166
Notes: Separate room folio #FOLIO-99401A and banquet folio #FOLIO-99401B signed by guest.`,
  },
];

export const SEED_OUTBOX_EVENTS: readonly CaseOutboxEvent[] = [
  {
    eventId: 'evt-alpha-filed-1',
    tenantId: '11111111-1111-1111-1111-111111111111',
    caseId: 'a1000001-0000-4000-8000-000000000001',
    eventType: 'dispute.case.filed.v1',
    topic: 'dispute.case.filed.v1',
    payloadJson: '{"externalReference":"NET-ALPHA-9042","amountCents":48500,"state":"FILED"}',
    status: 'PUBLISHED',
    createdAt: '2026-11-18T08:15:00Z',
  },
  {
    eventId: 'evt-alpha-state-2',
    tenantId: '11111111-1111-1111-1111-111111111111',
    caseId: 'a1000001-0000-4000-8000-000000000001',
    eventType: 'dispute.case.state-changed.v1',
    topic: 'dispute.case.state-changed.v1',
    payloadJson: '{"previousState":"AI_TRIAGE","newState":"AWAITING_REVIEW"}',
    status: 'PENDING',
    createdAt: '2026-11-18T08:22:00Z',
  },
  {
    eventId: 'evt-alpha-filed-2',
    tenantId: '11111111-1111-1111-1111-111111111111',
    caseId: 'a1000002-0000-4000-8000-000000000002',
    eventType: 'dispute.case.filed.v1',
    topic: 'dispute.case.filed.v1',
    payloadJson: '{"externalReference":"NET-ALPHA-9043","amountCents":129900}',
    status: 'PUBLISHED',
    createdAt: '2026-11-18T09:40:00Z',
  },
  {
    eventId: 'evt-beta-filed-1',
    tenantId: '22222222-2222-2222-2222-222222222222',
    caseId: 'b2000001-0000-4000-8000-000000000001',
    eventType: 'dispute.case.filed.v1',
    topic: 'dispute.case.filed.v1',
    payloadJson: '{"externalReference":"NET-BETA-3310","amountCents":74250}',
    status: 'PENDING',
    createdAt: '2026-11-18T07:55:00Z',
  },
];

export const SEED_EVIDENCE_DOCS: readonly EvidenceDocument[] = [
  {
    id: 'doc-alpha-1',
    tenantId: '11111111-1111-1111-1111-111111111111',
    caseId: 'a1000001-0000-4000-8000-000000000001',
    documentType: 'RECEIPT',
    fileName: 'cloudscale-invoice.txt',
    objectKey:
      'tenants/11111111-1111-1111-1111-111111111111/cases/a1000001-0000-4000-8000-000000000001/invoice.txt',
    redactedText:
      'Merchant: CloudScale Hosting Co | Order ID: ORD-2026-9042 | Total: $485.00 USD | Card: ****-****-****-1111 | [REDACTED_EMAIL]',
    maskedPanCount: 1,
    piiRedactedCount: 1,
    extractedFields: {
      merchant: 'CloudScale Hosting Co',
      orderId: 'ORD-2026-9042',
      amount: '485.00',
      maskedPan: '****-****-****-1111',
    },
    createdAt: '2026-11-18T08:20:00Z',
  },
  {
    id: 'doc-alpha-2',
    tenantId: '11111111-1111-1111-1111-111111111111',
    caseId: 'a1000001-0000-4000-8000-000000000001',
    documentType: 'TERMS_OF_SERVICE',
    fileName: 'ce30-device-telemetry.txt',
    objectKey:
      'tenants/11111111-1111-1111-1111-111111111111/cases/a1000001-0000-4000-8000-000000000001/ce30.txt',
    redactedText:
      'Prior Undisputed Txn #1: ORD-2026-7100 | Prior Undisputed Txn #2: ORD-2026-7890 | Device Fingerprint dfp_99281a matched | [REDACTED_EMAIL]',
    maskedPanCount: 0,
    piiRedactedCount: 1,
    extractedFields: {
      merchant: 'CloudScale Hosting Co',
      orderId: 'ORD-2026-7100',
    },
    createdAt: '2026-11-18T08:21:00Z',
  },
  {
    id: 'doc-beta-1',
    tenantId: '22222222-2222-2222-2222-222222222222',
    caseId: 'b2000001-0000-4000-8000-000000000001',
    documentType: 'CARDHOLDER_STATEMENT',
    fileName: 'transit-statement-3310.txt',
    objectKey:
      'tenants/22222222-2222-2222-2222-222222222222/cases/b2000001-0000-4000-8000-000000000001/stmt.txt',
    redactedText:
      'Merchant: Metro Transit Pass | Card: ****-****-****-0004 | Duplicate terminal settlement Auth 88412A | [REDACTED_EMAIL]',
    maskedPanCount: 1,
    piiRedactedCount: 1,
    extractedFields: {
      merchant: 'Metro Transit Pass',
      amount: '742.50',
      maskedPan: '****-****-****-0004',
    },
    createdAt: '2026-11-18T08:00:00Z',
  },
];

export const SEED_TIMELINE_EVENTS: readonly TimelineEvent[] = [
  {
    eventId: 'tl-alpha-1',
    tenantId: '11111111-1111-1111-1111-111111111111',
    caseId: 'a1000001-0000-4000-8000-000000000001',
    topic: 'dispute.case.filed.v1',
    summary: 'Filed dispute NET-ALPHA-9042 ($485.00) via transactional outbox',
    payloadJson: '{"externalReference":"NET-ALPHA-9042"}',
    occurredAt: '2026-11-18T08:15:00Z',
    ingestedAt: '2026-11-18T08:15:01Z',
  },
  {
    eventId: 'tl-alpha-2',
    tenantId: '11111111-1111-1111-1111-111111111111',
    caseId: 'a1000001-0000-4000-8000-000000000001',
    topic: 'document.evidence.extracted.v1',
    summary: 'Extracted RECEIPT (cloudscale-invoice.txt) · Masked 1 PAN(s) & 1 PII token(s)',
    payloadJson: '{"orderId":"ORD-2026-9042"}',
    occurredAt: '2026-11-18T08:20:00Z',
    ingestedAt: '2026-11-18T08:20:01Z',
  },
  {
    eventId: 'tl-alpha-3',
    tenantId: '11111111-1111-1111-1111-111111111111',
    caseId: 'a1000001-0000-4000-8000-000000000001',
    topic: 'ai.recommendation.generated.v1',
    summary:
      'LangGraph4j Triage completed (Confidence: 94%, Groundedness: 100%) -> RECOMMEND_REPRESENTMENT [RULE-VISA-10.4-CE30]',
    payloadJson: '{"decision":"RECOMMEND_REPRESENTMENT"}',
    occurredAt: '2026-11-18T08:21:30Z',
    ingestedAt: '2026-11-18T08:21:31Z',
  },
  {
    eventId: 'tl-beta-1',
    tenantId: '22222222-2222-2222-2222-222222222222',
    caseId: 'b2000001-0000-4000-8000-000000000001',
    topic: 'dispute.case.filed.v1',
    summary: 'Filed dispute NET-BETA-3310 ($742.50) via transactional outbox',
    payloadJson: '{"externalReference":"NET-BETA-3310"}',
    occurredAt: '2026-11-18T07:55:00Z',
    ingestedAt: '2026-11-18T07:55:01Z',
  },
];

export const SEED_DLQ_ITEMS: readonly DeadLetterMessage[] = [];

export const SEED_KNOWLEDGE_CHUNKS: readonly KnowledgeChunkItem[] = [
  {
    id: 'kc-10-4-ce30',
    tenantId: '00000000-0000-0000-0000-000000000000',
    ruleCode: 'RULE-VISA-10.4-CE30',
    title: 'Reason Code 10.4 — Compelling Evidence 3.0 (CE 3.0) Remedy',
    network: 'CARDNET_SYNTH',
    reasonCode: '10.4-CARD-ABSENT-FRAUD',
    sourceType: 'NETWORK_RULEBOOK',
    headingPath: 'Rulebook > Fraud > 10.4 Card-Absent Environment > Section 4.2 CE 3.0',
    content:
      'To shift liability under Reason Code 10.4 (Other Fraud — Card-Absent Environment) using Compelling Evidence 3.0, the merchant must provide at least two prior undisputed transactions settled more than 120 days (or 60-120 days under VROL pre-dispute) before the dispute date where at least two core data elements (IP address, Device ID/Fingerprint, shipping address, or account login ID) match the disputed transaction.',
    rrfScore: 0.0328,
    cosineScore: 0.94,
    lexicalScore: 0.89,
  },
  {
    id: 'kc-13-1-pod',
    tenantId: '00000000-0000-0000-0000-000000000000',
    ruleCode: 'RULE-VISA-13.1-POD',
    title: 'Reason Code 13.1 — Merchandise/Services Not Received Representment',
    network: 'CARDNET_SYNTH',
    reasonCode: '13.1-MERCHANDISE-NOT-RECEIVED',
    sourceType: 'NETWORK_RULEBOOK',
    headingPath: 'Rulebook > Consumer Disputes > 13.1 Merchandise Not Received > Section 2.1',
    content:
      'For tangible goods under Reason Code 13.1, representment requires carrier-verified Proof of Delivery (POD) showing delivery to the cardholder billing/AVS-verified address and a recipient signature or geo-tagged delivery confirmation dated prior to the dispute filing timestamp.',
    rrfScore: 0.0315,
    cosineScore: 0.91,
    lexicalScore: 0.87,
  },
  {
    id: 'kc-12-6-dup',
    tenantId: '00000000-0000-0000-0000-000000000000',
    ruleCode: 'RULE-VISA-12.6-DUP',
    title: 'Reason Code 12.6 — Duplicate Processing & Remedies',
    network: 'CARDNET_SYNTH',
    reasonCode: '12.6-DUPLICATE-PROCESSING',
    sourceType: 'NETWORK_RULEBOOK',
    headingPath: 'Rulebook > Processing Errors > 12.6 Duplicate Processing > Section 1.4',
    content:
      'If two transactions share the same card number, merchant, and amount within the same settlement batch, the acquirer must either provide two distinct itemized invoices/order IDs proving separate purchases or accept liability and issue an immediate credit reversal.',
    rrfScore: 0.0309,
    cosineScore: 0.9,
    lexicalScore: 0.85,
  },
  {
    id: 'kc-13-7-rec',
    tenantId: '00000000-0000-0000-0000-000000000000',
    ruleCode: 'RULE-VISA-13.7-CANCEL',
    title: 'Reason Code 13.7 — Cancelled Merchandise/Services & Subscription Disclosure',
    network: 'CARDNET_SYNTH',
    reasonCode: '13.7-CANCELLED-RECURRING',
    sourceType: 'NETWORK_RULEBOOK',
    headingPath: 'Rulebook > Consumer Disputes > 13.7 Cancelled Recurring > Section 3.3',
    content:
      'To rebut a Reason Code 13.7 dispute, the merchant must supply evidence that the cardholder agreed to the cancellation window at checkout, received a renewal reminder at least 7 days before billing, and actively used the service after the disputed charge date.',
    rrfScore: 0.0298,
    cosineScore: 0.88,
    lexicalScore: 0.82,
  },
  {
    id: 'kc-13-6-cred',
    tenantId: '00000000-0000-0000-0000-000000000000',
    ruleCode: 'RULE-VISA-13.6-CREDIT',
    title: 'Reason Code 13.6 — Credit Not Processed Return Policy Rules',
    network: 'CARDNET_SYNTH',
    reasonCode: '13.6-CREDIT-NOT-PROCESSED',
    sourceType: 'NETWORK_RULEBOOK',
    headingPath: 'Rulebook > Consumer Disputes > 13.6 Credit Not Processed > Section 5.1',
    content:
      'When a cardholder presents a return receipt or RMA acknowledgment under Reason Code 13.6, the merchant must either prove a credit ARN was already settled to the cardholder account or show clearly disclosed non-refundable terms accepted at checkout.',
    rrfScore: 0.0291,
    cosineScore: 0.86,
    lexicalScore: 0.8,
  },
];

export const SEED_AI_RECOMMENDATIONS: Readonly<Record<string, AgentTriageResult>> = {
  'a1000001-0000-4000-8000-000000000001': {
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
      'Representment submitted under [RULE-VISA-10.4-CE30]: Disputed charge of $485.00 at CloudScale Hosting Co (Order ORD-2026-9042) satisfies Compelling Evidence 3.0. Extracted telemetry confirms two prior undisputed transactions (ORD-2026-7100 and ORD-2026-7890) sharing identical Device Fingerprint dfp_99281a, IP address, and AVS/CVV match on card ****-****-****-1111. Requesting full liability shift to issuer.',
    citations: [
      {
        ruleCode: 'RULE-VISA-10.4-CE30',
        title: 'Reason Code 10.4 — Compelling Evidence 3.0 (CE 3.0) Remedy',
        snippet:
          'Merchant must provide at least two prior undisputed transactions where at least two core data elements (IP address, Device ID/Fingerprint) match.',
      },
    ],
    stepTraces: [
      {
        node: 'LOAD_CASE_CONTEXT',
        status: 'COMPLETED',
        summary: 'Loaded case NET-ALPHA-9042 ($485.00 USD) and 2 redacted evidence documents.',
        durationMs: 4,
      },
      {
        node: 'SCRUB_PII_GUARD',
        status: 'COMPLETED',
        summary: 'Verified 0 unmasked PANs and 0 raw PII tokens in prompt context.',
        durationMs: 2,
      },
      {
        node: 'RETRIEVE_RULEBOOK_HYBRID',
        status: 'COMPLETED',
        summary:
          'Parallel virtual-thread dense + sparse RRF retrieved RULE-VISA-10.4-CE30 (RRF=0.0328).',
        durationMs: 11,
      },
      {
        node: 'EVALUATE_EVIDENCE_GAPS',
        status: 'COMPLETED',
        summary:
          'All CE 3.0 requirements satisfied (receipt + 2 historical undisputed device matches).',
        durationMs: 3,
      },
      {
        node: 'DRAFT_CITED_REPRESENTMENT',
        status: 'COMPLETED',
        summary: 'Generated representment response citing [RULE-VISA-10.4-CE30].',
        durationMs: 18,
      },
      {
        node: 'GROUNDEDNESS_AND_PII_JUDGE',
        status: 'COMPLETED',
        summary: 'Groundedness 1.00 · Citation Precision 1.00 · Egress PII Scan PASS.',
        durationMs: 3,
      },
    ],
    createdAt: '2026-11-18T08:21:30Z',
  },
};
