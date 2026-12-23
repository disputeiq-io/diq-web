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
    <section aria-label="Case Lifecycle Stepper" className="diq-stepper">
      <div className="diq-stepper-header">
        <div className="diq-stepper-meta">
          <strong className="diq-stepper-title">
            {dispute.externalReference} · {dispute.merchantName}
          </strong>
          <span aria-live="polite" className="diq-pill diq-pill-accent">
            Current State: {dispute.state}
          </span>
          {isExpired ? <span className="diq-pill diq-pill-danger">EXPIRED</span> : null}
        </div>

        <div className="diq-stepper-actions">
          {isPreReviewState(dispute.state) ? (
            <button
              type="button"
              className="diq-btn-primary diq-btn-sm"
              disabled={isAdvancing}
              onClick={() => {
                onAdvanceToAwaitingReview(dispute.id);
              }}
            >
              {isAdvancing ? 'Advancing...' : 'Advance to Awaiting Review'}
            </button>
          ) : null}

          {dispute.state === 'RESPONDED' ? (
            <>
              <button
                type="button"
                className="diq-btn diq-btn-sm diq-btn-success-outline"
                disabled={!canSettleOutcome}
                title={canSettleOutcome ? undefined : 'Requires TEAM_LEAD role'}
                onClick={() => {
                  onTransitionState(dispute.id, 'WON');
                }}
              >
                Mark WON
              </button>
              <button
                type="button"
                className="diq-btn diq-btn-sm diq-btn-danger-outline"
                disabled={!canSettleOutcome}
                title={canSettleOutcome ? undefined : 'Requires TEAM_LEAD role'}
                onClick={() => {
                  onTransitionState(dispute.id, 'LOST');
                }}
              >
                Mark LOST
              </button>
              {!canSettleOutcome ? (
                <span className="diq-stepper-note">Requires TEAM_LEAD role</span>
              ) : null}
            </>
          ) : null}
        </div>
      </div>

      <ol className="diq-stepper-list">
        {stages.map((stage, index) => {
          const isActive = !isExpired && dispute.state === stage;
          const isCompleted = !isExpired && currentRank > index;
          const stageState = isActive ? 'active' : isCompleted ? 'completed' : 'pending';
          return (
            <li key={stage} className="diq-stepper-item">
              <span className="diq-stepper-stage" data-stage-state={stageState}>
                {isCompleted ? '✓ ' : ''}
                {stage}
              </span>
              {index < stages.length - 1 ? (
                <span aria-hidden="true" className="diq-stepper-arrow">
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
