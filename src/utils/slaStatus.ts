import type { DisputeState } from '../types/dispute';

export type SlaTone = 'closed' | 'expired' | 'critical' | 'warning' | 'ok';

export interface SlaStatus {
  readonly symbol: string;
  readonly label: string;
  readonly tone: SlaTone;
}

const CLOSED_STATES: ReadonlySet<DisputeState> = new Set([
  'WON',
  'LOST',
  'ACCEPTED_LIABILITY',
  'RESPONDED',
]);

const HOUR_MS = 60 * 60 * 1000;

export function computeSlaStatus(
  responseDeadline: string,
  state: DisputeState,
  referenceNowMs: number = Date.now(),
): SlaStatus {
  if (CLOSED_STATES.has(state)) {
    return { symbol: '✓', label: 'Closed', tone: 'closed' };
  }
  if (state === 'EXPIRED') {
    return { symbol: '!', label: 'Expired', tone: 'expired' };
  }

  const deadlineMs = Date.parse(responseDeadline);
  if (Number.isNaN(deadlineMs)) {
    return { symbol: '●', label: 'On Track', tone: 'ok' };
  }

  const remainingMs = deadlineMs - referenceNowMs;
  if (remainingMs <= 0) {
    return { symbol: '!', label: 'Expired', tone: 'expired' };
  }
  if (remainingMs < 24 * HOUR_MS) {
    return { symbol: '▲', label: '< 24h', tone: 'critical' };
  }
  if (remainingMs < 72 * HOUR_MS) {
    return { symbol: '◆', label: '< 72h', tone: 'warning' };
  }
  return { symbol: '●', label: 'On Track', tone: 'ok' };
}
