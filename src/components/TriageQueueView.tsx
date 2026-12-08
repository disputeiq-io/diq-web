import { type UIEvent, useEffect, useMemo, useRef, useState } from 'react';

import type { DisputeCase, DisputeState, WorkspaceSection } from '../types/dispute';
import { buildAuditCsv, buildAuditJson, triggerBrowserDownload } from '../utils/auditExport';
import { computeSlaStatus } from '../utils/slaStatus';
import { type QueueSortMode, sortDisputes } from '../utils/sortDisputes';

interface StatusMeta {
  readonly label: string;
  readonly symbol: string;
}

const STATUS_META: Readonly<Record<DisputeState, StatusMeta>> = {
  FILED: { label: 'Filed', symbol: '○' },
  EVIDENCE_COLLECTION: { label: 'Evidence Collection', symbol: '◔' },
  AI_TRIAGE: { label: 'AI Triage', symbol: '◐' },
  AWAITING_REVIEW: { label: 'Awaiting Review', symbol: '◈' },
  RESPONDED: { label: 'Responded', symbol: '●' },
  ACCEPTED_LIABILITY: { label: 'Accepted Liability', symbol: '◇' },
  WON: { label: 'Won', symbol: '✓' },
  LOST: { label: 'Lost', symbol: '✕' },
  EXPIRED: { label: 'Expired', symbol: '!' },
};

const QUEUE_FILTER_OPTIONS: readonly ('ALL' | DisputeState)[] = [
  'ALL',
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

export interface TriageQueueViewProps {
  readonly tenantName: string;
  readonly tenantId?: string;
  readonly tenantDisputes: readonly DisputeCase[];
  readonly filteredDisputes: readonly DisputeCase[];
  readonly selectedDispute: DisputeCase | undefined;
  readonly stateFilter: 'ALL' | DisputeState;
  readonly searchTerm: string;
  readonly evidenceCount: number;
  readonly outboxCount: number;
  readonly pageSize?: number;
  readonly totalServerCount?: number | null;
  readonly tenantTotalCount?: number | null;
  readonly hasMoreServerRows?: boolean;
  readonly isLoadingMore?: boolean;
  readonly isBulkTransitioning?: boolean;
  readonly sortMode?: QueueSortMode;
  readonly onSortModeChange?: (mode: QueueSortMode) => void;
  readonly onLoadMore?: () => void;
  readonly onSearchChange: (value: string) => void;
  readonly onStateFilterChange: (value: 'ALL' | DisputeState) => void;
  readonly onSelectCase: (caseId: string) => void;
  readonly onNavigateSection: (section: WorkspaceSection) => void;
  readonly onBulkAdvanceToAwaitingReview?: (caseIds: readonly string[]) => void;
  readonly onAuditExport?: (format: 'csv' | 'json', cases: readonly DisputeCase[]) => void;
}

function formatCurrency(amountCents: number, currency: string): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency,
  }).format(amountCents / 100);
}

function formatDate(isoTimestamp: string): string {
  return isoTimestamp.slice(0, 10);
}

export function TriageQueueView({
  tenantName,
  tenantId = '',
  tenantDisputes,
  filteredDisputes,
  selectedDispute,
  stateFilter,
  searchTerm,
  evidenceCount,
  outboxCount,
  pageSize = 20,
  totalServerCount = null,
  tenantTotalCount = null,
  hasMoreServerRows = false,
  isLoadingMore = false,
  isBulkTransitioning = false,
  sortMode,
  onSortModeChange,
  onLoadMore,
  onSearchChange,
  onStateFilterChange,
  onSelectCase,
  onNavigateSection,
  onBulkAdvanceToAwaitingReview,
  onAuditExport,
}: TriageQueueViewProps) {
  const [visibleCount, setVisibleCount] = useState(pageSize);
  const [localSortMode, setLocalSortMode] = useState<QueueSortMode>('none');
  const [selectedIds, setSelectedIds] = useState<ReadonlySet<string>>(() => new Set());
  const scrollBoxRef = useRef<HTMLDivElement | null>(null);
  const selectAllRef = useRef<HTMLInputElement | null>(null);
  const lastRequestedMoreAtCountRef = useRef<number | null>(null);

  const effectiveSortMode = sortMode ?? localSortMode;
  const updateSortMode = (next: QueueSortMode) => {
    if (onSortModeChange !== undefined) {
      onSortModeChange(next);
    } else {
      setLocalSortMode(next);
    }
  };

  useEffect(() => {
    setVisibleCount(pageSize);
    setSelectedIds(new Set());
    lastRequestedMoreAtCountRef.current = null;
  }, [tenantName, stateFilter, searchTerm, pageSize]);

  const sortedDisputes = useMemo(
    () => sortDisputes(filteredDisputes, effectiveSortMode),
    [filteredDisputes, effectiveSortMode],
  );

  const visibleDisputes = sortedDisputes.slice(0, visibleCount);
  const maxVisibleCount = hasMoreServerRows
    ? filteredDisputes.length + pageSize
    : filteredDisputes.length;
  const hasMore = visibleCount < filteredDisputes.length || hasMoreServerRows;
  const effectiveTotalCount = totalServerCount ?? filteredDisputes.length;
  const effectiveHeaderTotal = tenantTotalCount ?? totalServerCount ?? tenantDisputes.length;

  const selectedVisibleDisputes = useMemo(
    () => visibleDisputes.filter((item) => selectedIds.has(item.id)),
    [visibleDisputes, selectedIds],
  );
  const selectedVisibleIds = useMemo(
    () => selectedVisibleDisputes.map((item) => item.id),
    [selectedVisibleDisputes],
  );
  const allVisibleSelected =
    visibleDisputes.length > 0 && selectedVisibleDisputes.length === visibleDisputes.length;
  const someVisibleSelected = selectedVisibleDisputes.length > 0 && !allVisibleSelected;

  useEffect(() => {
    if (selectAllRef.current !== null) {
      selectAllRef.current.indeterminate = someVisibleSelected;
    }
  }, [someVisibleSelected]);

  function toggleRowSelection(caseId: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(caseId)) {
        next.delete(caseId);
      } else {
        next.add(caseId);
      }
      return next;
    });
  }

  function toggleSelectAllVisible() {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allVisibleSelected) {
        for (const row of visibleDisputes) {
          next.delete(row.id);
        }
      } else {
        for (const row of visibleDisputes) {
          next.add(row.id);
        }
      }
      return next;
    });
  }

  function handleExport(format: 'csv' | 'json') {
    const exportRows =
      selectedVisibleDisputes.length > 0 ? selectedVisibleDisputes : sortedDisputes;
    if (onAuditExport !== undefined) {
      onAuditExport(format, exportRows);
      return;
    }
    const slug = tenantName.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    if (format === 'csv') {
      triggerBrowserDownload(
        `${slug}-disputes-audit.csv`,
        buildAuditCsv(exportRows),
        'text/csv;charset=utf-8',
      );
    } else {
      triggerBrowserDownload(
        `${slug}-disputes-audit.json`,
        buildAuditJson(
          exportRows,
          (tenantId.length > 0 ? tenantId : exportRows[0]?.tenantId) ?? 'unknown',
          tenantName,
        ),
        'application/json;charset=utf-8',
      );
    }
  }

  function toggleAmountSort() {
    updateSortMode(
      effectiveSortMode === 'amount-asc'
        ? 'amount-desc'
        : effectiveSortMode === 'amount-desc'
          ? 'none'
          : 'amount-asc',
    );
  }

  function toggleDeadlineSort() {
    updateSortMode(
      effectiveSortMode === 'deadline-asc'
        ? 'deadline-desc'
        : effectiveSortMode === 'deadline-desc'
          ? 'none'
          : 'deadline-asc',
    );
  }

  const amountAriaSort =
    effectiveSortMode === 'amount-asc'
      ? 'ascending'
      : effectiveSortMode === 'amount-desc'
        ? 'descending'
        : 'none';
  const deadlineAriaSort =
    effectiveSortMode === 'deadline-asc'
      ? 'ascending'
      : effectiveSortMode === 'deadline-desc'
        ? 'descending'
        : 'none';

  useEffect(() => {
    const el = scrollBoxRef.current;
    if (!el || el.clientHeight <= 0 || !hasMore || isLoadingMore) {
      return;
    }
    if (el.scrollHeight <= el.clientHeight + 24) {
      if (visibleCount < maxVisibleCount) {
        setVisibleCount((prev) => Math.min(prev + pageSize, maxVisibleCount));
      }
      if (
        visibleCount >= filteredDisputes.length &&
        hasMoreServerRows &&
        onLoadMore &&
        lastRequestedMoreAtCountRef.current !== filteredDisputes.length
      ) {
        lastRequestedMoreAtCountRef.current = filteredDisputes.length;
        onLoadMore();
      }
    }
  }, [
    visibleCount,
    maxVisibleCount,
    filteredDisputes.length,
    pageSize,
    hasMore,
    hasMoreServerRows,
    isLoadingMore,
    onLoadMore,
  ]);

  function loadNextBatch() {
    if (isLoadingMore) {
      return;
    }
    const nextVisible = visibleCount + pageSize;
    if (visibleCount < maxVisibleCount) {
      setVisibleCount((prev) => Math.min(prev + pageSize, maxVisibleCount));
    }
    if (nextVisible >= filteredDisputes.length && hasMoreServerRows && onLoadMore) {
      onLoadMore();
    }
  }

  function handleTableScroll(event: UIEvent<HTMLDivElement>) {
    if (!hasMore) {
      return;
    }
    const el = event.currentTarget;
    if (el.scrollHeight - el.scrollTop - el.clientHeight <= 72) {
      loadNextBatch();
    }
  }

  const needsReviewCount = tenantDisputes.filter(
    (d) => d.state === 'AWAITING_REVIEW' || d.state === 'AI_TRIAGE',
  ).length;
  const resolvedCount = tenantDisputes.filter(
    (d) => d.state === 'RESPONDED' || d.state === 'WON' || d.state === 'ACCEPTED_LIABILITY',
  ).length;
  const openExposureCents = tenantDisputes
    .filter((d) => d.state !== 'WON' && d.state !== 'LOST' && d.state !== 'EXPIRED')
    .reduce((sum, d) => sum + d.amountCents, 0);

  return (
    <section aria-labelledby="queue-heading" className="diq-queue-shell">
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
          <h2 id="queue-heading" style={{ fontSize: '1.125rem', fontWeight: 600, margin: 0 }}>
            Triage Queue — {tenantName} ({filteredDisputes.length} / {effectiveHeaderTotal})
          </h2>
          <p style={{ margin: '0.2rem 0 0', fontSize: '0.8125rem', color: 'var(--diq-muted)' }}>
            Select a case or click <strong>Review Case</strong> to open AI triage and draft review.
          </p>
        </div>
        <button
          type="button"
          className="diq-btn-primary"
          onClick={() => {
            onNavigateSection('file-dispute');
          }}
        >
          + File New Dispute
        </button>
      </div>

      <div className="diq-kpi-grid">
        <div className="diq-card" style={{ padding: '0.65rem 0.85rem' }}>
          <div style={{ fontSize: '0.72rem', color: 'var(--diq-muted)' }}>Active Cases</div>
          <div
            style={{ fontSize: '1.125rem', fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}
          >
            {effectiveHeaderTotal}
          </div>
        </div>
        <div className="diq-card" style={{ padding: '0.65rem 0.85rem' }}>
          <div style={{ fontSize: '0.72rem', color: 'var(--diq-muted)' }}>Needs Review</div>
          <div
            style={{ fontSize: '1.125rem', fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}
          >
            {needsReviewCount}
          </div>
        </div>
        <div className="diq-card" style={{ padding: '0.65rem 0.85rem' }}>
          <div style={{ fontSize: '0.72rem', color: 'var(--diq-muted)' }}>Open Exposure</div>
          <div
            style={{ fontSize: '1.125rem', fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}
          >
            {formatCurrency(openExposureCents, 'USD')}
          </div>
        </div>
        <div className="diq-card" style={{ padding: '0.65rem 0.85rem' }}>
          <div style={{ fontSize: '0.72rem', color: 'var(--diq-muted)' }}>Resolved / Responded</div>
          <div
            style={{ fontSize: '1.125rem', fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}
          >
            {resolvedCount}
          </div>
        </div>
      </div>

      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: '0.75rem',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <label htmlFor="queue-status-filter" style={{ fontSize: '0.78125rem', fontWeight: 600 }}>
            Filter by Status
          </label>
          <select
            id="queue-status-filter"
            className="diq-select"
            style={{ width: 'auto', minWidth: 190 }}
            value={stateFilter}
            onChange={(e) => {
              onStateFilterChange(e.target.value as 'ALL' | DisputeState);
            }}
          >
            {QUEUE_FILTER_OPTIONS.map((st) => (
              <option key={st} value={st}>
                {st === 'ALL' ? 'All Statuses' : STATUS_META[st].label}
              </option>
            ))}
          </select>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <label htmlFor="queue-search" style={{ fontSize: '0.78125rem', fontWeight: 600 }}>
            Search Queue
          </label>
          <input
            id="queue-search"
            type="search"
            className="diq-input"
            style={{ width: 'clamp(220px, 22vw, 420px)', maxWidth: '100%' }}
            value={searchTerm}
            onChange={(e) => {
              onSearchChange(e.target.value);
            }}
            placeholder="Filter reference, merchant, reason..."
          />
        </div>
      </div>

      <div
        role="toolbar"
        aria-label="Bulk Triage and Audit Export"
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: '0.5rem',
          padding: '0.5rem 0.75rem',
          border: '1px solid var(--diq-border)',
          borderRadius: 8,
          backgroundColor: 'var(--diq-surface)',
          fontSize: '0.78125rem',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
          <span className="diq-pill" style={{ fontWeight: 600 }}>
            {String(selectedVisibleIds.length)} selected
          </span>
          <button
            type="button"
            className="diq-btn-primary"
            disabled={selectedVisibleIds.length === 0 || isBulkTransitioning}
            onClick={() => {
              onBulkAdvanceToAwaitingReview?.(selectedVisibleIds);
              setSelectedIds(new Set());
            }}
            style={{
              padding: '0.3rem 0.65rem',
              fontSize: '0.75rem',
              cursor:
                selectedVisibleIds.length === 0 || isBulkTransitioning ? 'not-allowed' : 'pointer',
              opacity: selectedVisibleIds.length === 0 || isBulkTransitioning ? 0.6 : 1,
            }}
          >
            {isBulkTransitioning ? 'Advancing Selected...' : 'Advance Selected to Awaiting Review'}
          </button>
          {selectedVisibleIds.length > 0 ? (
            <button
              type="button"
              className="diq-btn"
              style={{ padding: '0.28rem 0.55rem', fontSize: '0.75rem' }}
              onClick={() => {
                setSelectedIds(new Set());
              }}
            >
              Clear Selection
            </button>
          ) : null}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
          <button
            type="button"
            className="diq-btn"
            disabled={sortedDisputes.length === 0}
            onClick={() => {
              handleExport('csv');
            }}
            style={{ padding: '0.3rem 0.65rem', fontSize: '0.75rem' }}
          >
            Export CSV
          </button>
          <button
            type="button"
            className="diq-btn"
            disabled={sortedDisputes.length === 0}
            onClick={() => {
              handleExport('json');
            }}
            style={{ padding: '0.3rem 0.65rem', fontSize: '0.75rem' }}
          >
            Export JSON
          </button>
        </div>
      </div>

      <div className="diq-card diq-table-card">
        <div ref={scrollBoxRef} className="diq-table-scroll" onScroll={handleTableScroll}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.84375rem' }}>
            <thead>
              <tr style={{ borderBottom: '1px solid var(--diq-border)', textAlign: 'left' }}>
                <th scope="col" style={{ padding: '0.6rem 0.5rem', width: '2.25rem' }}>
                  <input
                    ref={selectAllRef}
                    type="checkbox"
                    aria-label="Select all visible disputes"
                    checked={allVisibleSelected}
                    disabled={visibleDisputes.length === 0}
                    onChange={toggleSelectAllVisible}
                  />
                </th>
                <th scope="col" style={{ padding: '0.6rem 0.75rem' }}>
                  Reference
                </th>
                <th scope="col" style={{ padding: '0.6rem 0.75rem' }}>
                  Merchant
                </th>
                <th scope="col" style={{ padding: '0.6rem 0.75rem' }}>
                  Reason Code
                </th>
                <th
                  scope="col"
                  aria-sort={amountAriaSort}
                  style={{ padding: '0.6rem 0.75rem', textAlign: 'right' }}
                >
                  <button
                    type="button"
                    className="diq-sort-btn"
                    onClick={toggleAmountSort}
                    style={{ justifyContent: 'flex-end', width: '100%' }}
                  >
                    Amount{' '}
                    <span aria-hidden="true">
                      {amountAriaSort === 'ascending'
                        ? '↑'
                        : amountAriaSort === 'descending'
                          ? '↓'
                          : '↕'}
                    </span>
                  </button>
                </th>
                <th scope="col" aria-sort={deadlineAriaSort} style={{ padding: '0.6rem 0.75rem' }}>
                  <button type="button" className="diq-sort-btn" onClick={toggleDeadlineSort}>
                    Deadline{' '}
                    <span aria-hidden="true">
                      {deadlineAriaSort === 'ascending'
                        ? '↑'
                        : deadlineAriaSort === 'descending'
                          ? '↓'
                          : '↕'}
                    </span>
                  </button>
                </th>
                <th scope="col" style={{ padding: '0.6rem 0.75rem' }}>
                  Status
                </th>
                <th scope="col" style={{ padding: '0.6rem 0.75rem' }}>
                  Action
                </th>
              </tr>
            </thead>
            <tbody>
              {visibleDisputes.map((item) => {
                const meta = STATUS_META[item.state];
                const sla = computeSlaStatus(item.responseDeadline, item.state);
                const isSelected = selectedDispute?.id === item.id;
                const isChecked = selectedIds.has(item.id);
                return (
                  <tr
                    key={item.id}
                    style={{
                      borderBottom: '1px solid var(--diq-border)',
                      backgroundColor: isSelected ? 'rgba(37, 99, 235, 0.08)' : 'transparent',
                    }}
                  >
                    <td style={{ padding: '0.6rem 0.5rem' }}>
                      <input
                        type="checkbox"
                        aria-label={`Select ${item.externalReference}`}
                        checked={isChecked}
                        onChange={() => {
                          toggleRowSelection(item.id);
                        }}
                      />
                    </td>
                    <td style={{ padding: '0.6rem 0.75rem', fontFamily: 'monospace' }}>
                      <button
                        type="button"
                        onClick={() => {
                          onSelectCase(item.id);
                        }}
                        style={{
                          border: 'none',
                          background: 'none',
                          padding: 0,
                          font: 'inherit',
                          color: 'inherit',
                          fontWeight: isSelected ? 700 : 500,
                          textDecoration: isSelected ? 'underline' : 'none',
                          cursor: 'pointer',
                        }}
                      >
                        {item.externalReference}
                      </button>
                    </td>
                    <td style={{ padding: '0.6rem 0.75rem' }}>{item.merchantName}</td>
                    <td style={{ padding: '0.6rem 0.75rem', color: 'var(--diq-muted)' }}>
                      {item.reasonCode}
                    </td>
                    <td
                      style={{
                        padding: '0.6rem 0.75rem',
                        textAlign: 'right',
                        fontVariantNumeric: 'tabular-nums',
                      }}
                    >
                      {formatCurrency(item.amountCents, item.currency)}
                    </td>
                    <td style={{ padding: '0.6rem 0.75rem', fontVariantNumeric: 'tabular-nums' }}>
                      <div
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '0.45rem',
                          flexWrap: 'wrap',
                        }}
                      >
                        <span>{formatDate(item.responseDeadline)}</span>
                        <span
                          className="diq-pill diq-sla-pill"
                          data-sla-tone={sla.tone}
                          style={{ whiteSpace: 'nowrap' }}
                        >
                          <span aria-hidden="true">{sla.symbol}</span> {sla.label}
                        </span>
                      </div>
                    </td>
                    <td style={{ padding: '0.6rem 0.75rem' }}>
                      <span className="diq-pill" style={{ whiteSpace: 'nowrap' }}>
                        <span aria-hidden="true">{meta.symbol}</span> {meta.label}
                      </span>
                    </td>
                    <td style={{ padding: '0.6rem 0.75rem' }}>
                      <button
                        type="button"
                        className="diq-btn"
                        style={{ padding: '0.25rem 0.6rem', fontSize: '0.75rem' }}
                        onClick={() => {
                          onSelectCase(item.id);
                          onNavigateSection('ai-triage');
                        }}
                      >
                        Review Case
                      </button>
                    </td>
                  </tr>
                );
              })}
              {visibleDisputes.length === 0 ? (
                <tr>
                  <td
                    colSpan={8}
                    style={{ padding: '1rem', textAlign: 'center', color: 'var(--diq-muted)' }}
                  >
                    No disputes match the active filter.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
        <div className="diq-table-footer">
          <span>
            Showing {String(visibleDisputes.length)} of {String(effectiveTotalCount)} cases
          </span>
          {hasMore ? (
            <span>
              {isLoadingMore
                ? 'Loading more cases...'
                : hasMoreServerRows && effectiveSortMode !== 'none'
                  ? 'Sorting loaded cases — scroll to load more'
                  : 'Scroll down to load more'}
            </span>
          ) : null}
        </div>
      </div>

      {selectedDispute ? (
        <div
          className="diq-card diq-queue-footer"
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '0.875rem',
          }}
        >
          <div>
            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                gap: '0.5rem',
                fontSize: '0.875rem',
                fontWeight: 600,
              }}
            >
              <span>
                Selected Case: {selectedDispute.externalReference} · {selectedDispute.merchantName}{' '}
                ({formatCurrency(selectedDispute.amountCents, selectedDispute.currency)})
              </span>
              <span className="diq-pill">Current State: {selectedDispute.state}</span>
            </div>
            <p style={{ margin: '0.25rem 0 0', fontSize: '0.8125rem', color: 'var(--diq-muted)' }}>
              Cardholder Claim: &ldquo;{selectedDispute.cardholderClaim}&rdquo;
            </p>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
            <button
              type="button"
              className="diq-btn"
              onClick={() => {
                onNavigateSection('evidence-idp');
              }}
            >
              Open Evidence IDP ({evidenceCount})
            </button>
            <button
              type="button"
              className="diq-btn"
              onClick={() => {
                onNavigateSection('events-dlq');
              }}
            >
              Open Event Outbox &amp; DLQ ({outboxCount})
            </button>
            <button
              type="button"
              className="diq-btn-primary"
              onClick={() => {
                onNavigateSection('ai-triage');
              }}
            >
              Open AI Triage
            </button>
          </div>
        </div>
      ) : null}
    </section>
  );
}
