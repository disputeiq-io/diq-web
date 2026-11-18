import { type SyntheticEvent, useState } from 'react';

import { SAMPLE_RECEIPT_TEXT } from '../data/seedDisputes';
import type {
  CaseOutboxEvent,
  DeadLetterMessage,
  DisputeCase,
  DocumentType,
  EvidenceDocument,
  TimelineEvent,
} from '../types/dispute';

export interface EvidenceSubmission {
  readonly caseId: string;
  readonly documentType: DocumentType;
  readonly fileName: string;
  readonly rawText: string;
}

export interface EvidenceAndTimelinePanelProps {
  readonly selectedDispute: DisputeCase | undefined;
  readonly evidenceDocs: readonly EvidenceDocument[];
  readonly outboxEvents: readonly CaseOutboxEvent[];
  readonly timelineEvents: readonly TimelineEvent[];
  readonly dlqItems: readonly DeadLetterMessage[];
  readonly onSubmitEvidence: (submission: EvidenceSubmission) => void;
  readonly onSimulateDlqFailure: (caseId: string) => void;
  readonly onReplayDlq: (dlqId: string) => void;
}

export function EvidenceAndTimelinePanel({
  selectedDispute,
  evidenceDocs,
  outboxEvents,
  timelineEvents,
  dlqItems,
  onSubmitEvidence,
  onSimulateDlqFailure,
  onReplayDlq,
}: EvidenceAndTimelinePanelProps) {
  const [documentType, setDocumentType] = useState<DocumentType>('RECEIPT');
  const [fileName, setFileName] = useState('evidence-receipt.txt');
  const [rawText, setRawText] = useState('');
  const [docError, setDocError] = useState<string | null>(null);

  if (selectedDispute === undefined) {
    return (
      <section
        aria-labelledby="evidence-empty-heading"
        style={{
          marginTop: '1.5rem',
          border: '1px solid var(--diq-border)',
          borderRadius: 8,
          backgroundColor: 'var(--diq-surface)',
          padding: '1rem',
        }}
      >
        <h2 id="evidence-empty-heading" style={{ fontSize: '1rem', fontWeight: 600, margin: 0 }}>
          Evidence IDP &amp; Event Backbone
        </h2>
        <p style={{ margin: '0.5rem 0 0', fontSize: '0.875rem', color: 'var(--diq-muted)' }}>
          Select or file a dispute case to inspect PAN/PII redaction, transactional outbox events,
          and DLQ replay controls.
        </p>
      </section>
    );
  }

  function handleExtractSubmit(event: SyntheticEvent<HTMLFormElement>) {
    event.preventDefault();
    if (selectedDispute === undefined) {
      return;
    }
    const cleanedName = fileName.trim();
    const cleanedText = rawText.trim();
    if (!cleanedName || !cleanedText) {
      setDocError('File name and OCR/receipt text are required.');
      return;
    }
    setDocError(null);
    onSubmitEvidence({
      caseId: selectedDispute.id,
      documentType,
      fileName: cleanedName,
      rawText: cleanedText,
    });
    setRawText('');
  }

  return (
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))',
        gap: '1.5rem',
        marginTop: '1.5rem',
      }}
    >
      <section
        aria-labelledby="idp-heading"
        style={{
          border: '1px solid var(--diq-border)',
          borderRadius: 8,
          backgroundColor: 'var(--diq-surface)',
          padding: '1rem',
        }}
      >
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '0.5rem',
            marginBottom: '0.75rem',
          }}
        >
          <h2 id="idp-heading" style={{ fontSize: '1rem', fontWeight: 600, margin: 0 }}>
            Evidence IDP &amp; Redaction Lab — {selectedDispute.externalReference}
          </h2>
          <button
            type="button"
            onClick={() => {
              setRawText(SAMPLE_RECEIPT_TEXT);
              setFileName('sample-receipt.txt');
              setDocError(null);
            }}
            style={{
              padding: '0.25rem 0.5rem',
              fontSize: '0.75rem',
              borderRadius: 6,
              border: '1px solid var(--diq-border)',
              backgroundColor: 'transparent',
              color: 'var(--diq-text)',
              cursor: 'pointer',
            }}
          >
            Load Sample Receipt
          </button>
        </div>

        <form onSubmit={handleExtractSubmit} style={{ display: 'grid', gap: '0.625rem' }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem' }}>
            <div>
              <label
                htmlFor="doc-type"
                style={{ display: 'block', fontSize: '0.8125rem', marginBottom: 4 }}
              >
                Document Type
              </label>
              <select
                id="doc-type"
                value={documentType}
                onChange={(e) => {
                  setDocumentType(e.target.value as DocumentType);
                }}
                style={{ width: '100%', padding: '0.375rem 0.5rem', boxSizing: 'border-box' }}
              >
                <option value="RECEIPT">RECEIPT</option>
                <option value="TRACKING">TRACKING</option>
                <option value="TERMS_OF_SERVICE">TERMS_OF_SERVICE</option>
                <option value="MERCHANT_REBUTTAL">MERCHANT_REBUTTAL</option>
                <option value="CARDHOLDER_STATEMENT">CARDHOLDER_STATEMENT</option>
              </select>
            </div>
            <div>
              <label
                htmlFor="doc-filename"
                style={{ display: 'block', fontSize: '0.8125rem', marginBottom: 4 }}
              >
                File Name
              </label>
              <input
                id="doc-filename"
                type="text"
                value={fileName}
                onChange={(e) => {
                  setFileName(e.target.value);
                }}
                style={{ width: '100%', padding: '0.375rem 0.5rem', boxSizing: 'border-box' }}
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="doc-raw-text"
              style={{ display: 'block', fontSize: '0.8125rem', marginBottom: 4 }}
            >
              Raw Receipt / Evidence Text (PAN/PII Masked Before Storage)
            </label>
            <textarea
              id="doc-raw-text"
              rows={4}
              value={rawText}
              onChange={(e) => {
                setRawText(e.target.value);
              }}
              placeholder="Paste synthetic receipt text with PAN, email, order ID, tracking..."
              style={{ width: '100%', padding: '0.375rem 0.5rem', boxSizing: 'border-box' }}
            />
          </div>

          {docError ? (
            <p role="alert" style={{ margin: 0, fontSize: '0.8125rem', color: '#b91c1c' }}>
              {docError}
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
            Extract &amp; Redact Evidence
          </button>
        </form>

        <div style={{ marginTop: '1rem', display: 'grid', gap: '0.625rem' }}>
          {evidenceDocs.map((doc) => (
            <article
              key={doc.id}
              style={{
                border: '1px solid var(--diq-border)',
                borderRadius: 6,
                padding: '0.625rem',
                fontSize: '0.8125rem',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.5rem' }}>
                <strong>
                  {doc.documentType} · {doc.fileName}
                </strong>
                <span style={{ color: 'var(--diq-muted)' }}>
                  Masked PANs: {doc.maskedPanCount} · PII: {doc.piiRedactedCount}
                </span>
              </div>
              <pre
                style={{
                  margin: '0.375rem 0',
                  whiteSpace: 'pre-wrap',
                  fontFamily: 'monospace',
                  fontSize: '0.75rem',
                }}
              >
                {doc.redactedText}
              </pre>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.375rem' }}>
                {Object.entries(doc.extractedFields).map(([k, v]) => (
                  <span
                    key={k}
                    style={{
                      border: '1px solid var(--diq-border)',
                      borderRadius: 4,
                      padding: '0.125rem 0.375rem',
                      fontSize: '0.75rem',
                    }}
                  >
                    {k}: {v}
                  </span>
                ))}
              </div>
            </article>
          ))}
        </div>
      </section>

      <section
        aria-labelledby="timeline-heading"
        style={{
          border: '1px solid var(--diq-border)',
          borderRadius: 8,
          backgroundColor: 'var(--diq-surface)',
          padding: '1rem',
        }}
      >
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '0.5rem',
            marginBottom: '0.75rem',
          }}
        >
          <h2 id="timeline-heading" style={{ fontSize: '1rem', fontWeight: 600, margin: 0 }}>
            Outbox, Inbox Timeline &amp; DLQ Replay
          </h2>
          <button
            type="button"
            onClick={() => {
              onSimulateDlqFailure(selectedDispute.id);
            }}
            style={{
              padding: '0.25rem 0.5rem',
              fontSize: '0.75rem',
              borderRadius: 6,
              border: '1px solid var(--diq-border)',
              backgroundColor: 'transparent',
              color: 'var(--diq-text)',
              cursor: 'pointer',
            }}
          >
            Simulate DLQ Failure
          </button>
        </div>

        <h3 style={{ fontSize: '0.875rem', fontWeight: 600, margin: '0 0 0.5rem' }}>
          Notification Stream ({timelineEvents.length})
        </h3>
        <ul style={{ margin: '0 0 1rem', paddingLeft: '1.125rem', fontSize: '0.8125rem' }}>
          {timelineEvents.map((ev) => (
            <li key={ev.eventId} style={{ marginBottom: '0.375rem' }}>
              <code>{ev.topic}</code> — {ev.summary}
            </li>
          ))}
        </ul>

        <h3 style={{ fontSize: '0.875rem', fontWeight: 600, margin: '0 0 0.5rem' }}>
          Transactional Outbox ({outboxEvents.length})
        </h3>
        <ul style={{ margin: '0 0 1rem', paddingLeft: '1.125rem', fontSize: '0.8125rem' }}>
          {outboxEvents.map((ev) => (
            <li key={ev.eventId} style={{ marginBottom: '0.25rem' }}>
              <code>{ev.topic}</code> ({ev.status})
            </li>
          ))}
        </ul>

        <h3 style={{ fontSize: '0.875rem', fontWeight: 600, margin: '0 0 0.5rem' }}>
          Dead Letter Queue ({dlqItems.length})
        </h3>
        {dlqItems.length === 0 ? (
          <p style={{ margin: 0, fontSize: '0.8125rem', color: 'var(--diq-muted)' }}>
            No dead-lettered events for active tenant.
          </p>
        ) : (
          <div style={{ display: 'grid', gap: '0.5rem' }}>
            {dlqItems.map((item) => (
              <div
                key={item.dlqId}
                style={{
                  border: '1px solid var(--diq-border)',
                  borderRadius: 6,
                  padding: '0.5rem',
                  fontSize: '0.8125rem',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: '0.5rem',
                }}
              >
                <div>
                  <code>{item.dlqTopic}</code> — {item.failureReason} (Replays: {item.replayCount})
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onReplayDlq(item.dlqId);
                  }}
                  style={{
                    padding: '0.25rem 0.5rem',
                    fontSize: '0.75rem',
                    borderRadius: 6,
                    border: 'none',
                    backgroundColor: 'var(--diq-accent)',
                    color: '#ffffff',
                    cursor: 'pointer',
                  }}
                >
                  Replay DLQ
                </button>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
