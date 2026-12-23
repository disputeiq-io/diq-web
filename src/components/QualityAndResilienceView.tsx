import { type SyntheticEvent, useState } from 'react';

import type {
  EvalSuiteReport,
  FeedbackCandidate,
  GoldenEvalCandidate,
  StormSimulationReport,
} from '../types/dispute';

export interface QualityAndResilienceViewProps {
  readonly evalReport: EvalSuiteReport | null;
  readonly isRunningEvals: boolean;
  readonly stormReport: StormSimulationReport | null;
  readonly isRunningStorm: boolean;
  readonly feedbackCandidates?: readonly FeedbackCandidate[];
  readonly isLoadingCandidates?: boolean;
  readonly isExportingCandidates?: boolean;
  readonly lastExportedCandidates?: readonly GoldenEvalCandidate[] | null;
  readonly promotedRuleCodes?: ReadonlySet<string>;
  readonly onRunGoldenEvals: (includeReviewedCases?: boolean) => void;
  readonly onRunDuplicateStorm: (uniqueDisputes: number, retriesPerDispute: number) => void;
  readonly onRefreshFeedbackCandidates?: () => void;
  readonly onPromoteFeedbackCandidate?: (candidate: FeedbackCandidate) => void;
  readonly onExportEvalCandidates?: () => void;
}

type QualityTab = 'evals' | 'storm';

const STORM_PRESETS: readonly {
  readonly label: string;
  readonly uniqueDisputes: number;
  readonly retriesPerDispute: number;
}[] = [
  { label: 'Quick Smoke (10 x 5)', uniqueDisputes: 10, retriesPerDispute: 5 },
  { label: 'Burst Test (25 x 5)', uniqueDisputes: 25, retriesPerDispute: 5 },
  { label: 'Stress Storm (50 x 10)', uniqueDisputes: 50, retriesPerDispute: 10 },
];

export function QualityAndResilienceView({
  evalReport,
  isRunningEvals,
  stormReport,
  isRunningStorm,
  feedbackCandidates = [],
  isLoadingCandidates = false,
  isExportingCandidates = false,
  lastExportedCandidates = null,
  promotedRuleCodes,
  onRunGoldenEvals,
  onRunDuplicateStorm,
  onRefreshFeedbackCandidates,
  onPromoteFeedbackCandidate,
  onExportEvalCandidates,
}: QualityAndResilienceViewProps) {
  const [activeTab, setActiveTab] = useState<QualityTab>('evals');
  const [includeReviewedCases, setIncludeReviewedCases] = useState(false);
  const [locallyPromotedIds, setLocallyPromotedIds] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  const [uniqueDisputesInput, setUniqueDisputesInput] = useState('15');
  const [retriesInput, setRetriesInput] = useState('5');

  function handleStormSubmit(event: SyntheticEvent<HTMLFormElement>) {
    event.preventDefault();
    const uniqueDisputes = Number.parseInt(uniqueDisputesInput, 10);
    const retriesPerDispute = Number.parseInt(retriesInput, 10);
    if (
      !Number.isFinite(uniqueDisputes) ||
      !Number.isFinite(retriesPerDispute) ||
      uniqueDisputes <= 0 ||
      retriesPerDispute <= 0
    ) {
      return;
    }
    onRunDuplicateStorm(uniqueDisputes, retriesPerDispute);
  }

  const zeroDuplicates =
    stormReport !== null && stormReport.distinctCaseIdsObserved === stormReport.uniqueDisputes;
  const throughput =
    stormReport !== null && stormReport.durationMs > 0
      ? Math.round((stormReport.totalAttempts * 1000) / stormReport.durationMs)
      : (stormReport?.totalAttempts ?? 0);

  return (
    <section aria-labelledby="lab-heading" className="diq-page">
      <div>
        <h2 id="lab-heading" style={{ fontSize: '1.125rem', fontWeight: 600, margin: 0 }}>
          AI Quality Gate &amp; Duplicate-Storm Resilience Lab
        </h2>
        <p
          className="diq-prose"
          style={{ margin: '0.2rem 0 0', fontSize: '0.8125rem', color: 'var(--diq-muted)' }}
        >
          Run the CI Golden Evaluation Suite or stress-test gateway idempotency on Java 21 virtual
          threads.
        </p>
      </div>

      <div role="tablist" aria-label="Quality Lab Views" className="diq-tabs">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'evals'}
          className="diq-tab"
          onClick={() => {
            setActiveTab('evals');
          }}
        >
          Golden AI Eval Gate
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'storm'}
          className="diq-tab"
          onClick={() => {
            setActiveTab('storm');
          }}
        >
          Duplicate-Storm Lab
        </button>
      </div>

      {activeTab === 'evals' ? (
        <div style={{ display: 'grid', gap: '0.875rem' }}>
          <div className="diq-card" style={{ display: 'grid', gap: '0.875rem' }}>
            <div className="diq-page-header" style={{ alignItems: 'center' }}>
              <div>
                <h3 style={{ fontSize: '0.9375rem', fontWeight: 600, margin: 0 }}>
                  Golden AI Evaluation Harness (CI Regression Gate)
                </h3>
                <p
                  style={{
                    margin: '0.2rem 0 0',
                    fontSize: '0.78125rem',
                    color: 'var(--diq-muted)',
                  }}
                >
                  Executes <code>POST /api/v1/agent/evals/run</code> across 6 reason-code scenarios
                  (and optional tenant-reviewed cases).
                </p>
              </div>
              <div
                style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.75rem' }}
              >
                <label
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.4rem',
                    fontSize: '0.78125rem',
                    fontWeight: 500,
                    cursor: 'pointer',
                  }}
                >
                  <input
                    type="checkbox"
                    checked={includeReviewedCases}
                    onChange={(e) => {
                      setIncludeReviewedCases(e.target.checked);
                    }}
                  />
                  Include Reviewed Tenant Cases
                </label>
                <button
                  type="button"
                  disabled={isRunningEvals}
                  onClick={() => {
                    onRunGoldenEvals(includeReviewedCases);
                  }}
                  className="diq-btn-primary"
                  style={{ cursor: isRunningEvals ? 'wait' : 'pointer' }}
                >
                  {isRunningEvals ? 'Running Evals...' : 'Run Golden AI Eval Suite'}
                </button>
              </div>
            </div>

            {evalReport === null ? (
              <div className="diq-empty-state">
                <span>
                  Click <strong>Run Golden AI Eval Suite</strong> above to evaluate decision
                  accuracy, hybrid Recall@5, citation precision, and groundedness.
                </span>
              </div>
            ) : (
              <>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem' }}>
                  <span
                    className={
                      evalReport.passedGate
                        ? 'diq-pill diq-pill-success'
                        : 'diq-pill diq-pill-danger'
                    }
                  >
                    Gate: {evalReport.passedGate ? 'PASSED' : 'FAILED'}
                  </span>
                  <span className="diq-pill">Cases: {String(evalReport.totalCases)}</span>
                  <span className="diq-pill">
                    Decision Accuracy: {(evalReport.decisionAccuracy * 100).toFixed(0)}%
                  </span>
                  <span className="diq-pill">
                    Recall@5: {(evalReport.retrievalRecallAt5 * 100).toFixed(0)}%
                  </span>
                  <span className="diq-pill">
                    Citation Precision: {(evalReport.citationPrecision * 100).toFixed(0)}%
                  </span>
                  <span className="diq-pill">
                    Avg Groundedness: {(evalReport.averageGroundedness * 100).toFixed(0)}%
                  </span>
                </div>

                <div style={{ overflowX: 'auto' }}>
                  <table className="diq-table">
                    <thead>
                      <tr>
                        <th scope="col">Case Key</th>
                        <th scope="col">Expected → Actual</th>
                        <th scope="col">Rule Hit</th>
                        <th scope="col" style={{ textAlign: 'right' }}>
                          Grounded
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {evalReport.caseResults.map((row) => (
                        <tr key={row.caseKey}>
                          <td className="diq-mono">{row.caseKey}</td>
                          <td>
                            {row.decisionMatched ? '✓ ' : '✕ '}
                            <code>{row.actualDecision}</code>
                          </td>
                          <td>{row.expectedRuleRetrieved ? 'Yes' : 'No'}</td>
                          <td style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>
                            {(row.groundednessScore * 100).toFixed(0)}%
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>

          <section
            aria-labelledby="hitl-candidates-heading"
            className="diq-card"
            style={{ display: 'grid', gap: '0.875rem' }}
          >
            <div className="diq-page-header" style={{ alignItems: 'center' }}>
              <div>
                <h3
                  id="hitl-candidates-heading"
                  style={{ fontSize: '0.9375rem', fontWeight: 600, margin: 0 }}
                >
                  HITL Feedback Candidates
                </h3>
                <p
                  className="diq-prose"
                  style={{
                    margin: '0.2rem 0 0',
                    fontSize: '0.78125rem',
                    color: 'var(--diq-muted)',
                  }}
                >
                  Accepted or analyst-edited <code>RESPONDED</code> reviews scrubbed for promotion
                  to the tenant Policy Rulebook or export as golden eval candidates.
                </p>
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem' }}>
                {onRefreshFeedbackCandidates !== undefined ? (
                  <button
                    type="button"
                    className="diq-btn diq-btn-sm"
                    disabled={isLoadingCandidates}
                    onClick={onRefreshFeedbackCandidates}
                  >
                    {isLoadingCandidates ? 'Refreshing...' : 'Refresh Candidates'}
                  </button>
                ) : null}
                {onExportEvalCandidates !== undefined ? (
                  <button
                    type="button"
                    className="diq-btn diq-btn-sm"
                    disabled={isExportingCandidates}
                    onClick={onExportEvalCandidates}
                  >
                    {isExportingCandidates ? 'Exporting...' : 'Export Eval Candidates'}
                  </button>
                ) : null}
              </div>
            </div>

            {lastExportedCandidates !== null ? (
              <div className="diq-banner diq-banner-success" style={{ marginBottom: 0 }}>
                Exported {String(lastExportedCandidates.length)} scrubbed Golden Eval candidate(s).
              </div>
            ) : null}

            {feedbackCandidates.length === 0 ? (
              <div className="diq-empty-state">
                <span>
                  No reviewed <code>RESPONDED</code> HITL feedback candidates available yet for this
                  tenant.
                </span>
              </div>
            ) : (
              <div style={{ display: 'grid', gap: '0.625rem' }}>
                {feedbackCandidates.map((cand) => {
                  const isPromoted =
                    locallyPromotedIds.has(cand.reviewId) ||
                    (promotedRuleCodes?.has(cand.suggestedRuleCode) ?? false);
                  return (
                    <article
                      key={cand.reviewId}
                      style={{
                        border: '1px solid var(--diq-border)',
                        borderRadius: 'var(--diq-radius-sm)',
                        padding: '0.65rem 0.75rem',
                        backgroundColor: 'var(--diq-bg)',
                        display: 'grid',
                        gap: '0.45rem',
                        fontSize: '0.8125rem',
                      }}
                    >
                      <div
                        style={{
                          display: 'flex',
                          flexWrap: 'wrap',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          gap: '0.5rem',
                        }}
                      >
                        <div
                          style={{
                            display: 'flex',
                            flexWrap: 'wrap',
                            gap: '0.4rem',
                            alignItems: 'center',
                          }}
                        >
                          <span className="diq-pill diq-mono" style={{ fontWeight: 600 }}>
                            {cand.suggestedRuleCode}
                          </span>
                          <span className="diq-pill diq-mono">{cand.reasonCode}</span>
                          <span className="diq-pill">{cand.action}</span>
                          <span
                            style={{
                              fontSize: '0.75rem',
                              color: 'var(--diq-muted)',
                              fontVariantNumeric: 'tabular-nums',
                            }}
                          >
                            {cand.charDelta >= 0
                              ? `+${String(cand.charDelta)}`
                              : String(cand.charDelta)}{' '}
                            chars
                          </span>
                        </div>
                        {onPromoteFeedbackCandidate !== undefined ? (
                          <button
                            type="button"
                            className="diq-btn diq-btn-sm"
                            disabled={isPromoted}
                            onClick={() => {
                              onPromoteFeedbackCandidate(cand);
                              setLocallyPromotedIds((prev) => {
                                const next = new Set(prev);
                                next.add(cand.reviewId);
                                return next;
                              });
                            }}
                          >
                            {isPromoted ? 'Promoted' : 'Promote to Rulebook'}
                          </button>
                        ) : null}
                      </div>
                      <div style={{ fontWeight: 600 }}>{cand.suggestedTitle}</div>
                      <p
                        className="diq-prose"
                        style={{ margin: 0, color: 'var(--diq-muted)', lineHeight: 1.45 }}
                      >
                        {cand.scrubbedParagraph}
                      </p>
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      ) : (
        <div className="diq-card" style={{ display: 'grid', gap: '0.875rem' }}>
          <div>
            <h3 style={{ fontSize: '0.9375rem', fontWeight: 600, margin: 0 }}>
              Duplicate-Storm Resilience Lab (Network Simulator)
            </h3>
            <p
              className="diq-prose"
              style={{ margin: '0.2rem 0 0', fontSize: '0.78125rem', color: 'var(--diq-muted)' }}
            >
              Fires concurrent duplicate delivery retries on Java 21 virtual threads through{' '}
              <code>POST /api/v1/simulator/duplicate-storm</code>.
            </p>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem' }}>
            {STORM_PRESETS.map((preset) => (
              <button
                key={preset.label}
                type="button"
                className="diq-btn diq-btn-sm"
                onClick={() => {
                  setUniqueDisputesInput(String(preset.uniqueDisputes));
                  setRetriesInput(String(preset.retriesPerDispute));
                  onRunDuplicateStorm(preset.uniqueDisputes, preset.retriesPerDispute);
                }}
              >
                {preset.label}
              </button>
            ))}
          </div>

          <form
            onSubmit={handleStormSubmit}
            className="diq-storm-form"
            style={{
              maxWidth: '720px',
              width: '100%',
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
              gap: '0.625rem',
              alignItems: 'end',
            }}
          >
            <div>
              <label htmlFor="storm-unique-disputes" className="diq-field-label">
                Unique Disputes
              </label>
              <input
                id="storm-unique-disputes"
                type="number"
                min={1}
                max={200}
                className="diq-input"
                value={uniqueDisputesInput}
                onChange={(e) => {
                  setUniqueDisputesInput(e.target.value);
                }}
              />
            </div>

            <div>
              <label htmlFor="storm-retries-per-dispute" className="diq-field-label">
                Retries / Dispute
              </label>
              <input
                id="storm-retries-per-dispute"
                type="number"
                min={1}
                max={25}
                className="diq-input"
                value={retriesInput}
                onChange={(e) => {
                  setRetriesInput(e.target.value);
                }}
              />
            </div>

            <button
              type="submit"
              disabled={isRunningStorm}
              className="diq-btn-primary"
              style={{ cursor: isRunningStorm ? 'wait' : 'pointer' }}
            >
              {isRunningStorm ? 'Simulating...' : 'Launch Duplicate Storm'}
            </button>
          </form>

          {stormReport === null ? (
            <div className="diq-empty-state">
              Choose a storm preset or enter custom concurrency parameters to verify zero-duplicate
              ingestion under replay storms.
            </div>
          ) : (
            <div
              style={{
                border: '1px solid var(--diq-border)',
                borderRadius: 'var(--diq-radius-sm)',
                backgroundColor: 'var(--diq-bg)',
                padding: '0.75rem',
                display: 'grid',
                gap: '0.5rem',
                fontSize: '0.8125rem',
              }}
            >
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem' }}>
                <span
                  className={
                    zeroDuplicates ? 'diq-pill diq-pill-success' : 'diq-pill diq-pill-danger'
                  }
                >
                  {zeroDuplicates ? 'ZERO DUPLICATES VERIFIED' : 'DUPLICATE MISMATCH'}
                </span>
                <span className="diq-pill" style={{ fontWeight: 600 }}>
                  Java 21 Virtual Threads:{' '}
                  {stormReport.executedOnVirtualThreads ? 'ACTIVE' : 'DISABLED'}
                </span>
              </div>

              <div className="diq-storm-metrics" style={{ fontVariantNumeric: 'tabular-nums' }}>
                <div>
                  Total HTTP Attempts: <strong>{String(stormReport.totalAttempts)}</strong>
                </div>
                <div>
                  2xx Created/Replayed:{' '}
                  <strong>{String(stormReport.createdOrReplayedSuccesses)}</strong>
                </div>
                <div>
                  Unique Disputes Sent: <strong>{String(stormReport.uniqueDisputes)}</strong>
                </div>
                <div>
                  Distinct Case IDs Created:{' '}
                  <strong>{String(stormReport.distinctCaseIdsObserved)}</strong>
                </div>
                <div>
                  Elapsed Time: <strong>{String(stormReport.durationMs)} ms</strong>
                </div>
                <div>
                  Throughput: <strong>{String(throughput)} req/s</strong>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
