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

const FAILURE_PRESETS: readonly { readonly label: string; readonly reason: string }[] = [
  { label: 'Simulate DLQ Failure', reason: 'Simulated transient broker timeout' },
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
    <section aria-labelledby="timeline-heading" style={{ display: 'grid', gap: '1.25rem' }}>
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
            Outbox, Inbox Timeline &amp; DLQ Replay — {selectedDispute.externalReference}
          </h2>
          <p style={{ margin: '0.25rem 0 0', fontSize: '0.8125rem', color: 'var(--diq-muted)' }}>
            Transactional Outbox writes atomically with PostgreSQL state; Consumer Inbox guarantees
            effectively-once processing under DLQ replay.
          </p>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', alignItems: 'center' }}>
          <span
            style={{
              padding: '0.25rem 0.55rem',
              fontSize: '0.75rem',
              borderRadius: 999,
              border:
                sseStatus === 'connected' ? '1px solid #15803d' : '1px solid var(--diq-border)',
              color: sseStatus === 'connected' ? '#15803d' : 'var(--diq-muted)',
              fontWeight: 600,
            }}
          >
            {sseStatus === 'connected'
              ? `Live SSE Stream: Connected (${String(livePushCount)} pushed)`
              : sseStatus === 'connecting'
                ? 'Live SSE Stream: Connecting...'
                : 'SSE Stream: Local Mode'}
          </span>
          <button
            type="button"
            onClick={() => {
              onSendLiveNotification(selectedDispute.id);
            }}
            style={{
              padding: '0.35rem 0.65rem',
              fontSize: '0.75rem',
              borderRadius: 6,
              border: 'none',
              backgroundColor: 'var(--diq-accent)',
              color: '#ffffff',
              fontWeight: 500,
              cursor: 'pointer',
            }}
          >
            Send Live SSE Notification
          </button>
          {FAILURE_PRESETS.map((preset) => (
            <button
              key={preset.label}
              type="button"
              onClick={() => {
                onSimulateDlqFailure(selectedDispute.id, preset.reason);
              }}
              style={{
                padding: '0.35rem 0.65rem',
                fontSize: '0.75rem',
                borderRadius: 6,
                border: '1px solid var(--diq-border)',
                backgroundColor: 'var(--diq-surface)',
                color: 'var(--diq-text)',
                cursor: 'pointer',
              }}
            >
              {preset.label}
            </button>
          ))}
        </div>
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))',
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
          }}
        >
          <h3 style={{ fontSize: '0.9375rem', fontWeight: 600, margin: '0 0 0.75rem' }}>
            Notification Stream ({timelineEvents.length})
          </h3>
          {timelineEvents.length === 0 ? (
            <p style={{ margin: 0, fontSize: '0.8125rem', color: 'var(--diq-muted)' }}>
              No timeline notifications ingested for this case yet.
            </p>
          ) : (
            <ul style={{ margin: 0, paddingLeft: '1.125rem', fontSize: '0.8125rem' }}>
              {timelineEvents.map((ev) => (
                <li key={ev.eventId} style={{ marginBottom: '0.5rem' }}>
                  <code>{ev.topic}</code> — {ev.summary}
                </li>
              ))}
            </ul>
          )}

          <h3 style={{ fontSize: '0.9375rem', fontWeight: 600, margin: '1.25rem 0 0.75rem' }}>
            Transactional Outbox ({outboxEvents.length})
          </h3>
          {outboxEvents.length === 0 ? (
            <p style={{ margin: 0, fontSize: '0.8125rem', color: 'var(--diq-muted)' }}>
              No transactional outbox rows recorded for this case yet.
            </p>
          ) : (
            <ul style={{ margin: 0, paddingLeft: '1.125rem', fontSize: '0.8125rem' }}>
              {outboxEvents.map((ev) => (
                <li key={ev.eventId} style={{ marginBottom: '0.375rem' }}>
                  <code>{ev.topic}</code> ({ev.status}) ·{' '}
                  <span style={{ color: 'var(--diq-muted)', fontFamily: 'monospace' }}>
                    {ev.payloadJson}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div
          style={{
            border: '1px solid var(--diq-border)',
            borderRadius: 8,
            backgroundColor: 'var(--diq-surface)',
            padding: '1rem',
          }}
        >
          <h3 style={{ fontSize: '0.9375rem', fontWeight: 600, margin: '0 0 0.75rem' }}>
            Dead Letter Queue ({dlqItems.length})
          </h3>
          {dlqItems.length === 0 ? (
            <p style={{ margin: 0, fontSize: '0.8125rem', color: 'var(--diq-muted)' }}>
              No dead-lettered events for active tenant. Click Simulate DLQ Failure above to test
              poison-pill routing and deterministic replay.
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
                    onClick={() => {
                      onReplayDlq(item.dlqId);
                    }}
                    style={{
                      padding: '0.35rem 0.65rem',
                      fontSize: '0.75rem',
                      borderRadius: 6,
                      border: 'none',
                      backgroundColor: 'var(--diq-accent)',
                      color: '#ffffff',
                      cursor: 'pointer',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    Replay DLQ
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
