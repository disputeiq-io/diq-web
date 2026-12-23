import type {
  AgentAnalyticsSummary,
  DisputeAnalyticsSummary,
  DisputeState,
  TenantQuotaSummary,
} from '../types/dispute';

export interface AnalyticsDashboardViewProps {
  readonly tenantName: string;
  readonly disputeAnalytics: DisputeAnalyticsSummary;
  readonly agentAnalytics: AgentAnalyticsSummary;
  readonly tenantQuota: TenantQuotaSummary;
  readonly isRefreshing?: boolean;
  readonly onRefresh?: () => void;
}

const ORDERED_STATES: readonly DisputeState[] = [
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

function formatUsd(amountCents: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
  }).format(amountCents / 100);
}

function formatPercent(ratio: number): string {
  return `${(ratio * 100).toFixed(1)}%`;
}

function getStateBarTone(stateName: DisputeState): 'success' | 'warning' | 'danger' | undefined {
  switch (stateName) {
    case 'WON':
      return 'success';
    case 'LOST':
    case 'EXPIRED':
      return 'danger';
    case 'AWAITING_REVIEW':
    case 'ACCEPTED_LIABILITY':
      return 'warning';
    case 'FILED':
    case 'EVIDENCE_COLLECTION':
    case 'AI_TRIAGE':
    case 'RESPONDED':
      return undefined;
  }
}

export function AnalyticsDashboardView({
  tenantName,
  disputeAnalytics,
  agentAnalytics,
  tenantQuota,
  isRefreshing = false,
  onRefresh,
}: AnalyticsDashboardViewProps) {
  const tokenBudget = Math.max(1, tenantQuota.monthlyTokenBudget);
  const tokensUsed = agentAnalytics.estimatedTokensConsumed;
  const tokenUsageRatio = Math.min(1, tokensUsed / tokenBudget);
  const tokenUsagePercent = Math.round(tokenUsageRatio * 1000) / 10;

  const tokenBarTone =
    tokenUsageRatio >= 0.9 ? 'danger' : tokenUsageRatio >= 0.7 ? 'warning' : 'success';

  const tokenPillClass =
    tokenUsageRatio >= 0.9
      ? 'diq-pill diq-pill-danger'
      : tokenUsageRatio >= 0.7
        ? 'diq-pill diq-pill-warning'
        : 'diq-pill diq-pill-success';

  const recoveryColor =
    disputeAnalytics.wonCases + disputeAnalytics.lostCases === 0
      ? 'var(--diq-muted)'
      : disputeAnalytics.recoveryRate >= 0.5
        ? 'var(--diq-success)'
        : 'var(--diq-warning)';

  const groundednessColor =
    agentAnalytics.totalRecommendations === 0
      ? 'var(--diq-muted)'
      : agentAnalytics.averageGroundedness >= 0.9
        ? 'var(--diq-success)'
        : 'var(--diq-warning)';

  const onTrackOpenCases = Math.max(
    0,
    disputeAnalytics.openCases -
      disputeAnalytics.overdueOpenCases -
      disputeAnalytics.dueWithin24hCases,
  );

  return (
    <section aria-labelledby="analytics-heading" className="diq-page">
      <div className="diq-page-header">
        <div>
          <h2 id="analytics-heading" style={{ fontSize: '1.125rem', fontWeight: 600, margin: 0 }}>
            Analytics &amp; Recovery — {tenantName}
          </h2>
          <p
            className="diq-prose"
            style={{ margin: '0.2rem 0 0', fontSize: '0.8125rem', color: 'var(--diq-muted)' }}
          >
            Tenant-scoped dispute recovery KPIs, AI groundedness &amp; edit telemetry, SLA urgency,
            and monthly LLM token budget.
          </p>
        </div>

        {onRefresh ? (
          <button
            type="button"
            className="diq-btn"
            disabled={isRefreshing}
            onClick={onRefresh}
            style={{ cursor: isRefreshing ? 'wait' : 'pointer' }}
          >
            {isRefreshing ? 'Refreshing...' : 'Refresh Analytics'}
          </button>
        ) : null}
      </div>

      <div className="diq-kpi-grid-5">
        <div className="diq-card" style={{ padding: '0.75rem 0.9rem' }}>
          <div style={{ fontSize: '0.75rem', color: 'var(--diq-muted)' }}>Win / Recovery Rate</div>
          <div
            style={{
              fontSize: '1.35rem',
              fontWeight: 700,
              color: recoveryColor,
              fontVariantNumeric: 'tabular-nums',
              marginTop: 4,
            }}
          >
            {formatPercent(disputeAnalytics.recoveryRate)}
          </div>
          <div style={{ fontSize: '0.75rem', color: 'var(--diq-muted)', marginTop: 2 }}>
            {String(disputeAnalytics.wonCases)} won / {String(disputeAnalytics.lostCases)} lost
          </div>
        </div>

        <div className="diq-card" style={{ padding: '0.75rem 0.9rem' }}>
          <div style={{ fontSize: '0.75rem', color: 'var(--diq-muted)' }}>Recovered USD</div>
          <div
            style={{
              fontSize: '1.35rem',
              fontWeight: 700,
              color: 'var(--diq-success)',
              fontVariantNumeric: 'tabular-nums',
              marginTop: 4,
            }}
          >
            {formatUsd(disputeAnalytics.recoveredAmountCents)}
          </div>
          <div style={{ fontSize: '0.75rem', color: 'var(--diq-muted)', marginTop: 2 }}>
            Total volume: {formatUsd(disputeAnalytics.totalAmountCents)}
          </div>
        </div>

        <div className="diq-card" style={{ padding: '0.75rem 0.9rem' }}>
          <div style={{ fontSize: '0.75rem', color: 'var(--diq-muted)' }}>Open Exposure</div>
          <div
            style={{
              fontSize: '1.35rem',
              fontWeight: 700,
              color:
                disputeAnalytics.overdueOpenCases > 0 ? 'var(--diq-danger)' : 'var(--diq-warning)',
              fontVariantNumeric: 'tabular-nums',
              marginTop: 4,
            }}
          >
            {formatUsd(disputeAnalytics.openExposureAmountCents)}
          </div>
          <div style={{ fontSize: '0.75rem', color: 'var(--diq-muted)', marginTop: 2 }}>
            {String(disputeAnalytics.openCases)} open of {String(disputeAnalytics.totalCases)} cases
          </div>
        </div>

        <div className="diq-card" style={{ padding: '0.75rem 0.9rem' }}>
          <div style={{ fontSize: '0.75rem', color: 'var(--diq-muted)' }}>AI Groundedness</div>
          <div
            style={{
              fontSize: '1.35rem',
              fontWeight: 700,
              color: groundednessColor,
              fontVariantNumeric: 'tabular-nums',
              marginTop: 4,
            }}
          >
            {formatPercent(agentAnalytics.averageGroundedness)}
          </div>
          <div style={{ fontSize: '0.75rem', color: 'var(--diq-muted)', marginTop: 2 }}>
            Citation Precision {formatPercent(agentAnalytics.averageCitationPrecision)} ·{' '}
            {String(agentAnalytics.totalRecommendations)} run(s)
          </div>
        </div>

        <div className="diq-card" style={{ padding: '0.75rem 0.9rem' }}>
          <div style={{ fontSize: '0.75rem', color: 'var(--diq-muted)' }}>Analyst Edit Rate</div>
          <div
            style={{
              fontSize: '1.35rem',
              fontWeight: 700,
              color: 'var(--diq-text)',
              fontVariantNumeric: 'tabular-nums',
              marginTop: 4,
            }}
          >
            {formatPercent(agentAnalytics.analystEditRate)}
          </div>
          <div style={{ fontSize: '0.75rem', color: 'var(--diq-muted)', marginTop: 2 }}>
            {String(agentAnalytics.editedByAnalystCount)} edited /{' '}
            {String(agentAnalytics.totalReviews)} reviews
          </div>
        </div>
      </div>

      <div className="diq-card" style={{ display: 'grid', gap: '0.6rem' }}>
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '0.5rem',
          }}
        >
          <div>
            <h3 style={{ fontSize: '0.9375rem', fontWeight: 600, margin: 0 }}>
              LLM Monthly Token Budget
            </h3>
            <p style={{ margin: '0.15rem 0 0', fontSize: '0.78125rem', color: 'var(--diq-muted)' }}>
              Plan: <strong>{tenantQuota.plan}</strong> · Rate Limit:{' '}
              {String(tenantQuota.requestsPerMinute)} rpm
            </p>
          </div>
          <span className={tokenPillClass}>
            {tokensUsed.toLocaleString()} / {tenantQuota.monthlyTokenBudget.toLocaleString()} tokens
            ({String(tokenUsagePercent)}%)
          </span>
        </div>

        <div
          role="progressbar"
          aria-label="LLM Monthly Token Budget"
          aria-valuemin={0}
          aria-valuemax={tenantQuota.monthlyTokenBudget}
          aria-valuenow={Math.min(tokensUsed, tenantQuota.monthlyTokenBudget)}
          className="diq-prop-bar-track"
          style={{ height: '0.75rem' }}
        >
          <div
            className="diq-prop-bar-fill"
            data-tone={tokenBarTone}
            style={{ width: `${String(Math.min(100, tokenUsageRatio * 100))}%` }}
          />
        </div>
      </div>

      <div className="diq-split-2">
        <div className="diq-card" style={{ display: 'grid', gap: '0.65rem' }}>
          <h3 style={{ fontSize: '0.9375rem', fontWeight: 600, margin: 0 }}>SLA Urgency Summary</h3>
          <div style={{ display: 'grid', gap: '0.5rem' }}>
            <div className="diq-banner diq-banner-danger" style={{ marginBottom: 0 }}>
              <span style={{ fontWeight: 600 }}>Overdue Open Cases</span>
              <span style={{ fontVariantNumeric: 'tabular-nums', fontWeight: 700 }}>
                {String(disputeAnalytics.overdueOpenCases)}
              </span>
            </div>

            <div className="diq-banner diq-banner-warning" style={{ marginBottom: 0 }}>
              <span style={{ fontWeight: 600 }}>Due Within 24h</span>
              <span style={{ fontVariantNumeric: 'tabular-nums', fontWeight: 700 }}>
                {String(disputeAnalytics.dueWithin24hCases)}
              </span>
            </div>

            <div className="diq-banner diq-banner-success" style={{ marginBottom: 0 }}>
              <span style={{ fontWeight: 600 }}>On Track Open Cases</span>
              <span style={{ fontVariantNumeric: 'tabular-nums', fontWeight: 700 }}>
                {String(onTrackOpenCases)}
              </span>
            </div>
          </div>
        </div>

        <div className="diq-card" style={{ display: 'grid', gap: '0.65rem' }}>
          <h3 style={{ fontSize: '0.9375rem', fontWeight: 600, margin: 0 }}>State Breakdown</h3>
          <div style={{ display: 'grid', gap: '0.55rem' }}>
            {ORDERED_STATES.map((stateName) => {
              const count = disputeAnalytics.stateCounts[stateName] ?? 0;
              const share =
                disputeAnalytics.totalCases > 0 ? count / disputeAnalytics.totalCases : 0;
              const pct = Math.min(100, Math.round(share * 1000) / 10);
              const tone = getStateBarTone(stateName);
              return (
                <div key={stateName} className="diq-prop-bar">
                  <span
                    className="diq-mono"
                    style={{
                      fontSize: '0.75rem',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                    title={stateName}
                  >
                    {stateName}
                  </span>
                  <div className="diq-prop-bar-track" aria-hidden="true">
                    <div
                      className="diq-prop-bar-fill"
                      data-tone={tone}
                      style={{ width: `${String(pct)}%` }}
                    />
                  </div>
                  <span
                    style={{
                      fontVariantNumeric: 'tabular-nums',
                      textAlign: 'right',
                      fontSize: '0.75rem',
                      whiteSpace: 'nowrap',
                      color: count > 0 ? 'var(--diq-text)' : 'var(--diq-muted)',
                      fontWeight: count > 0 ? 600 : 400,
                    }}
                  >
                    {String(count)} ({formatPercent(share)})
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
