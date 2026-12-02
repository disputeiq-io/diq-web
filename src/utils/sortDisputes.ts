import type { DisputeCase } from '../types/dispute';

export type QueueSortMode =
  'none' | 'amount-asc' | 'amount-desc' | 'deadline-asc' | 'deadline-desc';

export function sortDisputes(
  disputes: readonly DisputeCase[],
  sortMode: QueueSortMode,
): readonly DisputeCase[] {
  if (sortMode === 'none') {
    return disputes;
  }
  const copy = [...disputes];
  copy.sort((a, b) => {
    if (sortMode === 'amount-asc') {
      return a.amountCents - b.amountCents;
    }
    if (sortMode === 'amount-desc') {
      return b.amountCents - a.amountCents;
    }
    const timeA = Date.parse(a.responseDeadline);
    const timeB = Date.parse(b.responseDeadline);
    const safeA = Number.isNaN(timeA) ? 0 : timeA;
    const safeB = Number.isNaN(timeB) ? 0 : timeB;
    return sortMode === 'deadline-asc' ? safeA - safeB : safeB - safeA;
  });
  return copy;
}
