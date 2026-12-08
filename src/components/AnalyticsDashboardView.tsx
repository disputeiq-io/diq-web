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

  const tokenBarColor =
    tokenUsageRatio >= 0.9
      ? 'var(--diq-danger)'
      : tokenUsageRatio >= 0.7
        ? 'var(--diq-warning)'
        : 'var(--diq-success)';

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
    <section aria-labelledby="analytics-heading" style={{ display: 'grid', gap: '1rem' }}>
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: '0.75rem',
        }}
      >
        <div>
          <h2 id="analytics-heading" style={{ fontSize: '1.125rem', fontWeight: 600, margin: 0 }}>
            Analytics &amp; Recovery — {tenantName}
          </h2>
          <p style={{ margin: '0.2rem 0 0', fontSize: '0.8125rem', color: 'var(--diq-muted)' }}>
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

      <div className="diq-kpi-grid">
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
          <span
            className="diq-pill"
            style={{
              borderColor: tokenBarColor,
              color: tokenBarColor,
              fontWeight: 600,
            }}
          >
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
          style={{
            width: '100%',
            height: 12,
            borderRadius: 999,
            backgroundColor: 'var(--diq-bg)',
            border: '1px solid var(--diq-border)',
            overflow: 'hidden',
          }}
        >
          <div
            style={{
              width: `${String(Math.min(100, tokenUsageRatio * 100))}%`,
              height: '100%',
              backgroundColor: tokenBarColor,
              transition: 'width 180ms ease',
            }}
          />
        </div>
      </div>

      <div className="diq-split-2">
        <div className="diq-card" style={{ display: 'grid', gap: '0.65rem' }}>
          <h3 style={{ fontSize: '0.9375rem', fontWeight: 600, margin: 0 }}>SLA Urgency Summary</h3>
          <div style={{ display: 'grid', gap: '0.5rem' }}>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                padding: '0.55rem 0.75rem',
                borderRadius: 6,
                border: '1px solid var(--diq-danger)',
                color: 'var(--diq-danger)',
                fontSize: '0.84375rem',
                fontWeight: 600,
              }}
            >
              <span>Overdue Open Cases</span>
              <span style={{ fontVariantNumeric: 'tabular-nums' }}>
                {String(disputeAnalytics.overdueOpenCases)}
              </span>
            </div>

            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                padding: '0.55rem 0.75rem',
                borderRadius: 6,
                border: '1px solid var(--diq-warning)',
                color: 'var(--diq-warning)',
                fontSize: '0.84375rem',
                fontWeight: 600,
              }}
            >
              <span>Due Within 24h</span>
              <span style={{ fontVariantNumeric: 'tabular-nums' }}>
                {String(disputeAnalytics.dueWithin24hCases)}
              </span>
            </div>

            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                padding: '0.55rem 0.75rem',
                borderRadius: 6,
                border: '1px solid var(--diq-success)',
                color: 'var(--diq-success)',
                fontSize: '0.84375rem',
                fontWeight: 600,
              }}
            >
              <span>On Track Open Cases</span>
              <span style={{ fontVariantNumeric: 'tabular-nums' }}>{String(onTrackOpenCases)}</span>
            </div>
          </div>
        </div>

        <div className="diq-card" style={{ display: 'grid', gap: '0.65rem' }}>
          <h3 style={{ fontSize: '0.9375rem', fontWeight: 600, margin: 0 }}>State Breakdown</h3>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.8125rem' }}>
              <thead>
                <tr style={{ borderBottom: '1px solid var(--diq-border)', textAlign: 'left' }}>
                  <th scope="col" style={{ padding: '0.45rem 0.5rem' }}>
                    Dispute State
                  </th>
                  <th scope="col" style={{ padding: '0.45rem 0.5rem', textAlign: 'right' }}>
                    Count
                  </th>
                  <th scope="col" style={{ padding: '0.45rem 0.5rem', textAlign: 'right' }}>
                    Share
                  </th>
                </tr>
              </thead>
              <tbody>
                {ORDERED_STATES.map((stateName) => {
                  const count = disputeAnalytics.stateCounts[stateName] ?? 0;
                  const share =
                    disputeAnalytics.totalCases > 0 ? count / disputeAnalytics.totalCases : 0;
                  return (
                    <tr key={stateName} style={{ borderBottom: '1px solid var(--diq-border)' }}>
                      <td style={{ padding: '0.45rem 0.5rem', fontFamily: 'monospace' }}>
                        {stateName}
                      </td>
                      <td
                        style={{
                          padding: '0.45rem 0.5rem',
                          textAlign: 'right',
                          fontVariantNumeric: 'tabular-nums',
                          fontWeight: count > 0 ? 600 : 400,
                        }}
                      >
                        {String(count)}
                      </td>
                      <td
                        style={{
                          padding: '0.45rem 0.5rem',
                          textAlign: 'right',
                          fontVariantNumeric: 'tabular-nums',
                          color: 'var(--diq-muted)',
                        }}
                      >
                        {formatPercent(share)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </section>
  );
}
