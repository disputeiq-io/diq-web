import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import type {
  AgentAnalyticsSummary,
  CaseOutboxEvent,
  DeadLetterMessage,
  DisputeAnalyticsSummary,
  DisputeCase,
  EvalSuiteReport,
  FeedbackCandidate,
  KnowledgeChunkItem,
  StormSimulationReport,
  TenantQuotaSummary,
} from '../types/dispute';
import { AnalyticsDashboardView } from './AnalyticsDashboardView';
import { EventBackboneView } from './EventBackboneView';
import { PolicyRulebookView } from './PolicyRulebookView';
import { QualityAndResilienceView } from './QualityAndResilienceView';

const SAMPLE_DISPUTE: DisputeCase = {
  id: 'case-platform-1',
  tenantId: '11111111-1111-1111-1111-111111111111',
  externalReference: 'NET-PLAT-1001',
  cardNetwork: 'CARDNET_SYNTH',
  reasonCode: '10.4-CARD-ABSENT-FRAUD',
  amountCents: 48500,
  currency: 'USD',
  merchantName: 'Platform Test Merchant',
  cardholderClaim: 'Unrecognized online transaction.',
  state: 'AI_TRIAGE',
  responseDeadline: '2099-12-30T00:00:00.000Z',
  createdAt: '2026-12-01T00:00:00.000Z',
};

const SAMPLE_DISPUTE_ANALYTICS: DisputeAnalyticsSummary = {
  totalCases: 10,
  openCases: 4,
  wonCases: 4,
  lostCases: 2,
  respondedCases: 1,
  acceptedLiabilityCases: 0,
  expiredCases: 0,
  recoveryRate: 0.667,
  recoveredAmountCents: 245000,
  openExposureAmountCents: 112000,
  totalAmountCents: 420000,
  overdueOpenCases: 1,
  dueWithin24hCases: 1,
  stateCounts: {
    FILED: 1,
    EVIDENCE_COLLECTION: 1,
    AI_TRIAGE: 1,
    AWAITING_REVIEW: 1,
    WON: 4,
    LOST: 2,
  },
};

const SAMPLE_AGENT_ANALYTICS: AgentAnalyticsSummary = {
  totalRecommendations: 20,
  totalReviews: 10,
  acceptedAsIsCount: 7,
  editedByAnalystCount: 2,
  rejectedLiabilityCount: 1,
  analystEditRate: 0.2,
  averageGroundedness: 0.96,
  averageCitationPrecision: 0.98,
  averageConfidence: 0.91,
  estimatedTokensConsumed: 9000,
};

const SAMPLE_QUOTA: TenantQuotaSummary = {
  id: '11111111-1111-1111-1111-111111111111',
  slug: 'issuer-alpha',
  displayName: 'Issuer Alpha',
  plan: 'ENTERPRISE',
  requestsPerMinute: 1200,
  monthlyTokenBudget: 500000,
  active: true,
  createdAt: '2026-12-01T00:00:00Z',
};

describe('DIQ-460 — Platform views UI craft & semantic tokens', () => {
  it('PolicyRulebookView renders explicit .diq-empty-state when knowledgeChunks is empty and caps ingest form width', () => {
    const { container } = render(
      <PolicyRulebookView
        knowledgeChunks={[]}
        onSearchKnowledge={vi.fn()}
        onIngestKnowledge={vi.fn()}
      />,
    );

    const emptyState = container.querySelector('.diq-empty-state');
    expect(emptyState).not.toBeNull();
    expect(emptyState).toHaveTextContent(/No policy rules matched/i);
    expect(screen.queryAllByRole('status')).toHaveLength(0);

    fireEvent.click(screen.getByRole('button', { name: /\+ Ingest Tenant Playbook/i }));
    const ingestForm = container.querySelector('form.diq-form-max');
    expect(ingestForm).not.toBeNull();
  });

  it('PolicyRulebookView renders chunks using semantic pill and disclosure classes without raw hex colors', () => {
    const chunk: KnowledgeChunkItem = {
      id: 'kc-1',
      tenantId: '11111111-1111-1111-1111-111111111111',
      ruleCode: 'RULE-104',
      title: 'CE 3.0 Playbook',
      network: 'CARDNET_SYNTH',
      reasonCode: '10.4-CARD-ABSENT-FRAUD',
      sourceType: 'TENANT_PLAYBOOK',
      headingPath: 'Fraud > 10.4',
      content: 'Attach two prior undisputed transactions.',
      rrfScore: 0.0312,
    };

    const { container } = render(
      <PolicyRulebookView
        knowledgeChunks={[chunk]}
        onSearchKnowledge={vi.fn()}
        onIngestKnowledge={vi.fn()}
      />,
    );

    expect(container.querySelector('.diq-empty-state')).toBeNull();
    expect(screen.getByText(/\[RULE-104\] CE 3\.0 Playbook/)).toBeInTheDocument();
    expect(container.innerHTML).not.toMatch(/#[0-9a-fA-F]{3,8}|rgba?\(/i);
  });

  it('EventBackboneView uses semantic .diq-pill-success, wraps DLQ rows, and contains raw payloadJson cleanly', () => {
    const outbox: CaseOutboxEvent[] = [
      {
        eventId: 'evt-1',
        tenantId: '11111111-1111-1111-1111-111111111111',
        caseId: 'case-platform-1',
        eventType: 'DisputeStateChanged',
        topic: 'dispute.state.changed.v1',
        status: 'PUBLISHED',
        createdAt: '2026-12-01T00:00:00Z',
        payloadJson: JSON.stringify({
          caseId: 'case-platform-1',
          detail: 'a'.repeat(120),
        }),
      },
    ];
    const dlq: DeadLetterMessage[] = [
      {
        dlqId: 'dlq-1',
        tenantId: '11111111-1111-1111-1111-111111111111',
        consumerGroup: 'notification-service',
        originalTopic: 'dispute.state.changed.v1',
        eventId: 'evt-1',
        dlqTopic: 'dispute.state.changed.dlq.v1',
        payloadJson: JSON.stringify({ eventId: 'evt-1' }),
        failureReason: 'Downstream issuer webhook HTTP 503 Service Unavailable',
        replayCount: 2,
        failedAt: '2026-12-01T00:05:00Z',
        lastReplayedAt: null,
      },
    ];

    const { container } = render(
      <EventBackboneView
        selectedDispute={SAMPLE_DISPUTE}
        outboxEvents={outbox}
        timelineEvents={[]}
        dlqItems={dlq}
        sseStatus="connected"
        livePushCount={3}
        onSimulateDlqFailure={vi.fn()}
        onReplayDlq={vi.fn()}
        onSendLiveNotification={vi.fn()}
      />,
    );

    const ssePill = screen.getByText(/Live SSE: Connected \(3 pushed\)/);
    expect(ssePill).toHaveClass('diq-pill', 'diq-pill-success');
    expect(container.innerHTML).not.toMatch(/#15803d|#[0-9a-fA-F]{3,8}|rgba?\(/i);
    expect(screen.queryAllByRole('status')).toHaveLength(0);

    fireEvent.click(screen.getByRole('tab', { name: /Transactional Outbox/i }));
    const payloadPre = container.querySelector('pre.diq-event-payload');
    expect(payloadPre).not.toBeNull();
    expect(payloadPre).toHaveStyle({ overflowWrap: 'anywhere' });

    fireEvent.click(screen.getByRole('tab', { name: /Dead Letter Queue/i }));
    const dlqRow = container.querySelector('.diq-dlq-row');
    expect(dlqRow).not.toBeNull();
    expect(dlqRow).toHaveStyle({ flexWrap: 'wrap' });
    expect(within(dlqRow as HTMLElement).getByRole('button', { name: 'Replay DLQ' })).toBeVisible();
  });

  it('AnalyticsDashboardView uses 5-col responsive KPI grid and State Breakdown .diq-prop-bar proportion bars', () => {
    const { container } = render(
      <AnalyticsDashboardView
        tenantName="Issuer Alpha"
        disputeAnalytics={SAMPLE_DISPUTE_ANALYTICS}
        agentAnalytics={SAMPLE_AGENT_ANALYTICS}
        tenantQuota={SAMPLE_QUOTA}
      />,
    );

    expect(container.querySelector('.diq-kpi-grid-5')).not.toBeNull();
    const propBars = container.querySelectorAll('.diq-prop-bar');
    expect(propBars).toHaveLength(9);

    const fills = container.querySelectorAll<HTMLElement>('.diq-prop-bar .diq-prop-bar-fill');
    expect(fills).toHaveLength(9);
    const tokenBarFill = screen
      .getByRole('progressbar', { name: 'LLM Monthly Token Budget' })
      .querySelector<HTMLElement>('.diq-prop-bar-fill');
    expect(tokenBarFill).toHaveAttribute('data-tone', 'success');
    // WON = 4 / 10 => 40%
    const wonBar = Array.from(propBars).find((el) => el.textContent.includes('WON'));
    expect(wonBar).toBeDefined();
    const wonFill = wonBar?.querySelector<HTMLElement>('.diq-prop-bar-fill');
    expect(wonFill?.style.width).toBe('40%');
    expect(wonFill).toHaveAttribute('data-tone', 'success');

    expect(container.innerHTML).not.toMatch(/#[0-9a-fA-F]{3,8}|rgba?\(/i);
    expect(screen.queryAllByRole('status')).toHaveLength(0);
  });

  it('QualityAndResilienceView uses semantic gate/banner classes, tabular-nums table alignment, and caps storm form at 720px', () => {
    const evalReport: EvalSuiteReport = {
      totalCases: 2,
      decisionAccuracy: 1,
      retrievalRecallAt5: 1,
      citationPrecision: 1,
      averageGroundedness: 0.96,
      passedGate: true,
      caseResults: [
        {
          caseKey: 'EVAL-104',
          expectedDecision: 'RECOMMEND_REPRESENTMENT',
          actualDecision: 'RECOMMEND_REPRESENTMENT',
          decisionMatched: true,
          expectedRuleRetrieved: true,
          citationPrecision: 1,
          groundednessScore: 0.96,
        },
      ],
    };
    const stormReport: StormSimulationReport = {
      uniqueDisputes: 10,
      totalAttempts: 50,
      createdOrReplayedSuccesses: 50,
      distinctCaseIdsObserved: 10,
      durationMs: 100,
      executedOnVirtualThreads: true,
    };
    const candidate: FeedbackCandidate = {
      reviewId: 'rev-1',
      recommendationId: 'rec-1',
      caseId: SAMPLE_DISPUTE.id,
      reasonCode: '10.4-CARD-ABSENT-FRAUD',
      action: 'EDITED_BY_ANALYST',
      suggestedRuleCode: 'PLAYBOOK-HITL-01',
      suggestedTitle: 'Updated 10.4 Guidance',
      scrubbedParagraph: 'Verified telemetry without raw identifiers.',
      charDelta: 12,
      submittedAt: '2026-12-01T00:00:00Z',
    };

    const { container, rerender } = render(
      <QualityAndResilienceView
        evalReport={evalReport}
        isRunningEvals={false}
        stormReport={stormReport}
        isRunningStorm={false}
        feedbackCandidates={[candidate]}
        lastExportedCandidates={[]}
        onRunGoldenEvals={vi.fn()}
        onRunDuplicateStorm={vi.fn()}
      />,
    );

    const gatePill = screen.getByText('Gate: PASSED');
    expect(gatePill).toHaveClass('diq-pill', 'diq-pill-success');
    expect(container.querySelector('.diq-banner-success')).not.toBeNull();
    expect(container.querySelector('table.diq-table')).not.toBeNull();
    expect(screen.getByText('96%')).toHaveStyle({ fontVariantNumeric: 'tabular-nums' });
    expect(container.innerHTML).not.toMatch(/#15803d|#b91c1c|rgba?\(/i);
    expect(screen.queryAllByRole('status')).toHaveLength(0);

    fireEvent.click(screen.getByRole('tab', { name: 'Duplicate-Storm Lab' }));
    const stormForm = container.querySelector<HTMLFormElement>('form.diq-storm-form');
    expect(stormForm).not.toBeNull();
    expect(stormForm).toHaveStyle({ maxWidth: '720px' });
    expect(screen.getByText('ZERO DUPLICATES VERIFIED')).toHaveClass(
      'diq-pill',
      'diq-pill-success',
    );
    expect(container.innerHTML).not.toMatch(/#15803d|#b91c1c|rgba?\(/i);

    rerender(
      <QualityAndResilienceView
        evalReport={{ ...evalReport, passedGate: false }}
        isRunningEvals={false}
        stormReport={{ ...stormReport, distinctCaseIdsObserved: 11 }}
        isRunningStorm={false}
        onRunGoldenEvals={vi.fn()}
        onRunDuplicateStorm={vi.fn()}
      />,
    );

    expect(screen.getByText('DUPLICATE MISMATCH')).toHaveClass('diq-pill', 'diq-pill-danger');
    fireEvent.click(screen.getByRole('tab', { name: 'Golden AI Eval Gate' }));
    expect(screen.getByText('Gate: FAILED')).toHaveClass('diq-pill', 'diq-pill-danger');
  });
});
