import { type SyntheticEvent, useEffect, useMemo, useState } from 'react';

import {
  EvidenceAndTimelinePanel,
  type EvidenceSubmission,
} from './components/EvidenceAndTimelinePanel';
import {
  INITIAL_DISPUTES,
  SEED_DLQ_ITEMS,
  SEED_EVIDENCE_DOCS,
  SEED_OUTBOX_EVENTS,
  SEED_TIMELINE_EVENTS,
  TENANT_SESSIONS,
} from './data/seedDisputes';
import type {
  CaseOutboxEvent,
  DeadLetterMessage,
  DisputeCase,
  DisputeState,
  EvidenceDocument,
  TenantSession,
  TimelineEvent,
} from './types/dispute';
import { extractAndRedactLocally } from './utils/localRedactor';

interface StatusMeta {
  readonly label: string;
  readonly symbol: string;
}

const STATUS_META: Record<DisputeState, StatusMeta> = {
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

const DEFAULT_SESSION: TenantSession = TENANT_SESSIONS[0] ?? {
  tenantId: '11111111-1111-1111-1111-111111111111',
  tenantName: 'Issuer Alpha',
  analystEmail: 'analyst.alpha@issuer-alpha.example',
  role: 'DISPUTE_ANALYST',
};

const DEV_TOKEN_BY_TENANT: Record<string, string> = {
  '11111111-1111-1111-1111-111111111111': 'dev-token-alpha',
  '22222222-2222-2222-2222-222222222222': 'dev-token-beta',
};

interface DisputeListPayload {
  readonly items?: readonly DisputeCase[];
}

interface OutboxListPayload {
  readonly events?: readonly CaseOutboxEvent[];
}

interface EvidenceListPayload {
  readonly items?: readonly EvidenceDocument[];
}

interface TimelineListPayload {
  readonly items?: readonly TimelineEvent[];
}

interface DlqListPayload {
  readonly items?: readonly DeadLetterMessage[];
}

interface IngestionPayload {
  readonly event?: TimelineEvent | null;
  readonly dlq?: DeadLetterMessage | null;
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

export interface AppProps {
  readonly serviceName?: string;
}

export function App({ serviceName = 'DisputeIQ' }: AppProps) {
  const [selectedTenantId, setSelectedTenantId] = useState<string>(DEFAULT_SESSION.tenantId);
  const [disputes, setDisputes] = useState<readonly DisputeCase[]>(INITIAL_DISPUTES);
  const [selectedCaseId, setSelectedCaseId] = useState<string | null>(
    INITIAL_DISPUTES[0]?.id ?? null,
  );
  const [outboxEvents, setOutboxEvents] = useState<readonly CaseOutboxEvent[]>(SEED_OUTBOX_EVENTS);
  const [evidenceDocs, setEvidenceDocs] = useState<readonly EvidenceDocument[]>(SEED_EVIDENCE_DOCS);
  const [timelineEvents, setTimelineEvents] =
    useState<readonly TimelineEvent[]>(SEED_TIMELINE_EVENTS);
  const [dlqItems, setDlqItems] = useState<readonly DeadLetterMessage[]>(SEED_DLQ_ITEMS);
  const [backendMode, setBackendMode] = useState<'local-seed' | 'gateway-live'>('local-seed');

  const [externalReference, setExternalReference] = useState('');
  const [cardNetwork, setCardNetwork] = useState('CARDNET_SYNTH');
  const [reasonCode, setReasonCode] = useState('10.4-CARD-ABSENT-FRAUD');
  const [amountCentsInput, setAmountCentsInput] = useState('25000');
  const [merchantName, setMerchantName] = useState('');
  const [cardholderClaim, setCardholderClaim] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const activeSession = useMemo(
    () => TENANT_SESSIONS.find((s) => s.tenantId === selectedTenantId) ?? DEFAULT_SESSION,
    [selectedTenantId],
  );

  useEffect(() => {
    if (import.meta.env.MODE === 'test') {
      return;
    }
    const token = DEV_TOKEN_BY_TENANT[activeSession.tenantId];
    if (!token) {
      return;
    }
    let cancelled = false;
    void fetch('/api/v1/disputes', {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then(async (res) => {
        if (!res.ok) {
          return;
        }
        const data = (await res.json()) as DisputeListPayload;
        const items = data.items;
        if (!cancelled && items !== undefined) {
          setBackendMode('gateway-live');
          setDisputes((prev) => [
            ...items,
            ...prev.filter((d) => d.tenantId !== activeSession.tenantId),
          ]);
        }
      })
      .catch(() => {
        // Backend not started locally; remain in offline seed mode.
      });
    return () => {
      cancelled = true;
    };
  }, [activeSession.tenantId]);

  const tenantDisputes = useMemo(
    () => disputes.filter((d) => d.tenantId === activeSession.tenantId),
    [disputes, activeSession.tenantId],
  );

  const selectedDispute = useMemo(
    () => tenantDisputes.find((d) => d.id === selectedCaseId) ?? tenantDisputes[0],
    [tenantDisputes, selectedCaseId],
  );

  useEffect(() => {
    if (import.meta.env.MODE === 'test' || backendMode !== 'gateway-live' || !selectedDispute) {
      return;
    }
    const token = DEV_TOKEN_BY_TENANT[activeSession.tenantId];
    if (!token) {
      return;
    }
    let cancelled = false;
    const headers = { Authorization: `Bearer ${token}` };

    void Promise.all([
      fetch(`/api/v1/disputes/${selectedDispute.id}/events`, { headers }),
      fetch(`/api/v1/documents?caseId=${selectedDispute.id}`, { headers }),
      fetch(`/api/v1/notifications/timeline?caseId=${selectedDispute.id}`, { headers }),
      fetch('/api/v1/notifications/dlq', { headers }),
    ])
      .then(async ([evRes, docRes, tlRes, dlqRes]) => {
        if (cancelled) {
          return;
        }
        if (evRes.ok) {
          const evData = (await evRes.json()) as OutboxListPayload;
          if (evData.events !== undefined) {
            const loaded = evData.events;
            setOutboxEvents((prev) => [
              ...loaded,
              ...prev.filter((e) => e.caseId !== selectedDispute.id),
            ]);
          }
        }
        if (docRes.ok) {
          const docData = (await docRes.json()) as EvidenceListPayload;
          if (docData.items !== undefined) {
            const loaded = docData.items;
            setEvidenceDocs((prev) => [
              ...loaded,
              ...prev.filter((d) => d.caseId !== selectedDispute.id),
            ]);
          }
        }
        if (tlRes.ok) {
          const tlData = (await tlRes.json()) as TimelineListPayload;
          if (tlData.items !== undefined) {
            const loaded = tlData.items;
            setTimelineEvents((prev) => [
              ...loaded,
              ...prev.filter((t) => t.caseId !== selectedDispute.id),
            ]);
          }
        }
        if (dlqRes.ok) {
          const dlqData = (await dlqRes.json()) as DlqListPayload;
          if (dlqData.items !== undefined) {
            const loaded = dlqData.items;
            setDlqItems((prev) => [
              ...loaded,
              ...prev.filter((item) => item.tenantId !== activeSession.tenantId),
            ]);
          }
        }
      })
      .catch(() => {
        // Ignore transient poll errors in dev.
      });

    return () => {
      cancelled = true;
    };
  }, [activeSession.tenantId, backendMode, selectedDispute]);

  function handleFileDispute(event: SyntheticEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmedRef = externalReference.trim();
    const trimmedMerchant = merchantName.trim();
    const trimmedClaim = cardholderClaim.trim();
    const parsedAmount = Number.parseInt(amountCentsInput, 10);

    if (
      !trimmedRef ||
      !trimmedMerchant ||
      !trimmedClaim ||
      !Number.isFinite(parsedAmount) ||
      parsedAmount <= 0
    ) {
      setFormError('All fields are required and amount must be positive.');
      return;
    }

    const now = new Date();
    const deadline = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
    const optimisticId = crypto.randomUUID();
    const created: DisputeCase = {
      id: optimisticId,
      tenantId: activeSession.tenantId,
      externalReference: trimmedRef,
      cardNetwork,
      reasonCode,
      amountCents: parsedAmount,
      currency: 'USD',
      merchantName: trimmedMerchant,
      cardholderClaim: trimmedClaim,
      state: 'FILED',
      responseDeadline: deadline.toISOString(),
      createdAt: now.toISOString(),
    };

    setDisputes((prev) => [created, ...prev]);
    setSelectedCaseId(created.id);
    setOutboxEvents((prev) => [
      {
        eventId: crypto.randomUUID(),
        tenantId: activeSession.tenantId,
        caseId: created.id,
        eventType: 'dispute.case.filed.v1',
        topic: 'dispute.case.filed.v1',
        payloadJson: JSON.stringify({ externalReference: trimmedRef, amountCents: parsedAmount }),
        status: 'PENDING',
        createdAt: now.toISOString(),
      },
      ...prev,
    ]);
    setExternalReference('');
    setMerchantName('');
    setCardholderClaim('');
    setFormError(null);

    if (import.meta.env.MODE !== 'test') {
      const token = DEV_TOKEN_BY_TENANT[activeSession.tenantId];
      if (token) {
        void fetch('/api/v1/disputes', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
            'Idempotency-Key': crypto.randomUUID(),
          },
          body: JSON.stringify({
            externalReference: trimmedRef,
            cardNetwork,
            reasonCode,
            amountCents: parsedAmount,
            currency: 'USD',
            merchantName: trimmedMerchant,
            cardholderClaim: trimmedClaim,
          }),
        })
          .then(async (res) => {
            if (!res.ok) {
              return;
            }
            const persisted = (await res.json()) as DisputeCase;
            setBackendMode('gateway-live');
            setSelectedCaseId(persisted.id);
            setDisputes((prev) => prev.map((d) => (d.id === optimisticId ? persisted : d)));
          })
          .catch(() => {
            // Keep optimistic entry when running UI standalone.
          });
      }
    }
  }

  function handleSubmitEvidence(submission: EvidenceSubmission) {
    const nowIso = new Date().toISOString();
    const localOutcome = extractAndRedactLocally(submission.rawText);
    const optimisticDoc: EvidenceDocument = {
      id: crypto.randomUUID(),
      tenantId: activeSession.tenantId,
      caseId: submission.caseId,
      documentType: submission.documentType,
      fileName: submission.fileName,
      objectKey: `tenants/${activeSession.tenantId}/cases/${submission.caseId}/${submission.fileName}`,
      redactedText: localOutcome.redactedText,
      maskedPanCount: localOutcome.maskedPanCount,
      piiRedactedCount: localOutcome.piiRedactedCount,
      extractedFields: localOutcome.extractedFields,
      createdAt: nowIso,
    };

    setEvidenceDocs((prev) => [optimisticDoc, ...prev]);
    setOutboxEvents((prev) => [
      {
        eventId: crypto.randomUUID(),
        tenantId: activeSession.tenantId,
        caseId: submission.caseId,
        eventType: 'document.evidence.extracted.v1',
        topic: 'document.evidence.extracted.v1',
        payloadJson: JSON.stringify({
          documentType: submission.documentType,
          maskedPanCount: localOutcome.maskedPanCount,
        }),
        status: 'PENDING',
        createdAt: nowIso,
      },
      ...prev,
    ]);
    setTimelineEvents((prev) => [
      {
        eventId: crypto.randomUUID(),
        tenantId: activeSession.tenantId,
        caseId: submission.caseId,
        topic: 'document.evidence.extracted.v1',
        summary: `Extracted ${submission.documentType} (${submission.fileName}) · Masked ${String(localOutcome.maskedPanCount)} PAN(s)`,
        payloadJson: '{}',
        occurredAt: nowIso,
        ingestedAt: nowIso,
      },
      ...prev,
    ]);

    if (import.meta.env.MODE !== 'test') {
      const token = DEV_TOKEN_BY_TENANT[activeSession.tenantId];
      if (token) {
        void fetch('/api/v1/documents/extract', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
            'Idempotency-Key': crypto.randomUUID(),
          },
          body: JSON.stringify(submission),
        })
          .then(async (res) => {
            if (!res.ok) {
              return;
            }
            const persisted = (await res.json()) as EvidenceDocument;
            setBackendMode('gateway-live');
            setEvidenceDocs((prev) => prev.map((d) => (d.id === optimisticDoc.id ? persisted : d)));
            void fetch('/api/v1/notifications/events', {
              method: 'POST',
              headers: {
                Authorization: `Bearer ${token}`,
                'Content-Type': 'application/json',
              },
              body: JSON.stringify({
                eventId: `doc-evt-${persisted.id}`,
                caseId: persisted.caseId,
                topic: 'document.evidence.extracted.v1',
                summary: `Extracted ${persisted.documentType} (${persisted.fileName}) · Masked ${String(persisted.maskedPanCount)} PAN(s)`,
                payloadJson: JSON.stringify(persisted.extractedFields),
              }),
            });
          })
          .catch(() => {
            // Standalone UI mode keeps local extraction output.
          });
      }
    }
  }

  function handleSimulateDlqFailure(caseId: string) {
    const nowIso = new Date().toISOString();
    const optimisticDlq: DeadLetterMessage = {
      dlqId: crypto.randomUUID(),
      tenantId: activeSession.tenantId,
      consumerGroup: 'diq-notification-service',
      originalTopic: 'document.evidence.extracted.v1',
      dlqTopic: 'document.evidence.extracted.v1.dlq',
      eventId: `sim-dlq-${crypto.randomUUID()}`,
      payloadJson: JSON.stringify({ caseId }),
      failureReason: 'Simulated transient broker timeout',
      failedAt: nowIso,
      replayCount: 0,
      lastReplayedAt: null,
    };
    setDlqItems((prev) => [optimisticDlq, ...prev]);

    if (import.meta.env.MODE !== 'test') {
      const token = DEV_TOKEN_BY_TENANT[activeSession.tenantId];
      if (token) {
        void fetch('/api/v1/notifications/events', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            caseId,
            topic: 'document.evidence.extracted.v1',
            summary: `Replayed evidence alert for case ${caseId}`,
            payloadJson: JSON.stringify({ caseId }),
            simulateFailure: true,
            failureReason: 'Simulated transient broker timeout',
          }),
        })
          .then(async (res) => {
            if (!res.ok) {
              return;
            }
            const data = (await res.json()) as IngestionPayload;
            if (data.dlq) {
              const dlq = data.dlq;
              setBackendMode('gateway-live');
              setDlqItems((prev) =>
                prev.map((item) => (item.dlqId === optimisticDlq.dlqId ? dlq : item)),
              );
            }
          })
          .catch(() => {
            // Keep optimistic DLQ entry offline.
          });
      }
    }
  }

  function handleReplayDlq(dlqId: string) {
    const nowIso = new Date().toISOString();
    const target = dlqItems.find((item) => item.dlqId === dlqId);
    setDlqItems((prev) =>
      prev.map((item) =>
        item.dlqId === dlqId
          ? { ...item, replayCount: item.replayCount + 1, lastReplayedAt: nowIso }
          : item,
      ),
    );
    if (target && selectedDispute) {
      setTimelineEvents((prev) => {
        if (prev.some((e) => e.eventId === target.eventId)) {
          return prev;
        }
        return [
          {
            eventId: target.eventId,
            tenantId: activeSession.tenantId,
            caseId: selectedDispute.id,
            topic: target.originalTopic,
            summary: `Replayed ${target.originalTopic} from ${target.dlqTopic}`,
            payloadJson: target.payloadJson,
            occurredAt: target.failedAt,
            ingestedAt: nowIso,
          },
          ...prev,
        ];
      });
    }

    if (import.meta.env.MODE !== 'test') {
      const token = DEV_TOKEN_BY_TENANT[activeSession.tenantId];
      if (token) {
        void fetch(`/api/v1/notifications/dlq/${dlqId}/replay`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
        })
          .then(async (res) => {
            if (!res.ok) {
              return;
            }
            const data = (await res.json()) as IngestionPayload;
            if (data.event) {
              const replayedEvent = data.event;
              setTimelineEvents((prev) => [
                replayedEvent,
                ...prev.filter((e) => e.eventId !== replayedEvent.eventId),
              ]);
            }
          })
          .catch(() => {
            // Standalone offline replay already applied.
          });
      }
    }
  }

  return (
    <div style={{ maxWidth: 1120, margin: '0 auto', padding: '1.5rem' }}>
      <header
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: '1rem',
          paddingBottom: '1rem',
          borderBottom: '1px solid var(--diq-border)',
        }}
      >
        <div>
          <h1 style={{ fontSize: '1.25rem', fontWeight: 600, margin: 0 }}>{serviceName}</h1>
          <p style={{ margin: '0.25rem 0 0', fontSize: '0.875rem', color: 'var(--diq-muted)' }}>
            Signed in as <strong>{activeSession.analystEmail}</strong> ({activeSession.role}) ·
            Source: <span>{backendMode === 'gateway-live' ? 'Gateway API' : 'Local Seed'}</span>
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
          <span
            role="status"
            style={{
              border: '1px solid var(--diq-border)',
              borderRadius: 6,
              padding: '0.25rem 0.625rem',
              fontSize: '0.8125rem',
              backgroundColor: 'var(--diq-surface)',
            }}
          >
            <span aria-hidden="true">🔒</span> Istio Ambient mTLS: STRICT
          </span>

          <label htmlFor="tenant-select" style={{ fontSize: '0.875rem', fontWeight: 500 }}>
            Active Tenant
          </label>
          <select
            id="tenant-select"
            value={activeSession.tenantId}
            onChange={(e) => {
              setSelectedTenantId(e.target.value);
            }}
            style={{
              padding: '0.375rem 0.5rem',
              borderRadius: 6,
              border: '1px solid var(--diq-border)',
              backgroundColor: 'var(--diq-surface)',
              color: 'var(--diq-text)',
            }}
          >
            {TENANT_SESSIONS.map((session) => (
              <option key={session.tenantId} value={session.tenantId}>
                {session.tenantName}
              </option>
            ))}
          </select>
        </div>
      </header>

      <main
        style={{
          display: 'grid',
          gridTemplateColumns: 'minmax(0, 2fr) minmax(280px, 1fr)',
          gap: '1.5rem',
          marginTop: '1.5rem',
          alignItems: 'start',
        }}
      >
        <section aria-labelledby="queue-heading">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
            <h2
              id="queue-heading"
              style={{ fontSize: '1rem', fontWeight: 600, margin: '0 0 0.75rem' }}
            >
              Triage Queue — {activeSession.tenantName} ({tenantDisputes.length})
            </h2>
            <span style={{ fontSize: '0.8125rem', color: 'var(--diq-muted)' }}>
              Shortcut: <kbd>Ctrl+K</kbd>
            </span>
          </div>

          <div
            style={{
              border: '1px solid var(--diq-border)',
              borderRadius: 8,
              backgroundColor: 'var(--diq-surface)',
              overflowX: 'auto',
            }}
          >
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.875rem' }}>
              <thead>
                <tr style={{ borderBottom: '1px solid var(--diq-border)', textAlign: 'left' }}>
                  <th scope="col" style={{ padding: '0.625rem 0.75rem' }}>
                    Reference
                  </th>
                  <th scope="col" style={{ padding: '0.625rem 0.75rem' }}>
                    Merchant
                  </th>
                  <th scope="col" style={{ padding: '0.625rem 0.75rem' }}>
                    Reason Code
                  </th>
                  <th scope="col" style={{ padding: '0.625rem 0.75rem', textAlign: 'right' }}>
                    Amount
                  </th>
                  <th scope="col" style={{ padding: '0.625rem 0.75rem' }}>
                    Deadline
                  </th>
                  <th scope="col" style={{ padding: '0.625rem 0.75rem' }}>
                    Status
                  </th>
                </tr>
              </thead>
              <tbody>
                {tenantDisputes.map((item) => {
                  const meta = STATUS_META[item.state];
                  const isSelected = selectedDispute?.id === item.id;
                  return (
                    <tr
                      key={item.id}
                      style={{
                        borderBottom: '1px solid var(--diq-border)',
                        backgroundColor: isSelected ? 'rgba(59, 130, 246, 0.08)' : 'transparent',
                      }}
                    >
                      <td style={{ padding: '0.625rem 0.75rem', fontFamily: 'monospace' }}>
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedCaseId(item.id);
                          }}
                          style={{
                            border: 'none',
                            background: 'none',
                            padding: 0,
                            font: 'inherit',
                            color: 'inherit',
                            textDecoration: isSelected ? 'underline' : 'none',
                            cursor: 'pointer',
                          }}
                        >
                          {item.externalReference}
                        </button>
                      </td>
                      <td style={{ padding: '0.625rem 0.75rem' }}>{item.merchantName}</td>
                      <td style={{ padding: '0.625rem 0.75rem', color: 'var(--diq-muted)' }}>
                        {item.reasonCode}
                      </td>
                      <td
                        style={{
                          padding: '0.625rem 0.75rem',
                          textAlign: 'right',
                          fontVariantNumeric: 'tabular-nums',
                        }}
                      >
                        {formatCurrency(item.amountCents, item.currency)}
                      </td>
                      <td
                        style={{
                          padding: '0.625rem 0.75rem',
                          fontVariantNumeric: 'tabular-nums',
                        }}
                      >
                        {formatDate(item.responseDeadline)}
                      </td>
                      <td style={{ padding: '0.625rem 0.75rem' }}>
                        <span
                          style={{
                            border: '1px solid var(--diq-border)',
                            borderRadius: 6,
                            padding: '0.125rem 0.5rem',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          <span aria-hidden="true">{meta.symbol}</span> {meta.label}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        <section
          aria-labelledby="file-heading"
          style={{
            border: '1px solid var(--diq-border)',
            borderRadius: 8,
            backgroundColor: 'var(--diq-surface)',
            padding: '1rem',
          }}
        >
          <h2
            id="file-heading"
            style={{ fontSize: '1rem', fontWeight: 600, margin: '0 0 0.75rem' }}
          >
            File Dispute
          </h2>

          <form onSubmit={handleFileDispute} style={{ display: 'grid', gap: '0.75rem' }}>
            <div>
              <label
                htmlFor="ext-ref"
                style={{ display: 'block', fontSize: '0.8125rem', marginBottom: 4 }}
              >
                External Reference
              </label>
              <input
                id="ext-ref"
                type="text"
                value={externalReference}
                onChange={(e) => {
                  setExternalReference(e.target.value);
                }}
                placeholder="NET-ALPHA-9901"
                style={{ width: '100%', padding: '0.375rem 0.5rem', boxSizing: 'border-box' }}
              />
            </div>

            <div>
              <label
                htmlFor="card-network"
                style={{ display: 'block', fontSize: '0.8125rem', marginBottom: 4 }}
              >
                Card Network
              </label>
              <input
                id="card-network"
                type="text"
                value={cardNetwork}
                onChange={(e) => {
                  setCardNetwork(e.target.value);
                }}
                style={{ width: '100%', padding: '0.375rem 0.5rem', boxSizing: 'border-box' }}
              />
            </div>

            <div>
              <label
                htmlFor="reason-code"
                style={{ display: 'block', fontSize: '0.8125rem', marginBottom: 4 }}
              >
                Reason Code
              </label>
              <select
                id="reason-code"
                value={reasonCode}
                onChange={(e) => {
                  setReasonCode(e.target.value);
                }}
                style={{ width: '100%', padding: '0.375rem 0.5rem', boxSizing: 'border-box' }}
              >
                <option value="10.4-CARD-ABSENT-FRAUD">10.4-CARD-ABSENT-FRAUD</option>
                <option value="13.1-MERCHANDISE-NOT-RECEIVED">13.1-MERCHANDISE-NOT-RECEIVED</option>
                <option value="12.6-DUPLICATE-PROCESSING">12.6-DUPLICATE-PROCESSING</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="amount-cents"
                style={{ display: 'block', fontSize: '0.8125rem', marginBottom: 4 }}
              >
                Amount (cents)
              </label>
              <input
                id="amount-cents"
                type="number"
                min={1}
                value={amountCentsInput}
                onChange={(e) => {
                  setAmountCentsInput(e.target.value);
                }}
                style={{ width: '100%', padding: '0.375rem 0.5rem', boxSizing: 'border-box' }}
              />
            </div>

            <div>
              <label
                htmlFor="merchant-name"
                style={{ display: 'block', fontSize: '0.8125rem', marginBottom: 4 }}
              >
                Merchant Name
              </label>
              <input
                id="merchant-name"
                type="text"
                value={merchantName}
                onChange={(e) => {
                  setMerchantName(e.target.value);
                }}
                placeholder="Acme Cloud Services"
                style={{ width: '100%', padding: '0.375rem 0.5rem', boxSizing: 'border-box' }}
              />
            </div>

            <div>
              <label
                htmlFor="claim-text"
                style={{ display: 'block', fontSize: '0.8125rem', marginBottom: 4 }}
              >
                Cardholder Claim
              </label>
              <textarea
                id="claim-text"
                rows={3}
                value={cardholderClaim}
                onChange={(e) => {
                  setCardholderClaim(e.target.value);
                }}
                placeholder="Describe cardholder claim..."
                style={{ width: '100%', padding: '0.375rem 0.5rem', boxSizing: 'border-box' }}
              />
            </div>

            {formError ? (
              <p role="alert" style={{ margin: 0, fontSize: '0.8125rem', color: '#b91c1c' }}>
                {formError}
              </p>
            ) : null}

            <button
              type="submit"
              style={{
                padding: '0.5rem 0.75rem',
                borderRadius: 6,
                border: 'none',
                backgroundColor: 'var(--diq-accent)',
                color: '#ffffff',
                fontWeight: 500,
                cursor: 'pointer',
              }}
            >
              Submit Dispute
            </button>
          </form>
        </section>
      </main>

      <EvidenceAndTimelinePanel
        selectedDispute={selectedDispute}
        evidenceDocs={evidenceDocs.filter(
          (d) => d.tenantId === activeSession.tenantId && d.caseId === selectedDispute?.id,
        )}
        outboxEvents={outboxEvents.filter(
          (e) => e.tenantId === activeSession.tenantId && e.caseId === selectedDispute?.id,
        )}
        timelineEvents={timelineEvents.filter(
          (t) => t.tenantId === activeSession.tenantId && t.caseId === selectedDispute?.id,
        )}
        dlqItems={dlqItems.filter((item) => item.tenantId === activeSession.tenantId)}
        onSubmitEvidence={handleSubmitEvidence}
        onSimulateDlqFailure={handleSimulateDlqFailure}
        onReplayDlq={handleReplayDlq}
      />
    </div>
  );
}
