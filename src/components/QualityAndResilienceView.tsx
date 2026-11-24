import { type SyntheticEvent, useState } from 'react';

import type { EvalSuiteReport, StormSimulationReport } from '../types/dispute';

export interface QualityAndResilienceViewProps {
  readonly evalReport: EvalSuiteReport | null;
  readonly isRunningEvals: boolean;
  readonly stormReport: StormSimulationReport | null;
  readonly isRunningStorm: boolean;
  readonly onRunGoldenEvals: () => void;
  readonly onRunDuplicateStorm: (uniqueDisputes: number, retriesPerDispute: number) => void;
}

const STORM_PRESETS: readonly {
  readonly label: string;
  readonly uniqueDisputes: number;
  readonly retriesPerDispute: number;
}[] = [
  { label: 'Quick Smoke (10 × 5)', uniqueDisputes: 10, retriesPerDispute: 5 },
  { label: 'Burst Test (25 × 5)', uniqueDisputes: 25, retriesPerDispute: 5 },
  { label: 'Stress Storm (50 × 10)', uniqueDisputes: 50, retriesPerDispute: 10 },
];

export function QualityAndResilienceView({
  evalReport,
  isRunningEvals,
  stormReport,
  isRunningStorm,
  onRunGoldenEvals,
  onRunDuplicateStorm,
}: QualityAndResilienceViewProps) {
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
    <section aria-labelledby="lab-heading" style={{ display: 'grid', gap: '1.25rem' }}>
      <div>
        <h2 id="lab-heading" style={{ fontSize: '1.125rem', fontWeight: 600, margin: 0 }}>
          AI Quality Gate &amp; Duplicate-Storm Resilience Lab
        </h2>
        <p style={{ margin: '0.25rem 0 0', fontSize: '0.8125rem', color: 'var(--diq-muted)' }}>
          Run the CI Golden Evaluation Suite against the 6-node LangGraph4j pipeline and stress-test
          PostgreSQL/Gateway idempotency under Java 21 virtual-thread duplicate storms.
        </p>
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(380px, 1fr))',
          gap: '1.25rem',
          alignItems: 'start',
        }}
      >
        <div
          style={{
            border: '1px solid var(--diq-border)',
            borderRadius: 8,
            backgroundColor: 'var(--diq-surface)',
            padding: '1rem',
            display: 'grid',
            gap: '0.875rem',
          }}
        >
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: '0.75rem',
              flexWrap: 'wrap',
            }}
          >
            <div>
              <h3 style={{ fontSize: '0.9375rem', fontWeight: 600, margin: 0 }}>
                Golden AI Evaluation Harness (CI Regression Gate)
              </h3>
              <p
                style={{ margin: '0.2rem 0 0', fontSize: '0.78125rem', color: 'var(--diq-muted)' }}
              >
                Executes <code>POST /api/v1/agent/evals/run</code> across 6 reason-code scenarios.
              </p>
            </div>
            <button
              type="button"
              disabled={isRunningEvals}
              onClick={onRunGoldenEvals}
              style={{
                padding: '0.45rem 0.85rem',
                borderRadius: 6,
                border: 'none',
                backgroundColor: 'var(--diq-accent)',
                color: '#ffffff',
                fontWeight: 600,
                cursor: isRunningEvals ? 'wait' : 'pointer',
                opacity: isRunningEvals ? 0.7 : 1,
              }}
            >
              {isRunningEvals ? 'Running Evals...' : 'Run Golden AI Eval Suite'}
            </button>
          </div>

          {evalReport === null ? (
            <p style={{ margin: 0, fontSize: '0.8125rem', color: 'var(--diq-muted)' }}>
              Click <strong>Run Golden AI Eval Suite</strong> above to evaluate decision accuracy,
              hybrid Recall@5, citation precision, and groundedness.
            </p>
          ) : (
            <>
              <div
                style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', fontSize: '0.75rem' }}
              >
                <span
                  style={{
                    border: evalReport.passedGate ? '1px solid #15803d' : '1px solid #b91c1c',
                    backgroundColor: evalReport.passedGate
                      ? 'rgba(21, 128, 61, 0.12)'
                      : 'rgba(185, 28, 28, 0.1)',
                    color: evalReport.passedGate ? '#15803d' : '#b91c1c',
                    borderRadius: 6,
                    padding: '0.2rem 0.55rem',
                    fontWeight: 700,
                  }}
                >
                  Gate: {evalReport.passedGate ? 'PASSED' : 'FAILED'}
                </span>
                <span
                  style={{
                    border: '1px solid var(--diq-border)',
                    borderRadius: 6,
                    padding: '0.2rem 0.5rem',
                  }}
                >
                  Cases: {String(evalReport.totalCases)}
                </span>
                <span
                  style={{
                    border: '1px solid var(--diq-border)',
                    borderRadius: 6,
                    padding: '0.2rem 0.5rem',
                  }}
                >
                  Decision Accuracy: {(evalReport.decisionAccuracy * 100).toFixed(0)}%
                </span>
                <span
                  style={{
                    border: '1px solid var(--diq-border)',
                    borderRadius: 6,
                    padding: '0.2rem 0.5rem',
                  }}
                >
                  Recall@5: {(evalReport.retrievalRecallAt5 * 100).toFixed(0)}%
                </span>
                <span
                  style={{
                    border: '1px solid var(--diq-border)',
                    borderRadius: 6,
                    padding: '0.2rem 0.5rem',
                  }}
                >
                  Citation Precision: {(evalReport.citationPrecision * 100).toFixed(0)}%
                </span>
                <span
                  style={{
                    border: '1px solid var(--diq-border)',
                    borderRadius: 6,
                    padding: '0.2rem 0.5rem',
                  }}
                >
                  Avg Groundedness: {(evalReport.averageGroundedness * 100).toFixed(0)}%
                </span>
              </div>

              <div style={{ overflowX: 'auto' }}>
                <table
                  style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.78125rem' }}
                >
                  <thead>
                    <tr style={{ borderBottom: '1px solid var(--diq-border)', textAlign: 'left' }}>
                      <th scope="col" style={{ padding: '0.45rem 0.5rem' }}>
                        Case Key
                      </th>
                      <th scope="col" style={{ padding: '0.45rem 0.5rem' }}>
                        Expected → Actual
                      </th>
                      <th scope="col" style={{ padding: '0.45rem 0.5rem' }}>
                        Rule Hit
                      </th>
                      <th scope="col" style={{ padding: '0.45rem 0.5rem' }}>
                        Grounded
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {evalReport.caseResults.map((row) => (
                      <tr key={row.caseKey} style={{ borderBottom: '1px solid var(--diq-border)' }}>
                        <td style={{ padding: '0.45rem 0.5rem', fontFamily: 'monospace' }}>
                          {row.caseKey}
                        </td>
                        <td style={{ padding: '0.45rem 0.5rem' }}>
                          {row.decisionMatched ? '✓ ' : '✕ '}
                          <code>{row.actualDecision}</code>
                        </td>
                        <td style={{ padding: '0.45rem 0.5rem' }}>
                          {row.expectedRuleRetrieved ? 'Yes' : 'No'}
                        </td>
                        <td style={{ padding: '0.45rem 0.5rem' }}>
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

        <div
          style={{
            border: '1px solid var(--diq-border)',
            borderRadius: 8,
            backgroundColor: 'var(--diq-surface)',
            padding: '1rem',
            display: 'grid',
            gap: '0.875rem',
          }}
        >
          <div>
            <h3 style={{ fontSize: '0.9375rem', fontWeight: 600, margin: 0 }}>
              Duplicate-Storm Resilience Lab (Network Simulator)
            </h3>
            <p style={{ margin: '0.2rem 0 0', fontSize: '0.78125rem', color: 'var(--diq-muted)' }}>
              Fires concurrent duplicate delivery retries on Java 21 virtual threads through{' '}
              <code>POST /api/v1/simulator/duplicate-storm</code>.
            </p>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem' }}>
            {STORM_PRESETS.map((preset) => (
              <button
                key={preset.label}
                type="button"
                disabled={isRunningStorm}
                onClick={() => {
                  setUniqueDisputesInput(String(preset.uniqueDisputes));
                  setRetriesInput(String(preset.retriesPerDispute));
                  onRunDuplicateStorm(preset.uniqueDisputes, preset.retriesPerDispute);
                }}
                style={{
                  padding: '0.3rem 0.6rem',
                  fontSize: '0.75rem',
                  borderRadius: 6,
                  border: '1px solid var(--diq-border)',
                  backgroundColor: 'var(--diq-bg)',
                  color: 'var(--diq-text)',
                  cursor: isRunningStorm ? 'wait' : 'pointer',
                }}
              >
                {preset.label}
              </button>
            ))}
          </div>

          <form
            onSubmit={handleStormSubmit}
            style={{
              display: 'grid',
              gridTemplateColumns: '1fr 1fr auto',
              gap: '0.6rem',
              alignItems: 'end',
            }}
          >
            <div>
              <label
                htmlFor="storm-unique-disputes"
                style={{ display: 'block', fontSize: '0.75rem', marginBottom: 4 }}
              >
                Unique Disputes
              </label>
              <input
                id="storm-unique-disputes"
                type="number"
                min={1}
                max={200}
                value={uniqueDisputesInput}
                onChange={(e) => {
                  setUniqueDisputesInput(e.target.value);
                }}
                style={{ width: '100%', padding: '0.38rem 0.5rem', boxSizing: 'border-box' }}
              />
            </div>

            <div>
              <label
                htmlFor="storm-retries-per-dispute"
                style={{ display: 'block', fontSize: '0.75rem', marginBottom: 4 }}
              >
                Retries per Dispute
              </label>
              <input
                id="storm-retries-per-dispute"
                type="number"
                min={1}
                max={25}
                value={retriesInput}
                onChange={(e) => {
                  setRetriesInput(e.target.value);
                }}
                style={{ width: '100%', padding: '0.38rem 0.5rem', boxSizing: 'border-box' }}
              />
            </div>

            <button
              type="submit"
              disabled={isRunningStorm}
              style={{
                padding: '0.45rem 0.85rem',
                borderRadius: 6,
                border: 'none',
                backgroundColor: 'var(--diq-accent)',
                color: '#ffffff',
                fontWeight: 600,
                cursor: isRunningStorm ? 'wait' : 'pointer',
                opacity: isRunningStorm ? 0.7 : 1,
              }}
            >
              {isRunningStorm ? 'Simulating...' : 'Launch Duplicate Storm'}
            </button>
          </form>

          {stormReport === null ? (
            <p style={{ margin: 0, fontSize: '0.8125rem', color: 'var(--diq-muted)' }}>
              Choose a storm preset or enter custom concurrency parameters to verify zero-duplicate
              ingestion under replay storms.
            </p>
          ) : (
            <div
              style={{
                border: '1px solid var(--diq-border)',
                borderRadius: 6,
                backgroundColor: 'var(--diq-bg)',
                padding: '0.75rem',
                display: 'grid',
                gap: '0.5rem',
                fontSize: '0.8125rem',
              }}
            >
              <div
                style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', fontSize: '0.75rem' }}
              >
                <span
                  style={{
                    border: zeroDuplicates ? '1px solid #15803d' : '1px solid #b91c1c',
                    backgroundColor: zeroDuplicates
                      ? 'rgba(21, 128, 61, 0.12)'
                      : 'rgba(185, 28, 28, 0.1)',
                    color: zeroDuplicates ? '#15803d' : '#b91c1c',
                    borderRadius: 6,
                    padding: '0.2rem 0.55rem',
                    fontWeight: 700,
                  }}
                >
                  {zeroDuplicates ? 'ZERO DUPLICATES VERIFIED' : 'DUPLICATE MISMATCH'}
                </span>
                <span
                  style={{
                    border: '1px solid var(--diq-border)',
                    borderRadius: 6,
                    padding: '0.2rem 0.5rem',
                    fontWeight: 600,
                  }}
                >
                  Java 21 Virtual Threads:{' '}
                  {stormReport.executedOnVirtualThreads ? 'ACTIVE' : 'DISABLED'}
                </span>
              </div>

              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(2, minmax(140px, 1fr))',
                  gap: '0.45rem',
                }}
              >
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
      </div>
    </section>
  );
}
