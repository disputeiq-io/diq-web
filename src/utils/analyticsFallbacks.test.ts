import { describe, expect, it } from 'vitest';

import type { AgentTriageResult, AnalystFeedbackRecord, DisputeCase } from '../types/dispute';
import {
  buildLocalTenantQuota,
  computeLocalAgentAnalytics,
  computeLocalDisputeAnalytics,
} from './analyticsFallbacks';

function makeDispute(overrides: Partial<DisputeCase> = {}): DisputeCase {
  return {
    id: 'c-1',
    tenantId: '11111111-1111-1111-1111-111111111111',
    externalReference: 'CASE-1',
    cardNetwork: 'CARDNET_SYNTH',
    reasonCode: '10.4-CARD-ABSENT-FRAUD',
    amountCents: 10000,
    currency: 'USD',
    merchantName: 'Merchant A',
    cardholderClaim: 'Claim',
    state: 'FILED',
    responseDeadline: '2026-12-10T00:00:00Z',
    createdAt: '2026-12-01T00:00:00Z',
    ...overrides,
  };
}

describe('analyticsFallbacks', () => {
  it('computes recovery rate as 0 when won + lost is 0 and counts SLA urgency buckets', () => {
    const nowMs = Date.parse('2026-12-08T12:00:00Z');
    const disputes: readonly DisputeCase[] = [
      makeDispute({
        id: 'overdue',
        state: 'FILED',
        amountCents: 20000,
        responseDeadline: '2026-12-07T00:00:00Z',
      }),
      makeDispute({
        id: 'due24h',
        state: 'AWAITING_REVIEW',
        amountCents: 30000,
        responseDeadline: '2026-12-09T06:00:00Z',
      }),
      makeDispute({
        id: 'ontrack',
        state: 'RESPONDED',
        amountCents: 50000,
        responseDeadline: '2026-12-15T00:00:00Z',
      }),
    ];

    const summary = computeLocalDisputeAnalytics(disputes, nowMs);
    expect(summary.totalCases).toBe(3);
    expect(summary.openCases).toBe(3);
    expect(summary.recoveryRate).toBe(0);
    expect(summary.openExposureAmountCents).toBe(100000);
    expect(summary.overdueOpenCases).toBe(1);
    expect(summary.dueWithin24hCases).toBe(1);
    expect(summary.stateCounts.RESPONDED).toBe(1);
  });

  it('computes recovery rate and recovered USD across WON/LOST cases', () => {
    const nowMs = Date.parse('2026-12-08T12:00:00Z');
    const disputes: readonly DisputeCase[] = [
      makeDispute({ id: 'w1', state: 'WON', amountCents: 40000 }),
      makeDispute({ id: 'w2', state: 'WON', amountCents: 25000 }),
      makeDispute({ id: 'l1', state: 'LOST', amountCents: 15000 }),
    ];

    const summary = computeLocalDisputeAnalytics(disputes, nowMs);
    expect(summary.wonCases).toBe(2);
    expect(summary.lostCases).toBe(1);
    expect(summary.recoveryRate).toBeCloseTo(2 / 3);
    expect(summary.recoveredAmountCents).toBe(65000);
    expect(summary.openExposureAmountCents).toBe(0);
  });

  it('computes local agent analytics and tenant quota fallback', () => {
    const recs: readonly AgentTriageResult[] = [
      {
        recommendationId: 'rec-1',
        tenantId: 't-1',
        caseId: 'c-1',
        reasonCode: '10.4-CARD-ABSENT-FRAUD',
        decision: 'RECOMMEND_REPRESENTMENT',
        confidenceScore: 0.9,
        groundednessScore: 0.96,
        citationPrecision: 1.0,
        promptVersion: 'triage-v1',
        evidenceGaps: [],
        representmentDraft: 'Draft',
        citations: [],
        stepTraces: [],
        createdAt: '2026-12-08T00:00:00Z',
      },
    ];
    const reviews: readonly AnalystFeedbackRecord[] = [
      {
        caseId: 'c-1',
        recommendationId: 'rec-1',
        action: 'EDITED_BY_ANALYST',
        targetState: 'RESPONDED',
        originalDraft: 'Draft',
        finalDraft: 'Edited draft',
        wasEdited: true,
        charDelta: 7,
        submittedAt: '2026-12-08T01:00:00Z',
      },
      {
        caseId: 'c-2',
        recommendationId: 'rec-2',
        action: 'ACCEPTED_AS_IS',
        targetState: 'RESPONDED',
        originalDraft: 'Draft 2',
        finalDraft: 'Draft 2',
        wasEdited: false,
        charDelta: 0,
        submittedAt: '2026-12-08T02:00:00Z',
      },
    ];

    const agentSummary = computeLocalAgentAnalytics(recs, reviews);
    expect(agentSummary.totalRecommendations).toBe(1);
    expect(agentSummary.totalReviews).toBe(2);
    expect(agentSummary.analystEditRate).toBe(0.5);
    expect(agentSummary.averageGroundedness).toBe(0.96);
    expect(agentSummary.estimatedTokensConsumed).toBe(450);

    const quota = buildLocalTenantQuota({
      tenantId: '11111111-1111-1111-1111-111111111111',
      tenantName: 'Issuer Alpha',
      analystEmail: 'analyst@issuer-alpha.example',
      role: 'TEAM_LEAD',
    });
    expect(quota.slug).toBe('issuer-alpha');
    expect(quota.monthlyTokenBudget).toBe(2000000);
  });
});
