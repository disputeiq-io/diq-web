import { useState } from 'react';

import type {
  CaseOutboxEvent,
  DeadLetterMessage,
  DisputeCase,
  SseConnectionState,
  TimelineEvent,
} from '../types/dispute';

export interface EventBackboneViewProps {
  readonly selectedDispute: DisputeCase | undefined;
  readonly outboxEvents: readonly CaseOutboxEvent[];
  readonly timelineEvents: readonly TimelineEvent[];
  readonly dlqItems: readonly DeadLetterMessage[];
  readonly sseStatus: SseConnectionState;
  readonly livePushCount: number;
  readonly onSimulateDlqFailure: (caseId: string, reason?: string) => void;
  readonly onReplayDlq: (dlqId: string) => void;
  readonly onSendLiveNotification: (caseId: string) => void;
}

type EventsTab = 'timeline' | 'outbox' | 'dlq';

const FAILURE_PRESETS: readonly { readonly label: string; readonly reason: string }[] = [
  { label: 'Transient Broker Timeout', reason: 'Simulated transient broker timeout' },
  { label: 'Webhook 503 Outage', reason: 'Downstream issuer webhook HTTP 503 Service Unavailable' },
  { label: 'Avro Schema Poison Pill', reason: 'Apicurio Avro payload schema evolution mismatch' },
];

function formatPayloadPreview(payloadJson: string): string {
  try {
    const parsed: unknown = JSON.parse(payloadJson);
    return JSON.stringify(parsed, null, 2);
  } catch {
    return payloadJson;
  }
}

export function EventBackboneView({
  selectedDispute,
  outboxEvents,
  timelineEvents,
  dlqItems,
  sseStatus,
  livePushCount,
  onSimulateDlqFailure,
  onReplayDlq,
  onSendLiveNotification,
}: EventBackboneViewProps) {
  const [activeTab, setActiveTab] = useState<EventsTab>('timeline');
  const [failureReason, setFailureReason] = useState(
    FAILURE_PRESETS[0]?.reason ?? 'Simulated transient broker timeout',
  );

  if (selectedDispute === undefined) {
    return (
      <section aria-labelledby="events-empty-heading" className="diq-page">
        <h2 id="events-empty-heading" style={{ fontSize: '1.125rem', fontWeight: 600, margin: 0 }}>
          Outbox, Inbox Timeline &amp; DLQ Replay
        </h2>
        <div className="diq-empty-state">
          Select a dispute case in the sidebar to inspect its transactional outbox and consumer
          inbox timeline.
        </div>
      </section>
    );
  }

  const ssePillClass =
    sseStatus === 'connected'
      ? 'diq-pill diq-pill-success'
      : sseStatus === 'connecting'
        ? 'diq-pill diq-pill-warning'
        : 'diq-pill';

  return (
    <section aria-labelledby="timeline-heading" className="diq-page">
      <div className="diq-page-header">
        <div>
          <h2 id="timeline-heading" style={{ fontSize: '1.125rem', fontWeight: 600, margin: 0 }}>
            Events &amp; DLQ — {selectedDispute.externalReference}
          </h2>
          <p
            className="diq-prose"
            style={{ margin: '0.2rem 0 0', fontSize: '0.8125rem', color: 'var(--diq-muted)' }}
          >
            Transactional Outbox guarantees atomic emission; Consumer Inbox deduplicates DLQ
            replays.
          </p>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', alignItems: 'center' }}>
          <span className={ssePillClass}>
            {sseStatus === 'connected'
              ? `Live SSE: Connected (${String(livePushCount)} pushed)`
              : sseStatus === 'connecting'
                ? 'Live SSE: Connecting...'
                : 'SSE Stream: Local Mode'}
          </span>
          <button
            type="button"
            className="diq-btn-primary"
            onClick={() => {
              onSendLiveNotification(selectedDispute.id);
            }}
          >
            Send Live SSE Notification
          </button>
        </div>
      </div>

      <div role="tablist" aria-label="Event Backbone Views" className="diq-tabs">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'timeline'}
          className="diq-tab"
          onClick={() => {
            setActiveTab('timeline');
          }}
        >
          Live Timeline ({timelineEvents.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'outbox'}
          className="diq-tab"
          onClick={() => {
            setActiveTab('outbox');
          }}
        >
          Transactional Outbox ({outboxEvents.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'dlq'}
          className="diq-tab"
          onClick={() => {
            setActiveTab('dlq');
          }}
        >
          Dead Letter Queue ({dlqItems.length})
        </button>
      </div>

      {activeTab === 'timeline' ? (
        <div className="diq-card">
          <h3 style={{ fontSize: '0.9375rem', fontWeight: 600, margin: '0 0 0.65rem' }}>
            Notification Stream ({timelineEvents.length})
          </h3>
          {timelineEvents.length === 0 ? (
            <div className="diq-empty-state">
              No timeline notifications ingested for this case yet.
            </div>
          ) : (
            <ul style={{ margin: 0, paddingLeft: '1.125rem', fontSize: '0.8125rem' }}>
              {timelineEvents.map((ev) => (
                <li key={ev.eventId} style={{ marginBottom: '0.45rem' }}>
                  <code>{ev.topic}</code> — {ev.summary}
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}

      {activeTab === 'outbox' ? (
        <div className="diq-card" style={{ display: 'grid', gap: '0.65rem' }}>
          <h3 style={{ fontSize: '0.9375rem', fontWeight: 600, margin: 0 }}>
            Transactional Outbox ({outboxEvents.length})
          </h3>
          {outboxEvents.length === 0 ? (
            <div className="diq-empty-state">
              No transactional outbox rows recorded for this case yet.
            </div>
          ) : (
            <ul
              style={{
                margin: 0,
                padding: 0,
                listStyle: 'none',
                display: 'grid',
                gap: '0.6rem',
                fontSize: '0.8125rem',
              }}
            >
              {outboxEvents.map((ev) => (
                <li
                  key={ev.eventId}
                  style={{
                    border: '1px solid var(--diq-border)',
                    borderRadius: 'var(--diq-radius-sm)',
                    padding: '0.6rem 0.75rem',
                    backgroundColor: 'var(--diq-bg)',
                    display: 'grid',
                    gap: '0.4rem',
                    minWidth: 0,
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      flexWrap: 'wrap',
                      alignItems: 'center',
                      gap: '0.45rem',
                    }}
                  >
                    <code style={{ overflowWrap: 'anywhere' }}>{ev.topic}</code>
                    <span className="diq-pill">{ev.status}</span>
                  </div>
                  <pre
                    className="diq-event-payload diq-mono"
                    style={{
                      margin: 0,
                      padding: '0.5rem 0.65rem',
                      borderRadius: 'var(--diq-radius-sm)',
                      border: '1px solid var(--diq-border)',
                      backgroundColor: 'var(--diq-surface-subtle)',
                      color: 'var(--diq-muted)',
                      fontSize: '0.75rem',
                      lineHeight: 1.45,
                      whiteSpace: 'pre-wrap',
                      overflowWrap: 'anywhere',
                      overflowX: 'auto',
                      maxHeight: '10rem',
                    }}
                  >
                    {formatPayloadPreview(ev.payloadJson)}
                  </pre>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}

      {activeTab === 'dlq' ? (
        <div className="diq-card" style={{ display: 'grid', gap: '0.875rem' }}>
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: '0.625rem',
            }}
          >
            <h3 style={{ fontSize: '0.9375rem', fontWeight: 600, margin: 0 }}>
              Dead Letter Queue ({dlqItems.length})
            </h3>
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.5rem' }}>
              <label htmlFor="dlq-failure-preset" className="diq-field-label" style={{ margin: 0 }}>
                Simulate Failure
              </label>
              <select
                id="dlq-failure-preset"
                className="diq-select"
                style={{ width: 'auto', minWidth: 210, maxWidth: '100%' }}
                value={failureReason}
                onChange={(e) => {
                  setFailureReason(e.target.value);
                }}
              >
                {FAILURE_PRESETS.map((preset) => (
                  <option key={preset.label} value={preset.reason}>
                    {preset.label}
                  </option>
                ))}
              </select>
              <button
                type="button"
                className="diq-btn"
                onClick={() => {
                  onSimulateDlqFailure(selectedDispute.id, failureReason);
                }}
              >
                Simulate DLQ Failure
              </button>
            </div>
          </div>

          {dlqItems.length === 0 ? (
            <div className="diq-empty-state">
              <span>
                No dead-lettered events for active tenant. Click{' '}
                <strong>Simulate DLQ Failure</strong> to test poison-pill routing and deterministic
                replay.
              </span>
            </div>
          ) : (
            <div style={{ display: 'grid', gap: '0.625rem' }}>
              {dlqItems.map((item) => (
                <div
                  key={item.dlqId}
                  className="diq-dlq-row"
                  style={{
                    border: '1px solid var(--diq-border)',
                    borderRadius: 'var(--diq-radius-sm)',
                    padding: '0.65rem 0.75rem',
                    fontSize: '0.8125rem',
                    backgroundColor: 'var(--diq-bg)',
                    display: 'flex',
                    flexWrap: 'wrap',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: '0.65rem',
                  }}
                >
                  <div style={{ flex: '1 1 220px', minWidth: 0 }}>
                    <div>
                      <code style={{ overflowWrap: 'anywhere' }}>{item.dlqTopic}</code>
                    </div>
                    <div style={{ color: 'var(--diq-muted)', marginTop: 2 }}>
                      {item.failureReason} (Replays: {item.replayCount})
                    </div>
                  </div>
                  <button
                    type="button"
                    className="diq-btn-primary"
                    style={{ whiteSpace: 'nowrap', flexShrink: 0 }}
                    onClick={() => {
                      onReplayDlq(item.dlqId);
                    }}
                  >
                    Replay DLQ
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : null}
    </section>
  );
}
