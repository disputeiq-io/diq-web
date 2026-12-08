import type {
  AgentAnalyticsSummary,
  AgentTriageResult,
  AnalystFeedbackRecord,
  DisputeAnalyticsSummary,
  DisputeCase,
  DisputeState,
  TenantQuotaSummary,
  TenantSession,
} from '../types/dispute';
import { isTerminalState } from './disputeStateMachine';

const ALL_DISPUTE_STATES: readonly DisputeState[] = [
  'FILED',
  'EVIDENCE_COLLECTION',
  'AI_TRIAGE',
  'AWAITING_REVIEW',
  'RESPONDED',
  'ACCEPTED_LIABILITY',
  'WON',
  'LOST',
  'EXPIRED',
];

/**
 * Computes deterministic local dispute recovery & SLA analytics when gateway is offline.
 */
export function computeLocalDisputeAnalytics(
  disputes: readonly DisputeCase[],
  nowMs: number = Date.now(),
): DisputeAnalyticsSummary {
  const stateCounts: Record<string, number> = {};
  for (const state of ALL_DISPUTE_STATES) {
    stateCounts[state] = 0;
  }

  let openCases = 0;
  let wonCases = 0;
  let lostCases = 0;
  let respondedCases = 0;
  let acceptedLiabilityCases = 0;
  let expiredCases = 0;
  let recoveredAmountCents = 0;
  let openExposureAmountCents = 0;
  let totalAmountCents = 0;
  let overdueOpenCases = 0;
  let dueWithin24hCases = 0;

  const twentyFourHoursMs = 24 * 60 * 60 * 1000;

  for (const item of disputes) {
    stateCounts[item.state] = (stateCounts[item.state] ?? 0) + 1;
    totalAmountCents += item.amountCents;

    if (item.state === 'WON') {
      wonCases += 1;
      recoveredAmountCents += item.amountCents;
    } else if (item.state === 'LOST') {
      lostCases += 1;
    } else if (item.state === 'ACCEPTED_LIABILITY') {
      acceptedLiabilityCases += 1;
    } else if (item.state === 'EXPIRED') {
      expiredCases += 1;
    }

    if (item.state === 'RESPONDED') {
      respondedCases += 1;
    }

    if (!isTerminalState(item.state)) {
      openCases += 1;
      openExposureAmountCents += item.amountCents;
      const deadlineMs = Date.parse(item.responseDeadline);
      if (Number.isFinite(deadlineMs)) {
        const remaining = deadlineMs - nowMs;
        if (remaining < 0) {
          overdueOpenCases += 1;
        } else if (remaining <= twentyFourHoursMs) {
          dueWithin24hCases += 1;
        }
      }
    }
  }

  const settledDenom = wonCases + lostCases;
  const recoveryRate = settledDenom > 0 ? wonCases / settledDenom : 0;

  return {
    totalCases: disputes.length,
    openCases,
    wonCases,
    lostCases,
    respondedCases,
    acceptedLiabilityCases,
    expiredCases,
    recoveryRate,
    recoveredAmountCents,
    openExposureAmountCents,
    totalAmountCents,
    overdueOpenCases,
    dueWithin24hCases,
    stateCounts,
  };
}

/**
 * Computes deterministic local AI agent analytics from recommendations and analyst reviews.
 */
export function computeLocalAgentAnalytics(
  recommendations: readonly AgentTriageResult[],
  reviews: readonly AnalystFeedbackRecord[],
): AgentAnalyticsSummary {
  const totalRecommendations = recommendations.length;
  const totalReviews = reviews.length;

  let acceptedAsIsCount = 0;
  let editedByAnalystCount = 0;
  let rejectedLiabilityCount = 0;

  for (const rev of reviews) {
    if (rev.action === 'ACCEPTED_AS_IS') {
      acceptedAsIsCount += 1;
    } else if (rev.action === 'EDITED_BY_ANALYST') {
      editedByAnalystCount += 1;
    } else {
      rejectedLiabilityCount += 1;
    }
  }

  const analystEditRate = totalReviews > 0 ? editedByAnalystCount / totalReviews : 0;

  const averageGroundedness =
    totalRecommendations > 0
      ? recommendations.reduce((sum, r) => sum + r.groundednessScore, 0) / totalRecommendations
      : 0;
  const averageCitationPrecision =
    totalRecommendations > 0
      ? recommendations.reduce((sum, r) => sum + r.citationPrecision, 0) / totalRecommendations
      : 0;
  const averageConfidence =
    totalRecommendations > 0
      ? recommendations.reduce((sum, r) => sum + r.confidenceScore, 0) / totalRecommendations
      : 0;

  return {
    totalRecommendations,
    totalReviews,
    acceptedAsIsCount,
    editedByAnalystCount,
    rejectedLiabilityCount,
    analystEditRate,
    averageGroundedness,
    averageCitationPrecision,
    averageConfidence,
    estimatedTokensConsumed: totalRecommendations * 450,
  };
}

/**
 * Builds deterministic tenant quota metadata when diq-tenant-service is offline.
 */
export function buildLocalTenantQuota(session: TenantSession): TenantQuotaSummary {
  const slug = session.tenantName.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  return {
    id: session.tenantId,
    slug,
    displayName: session.tenantName,
    plan: 'ENTERPRISE',
    requestsPerMinute: 1200,
    monthlyTokenBudget: 2000000,
    active: true,
    createdAt: '2026-11-01T00:00:00Z',
  };
}
