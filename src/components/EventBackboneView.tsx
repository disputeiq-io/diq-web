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
      <section aria-labelledby="events-empty-heading">
        <h2 id="events-empty-heading" style={{ fontSize: '1.125rem', fontWeight: 600 }}>
          Outbox, Inbox Timeline &amp; DLQ Replay
        </h2>
        <p style={{ color: 'var(--diq-muted)' }}>
          Select a dispute case in the sidebar to inspect its transactional outbox and consumer
          inbox timeline.
        </p>
      </section>
    );
  }

  return (
    <section aria-labelledby="timeline-heading" style={{ display: 'grid', gap: '0.875rem' }}>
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
          <h2 id="timeline-heading" style={{ fontSize: '1.125rem', fontWeight: 600, margin: 0 }}>
            Events &amp; DLQ — {selectedDispute.externalReference}
          </h2>
          <p style={{ margin: '0.2rem 0 0', fontSize: '0.8125rem', color: 'var(--diq-muted)' }}>
            Transactional Outbox guarantees atomic emission; Consumer Inbox deduplicates DLQ
            replays.
          </p>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', alignItems: 'center' }}>
          <span
            className="diq-pill"
            style={{
              borderColor: sseStatus === 'connected' ? '#15803d' : 'var(--diq-border)',
              color: sseStatus === 'connected' ? '#15803d' : 'var(--diq-muted)',
              fontWeight: 600,
            }}
          >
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
            <p style={{ margin: 0, fontSize: '0.8125rem', color: 'var(--diq-muted)' }}>
              No timeline notifications ingested for this case yet.
            </p>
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
        <div className="diq-card">
          <h3 style={{ fontSize: '0.9375rem', fontWeight: 600, margin: '0 0 0.65rem' }}>
            Transactional Outbox ({outboxEvents.length})
          </h3>
          {outboxEvents.length === 0 ? (
            <p style={{ margin: 0, fontSize: '0.8125rem', color: 'var(--diq-muted)' }}>
              No transactional outbox rows recorded for this case yet.
            </p>
          ) : (
            <ul style={{ margin: 0, paddingLeft: '1.125rem', fontSize: '0.8125rem' }}>
              {outboxEvents.map((ev) => (
                <li key={ev.eventId} style={{ marginBottom: '0.4rem' }}>
                  <code>{ev.topic}</code> ({ev.status}) ·{' '}
                  <span style={{ color: 'var(--diq-muted)', fontFamily: 'monospace' }}>
                    {ev.payloadJson}
                  </span>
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
              <label htmlFor="dlq-failure-preset" style={{ fontSize: '0.75rem', fontWeight: 600 }}>
                Simulate Failure
              </label>
              <select
                id="dlq-failure-preset"
                className="diq-select"
                style={{ width: 'auto', minWidth: 210 }}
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
            <p style={{ margin: 0, fontSize: '0.8125rem', color: 'var(--diq-muted)' }}>
              No dead-lettered events for active tenant. Click <strong>Simulate DLQ Failure</strong>{' '}
              to test poison-pill routing and deterministic replay.
            </p>
          ) : (
            <div style={{ display: 'grid', gap: '0.625rem' }}>
              {dlqItems.map((item) => (
                <div
                  key={item.dlqId}
                  style={{
                    border: '1px solid var(--diq-border)',
                    borderRadius: 6,
                    padding: '0.65rem',
                    fontSize: '0.8125rem',
                    backgroundColor: 'var(--diq-bg)',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: '0.65rem',
                  }}
                >
                  <div>
                    <div>
                      <code>{item.dlqTopic}</code>
                    </div>
                    <div style={{ color: 'var(--diq-muted)', marginTop: 2 }}>
                      {item.failureReason} (Replays: {item.replayCount})
                    </div>
                  </div>
                  <button
                    type="button"
                    className="diq-btn-primary"
                    style={{ whiteSpace: 'nowrap' }}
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
