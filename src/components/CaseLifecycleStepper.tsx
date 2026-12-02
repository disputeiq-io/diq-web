import type { DisputeCase, DisputeState } from '../types/dispute';
import { isPreReviewState } from '../utils/disputeStateMachine';

export interface CaseLifecycleStepperProps {
  readonly dispute: DisputeCase;
  readonly isAdvancing: boolean;
  readonly canSettleOutcome?: boolean;
  readonly onAdvanceToAwaitingReview: (caseId: string) => void;
  readonly onTransitionState: (caseId: string, targetState: DisputeState) => void;
}

const STAGE_ORDER: Readonly<Record<DisputeState, number>> = {
  FILED: 0,
  EVIDENCE_COLLECTION: 1,
  AI_TRIAGE: 2,
  AWAITING_REVIEW: 3,
  RESPONDED: 4,
  ACCEPTED_LIABILITY: 4,
  WON: 5,
  LOST: 5,
  EXPIRED: 2,
};

function buildLifecycleStages(currentState: DisputeState): readonly DisputeState[] {
  const decisionStage: DisputeState =
    currentState === 'ACCEPTED_LIABILITY' ? 'ACCEPTED_LIABILITY' : 'RESPONDED';
  const outcomeStage: DisputeState = currentState === 'LOST' ? 'LOST' : 'WON';

  if (currentState === 'ACCEPTED_LIABILITY') {
    return ['FILED', 'EVIDENCE_COLLECTION', 'AI_TRIAGE', 'AWAITING_REVIEW', decisionStage];
  }

  return [
    'FILED',
    'EVIDENCE_COLLECTION',
    'AI_TRIAGE',
    'AWAITING_REVIEW',
    decisionStage,
    outcomeStage,
  ];
}

export function CaseLifecycleStepper({
  dispute,
  isAdvancing,
  canSettleOutcome = true,
  onAdvanceToAwaitingReview,
  onTransitionState,
}: CaseLifecycleStepperProps) {
  const stages = buildLifecycleStages(dispute.state);
  const currentRank = STAGE_ORDER[dispute.state];
  const isExpired = dispute.state === 'EXPIRED';

  return (
    <section
      aria-label="Case Lifecycle Stepper"
      style={{
        border: '1px solid var(--diq-border)',
        borderRadius: 8,
        backgroundColor: 'var(--diq-surface)',
        padding: '0.65rem 0.875rem',
        marginBottom: '0.75rem',
        display: 'grid',
        gap: '0.5rem',
      }}
    >
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: '0.75rem',
        }}
      >
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.5rem' }}>
          <strong style={{ fontSize: '0.875rem' }}>
            {dispute.externalReference} · {dispute.merchantName}
          </strong>
          <span
            aria-live="polite"
            style={{
              border: '1px solid var(--diq-accent)',
              borderRadius: 999,
              padding: '0.15rem 0.6rem',
              fontSize: '0.75rem',
              fontWeight: 600,
              backgroundColor: 'rgba(37, 99, 235, 0.1)',
            }}
          >
            Current State: {dispute.state}
          </span>
          {isExpired ? (
            <span
              style={{
                border: '1px solid var(--diq-danger)',
                borderRadius: 999,
                padding: '0.15rem 0.6rem',
                fontSize: '0.75rem',
                fontWeight: 600,
                color: 'var(--diq-danger)',
              }}
            >
              EXPIRED
            </span>
          ) : null}
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
          {isPreReviewState(dispute.state) ? (
            <button
              type="button"
              disabled={isAdvancing}
              onClick={() => {
                onAdvanceToAwaitingReview(dispute.id);
              }}
              style={{
                padding: '0.35rem 0.7rem',
                borderRadius: 6,
                border: 'none',
                backgroundColor: 'var(--diq-accent)',
                color: '#ffffff',
                fontSize: '0.75rem',
                fontWeight: 600,
                cursor: isAdvancing ? 'wait' : 'pointer',
                opacity: isAdvancing ? 0.7 : 1,
              }}
            >
              {isAdvancing ? 'Advancing...' : 'Advance to Awaiting Review'}
            </button>
          ) : null}

          {dispute.state === 'RESPONDED' ? (
            <>
              <button
                type="button"
                disabled={!canSettleOutcome}
                title={canSettleOutcome ? undefined : 'Requires TEAM_LEAD role'}
                onClick={() => {
                  onTransitionState(dispute.id, 'WON');
                }}
                style={{
                  padding: '0.3rem 0.65rem',
                  borderRadius: 6,
                  border: '1px solid var(--diq-success)',
                  backgroundColor: 'rgba(21, 128, 61, 0.12)',
                  color: 'var(--diq-success)',
                  fontSize: '0.75rem',
                  fontWeight: 600,
                  cursor: canSettleOutcome ? 'pointer' : 'not-allowed',
                  opacity: canSettleOutcome ? 1 : 0.5,
                }}
              >
                Mark WON
              </button>
              <button
                type="button"
                disabled={!canSettleOutcome}
                title={canSettleOutcome ? undefined : 'Requires TEAM_LEAD role'}
                onClick={() => {
                  onTransitionState(dispute.id, 'LOST');
                }}
                style={{
                  padding: '0.3rem 0.65rem',
                  borderRadius: 6,
                  border: '1px solid var(--diq-danger)',
                  backgroundColor: 'rgba(185, 28, 28, 0.1)',
                  color: 'var(--diq-danger)',
                  fontSize: '0.75rem',
                  fontWeight: 600,
                  cursor: canSettleOutcome ? 'pointer' : 'not-allowed',
                  opacity: canSettleOutcome ? 1 : 0.5,
                }}
              >
                Mark LOST
              </button>
              {!canSettleOutcome ? (
                <span
                  style={{
                    fontSize: '0.75rem',
                    color: 'var(--diq-muted)',
                    alignSelf: 'center',
                  }}
                >
                  Requires TEAM_LEAD role
                </span>
              ) : null}
            </>
          ) : null}
        </div>
      </div>

      <ol
        style={{
          listStyle: 'none',
          margin: 0,
          padding: 0,
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          gap: '0.375rem',
          fontSize: '0.75rem',
        }}
      >
        {stages.map((stage, index) => {
          const isActive = !isExpired && dispute.state === stage;
          const isCompleted = !isExpired && currentRank > index;
          return (
            <li
              key={stage}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.375rem',
              }}
            >
              <span
                style={{
                  border: isActive
                    ? '1.5px solid var(--diq-accent)'
                    : '1px solid var(--diq-border)',
                  borderRadius: 6,
                  padding: '0.2rem 0.5rem',
                  fontWeight: isActive ? 700 : 500,
                  backgroundColor: isActive
                    ? 'rgba(37, 99, 235, 0.14)'
                    : isCompleted
                      ? 'rgba(21, 128, 61, 0.1)'
                      : 'var(--diq-bg)',
                  color: isCompleted && !isActive ? 'var(--diq-success)' : 'var(--diq-text)',
                }}
              >
                {isCompleted ? '✓ ' : ''}
                {stage}
              </span>
              {index < stages.length - 1 ? (
                <span aria-hidden="true" style={{ color: 'var(--diq-muted)' }}>
                  →
                </span>
              ) : null}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
