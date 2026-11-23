import type { DisputeState } from '../types/dispute';

/**
 * Frontend mirror of {@code io.disputeiq.dispute.domain.DisputeState} transition table.
 */
export const ALLOWED_TRANSITIONS: Readonly<Record<DisputeState, readonly DisputeState[]>> = {
  FILED: ['EVIDENCE_COLLECTION', 'EXPIRED'],
  EVIDENCE_COLLECTION: ['AI_TRIAGE', 'EXPIRED'],
  AI_TRIAGE: ['EVIDENCE_COLLECTION', 'AWAITING_REVIEW'],
  AWAITING_REVIEW: ['RESPONDED', 'ACCEPTED_LIABILITY'],
  RESPONDED: ['WON', 'LOST'],
  ACCEPTED_LIABILITY: [],
  WON: [],
  LOST: [],
  EXPIRED: [],
};

const PRE_REVIEW_STATES: ReadonlySet<DisputeState> = new Set([
  'FILED',
  'EVIDENCE_COLLECTION',
  'AI_TRIAGE',
]);

const POST_REVIEW_STATES: ReadonlySet<DisputeState> = new Set([
  'RESPONDED',
  'ACCEPTED_LIABILITY',
  'WON',
  'LOST',
  'EXPIRED',
]);

const TERMINAL_STATES: ReadonlySet<DisputeState> = new Set([
  'ACCEPTED_LIABILITY',
  'WON',
  'LOST',
  'EXPIRED',
]);

export function canTransition(from: DisputeState, to: DisputeState): boolean {
  return ALLOWED_TRANSITIONS[from].includes(to);
}

export function getPathToAwaitingReview(current: DisputeState): readonly DisputeState[] {
  switch (current) {
    case 'FILED':
      return ['EVIDENCE_COLLECTION', 'AI_TRIAGE', 'AWAITING_REVIEW'];
    case 'EVIDENCE_COLLECTION':
      return ['AI_TRIAGE', 'AWAITING_REVIEW'];
    case 'AI_TRIAGE':
      return ['AWAITING_REVIEW'];
    case 'AWAITING_REVIEW':
    case 'RESPONDED':
    case 'ACCEPTED_LIABILITY':
    case 'WON':
    case 'LOST':
    case 'EXPIRED':
      return [];
  }
}

export function isPreReviewState(state: DisputeState): boolean {
  return PRE_REVIEW_STATES.has(state);
}

export function isPostReviewState(state: DisputeState): boolean {
  return POST_REVIEW_STATES.has(state);
}

export function isTerminalState(state: DisputeState): boolean {
  return TERMINAL_STATES.has(state);
}
