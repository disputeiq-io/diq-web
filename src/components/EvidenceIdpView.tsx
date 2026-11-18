import { type SyntheticEvent, useState } from 'react';

import { EVIDENCE_IDP_PRESETS, SAMPLE_RECEIPT_TEXT } from '../data/seedDisputes';
import type { DisputeCase, DocumentType, EvidenceDocument } from '../types/dispute';

export interface EvidenceSubmission {
  readonly caseId: string;
  readonly documentType: DocumentType;
  readonly fileName: string;
  readonly rawText: string;
}

export interface EvidenceIdpViewProps {
  readonly selectedDispute: DisputeCase | undefined;
  readonly evidenceDocs: readonly EvidenceDocument[];
  readonly onSubmitEvidence: (submission: EvidenceSubmission) => void;
}

export function EvidenceIdpView({
  selectedDispute,
  evidenceDocs,
  onSubmitEvidence,
}: EvidenceIdpViewProps) {
  const [documentType, setDocumentType] = useState<DocumentType>('RECEIPT');
  const [fileName, setFileName] = useState('evidence-receipt.txt');
  const [rawText, setRawText] = useState('');
  const [docError, setDocError] = useState<string | null>(null);

  if (selectedDispute === undefined) {
    return (
      <section aria-labelledby="idp-empty-heading">
        <h2 id="idp-empty-heading" style={{ fontSize: '1.125rem', fontWeight: 600 }}>
          Evidence IDP &amp; Redaction Lab
        </h2>
        <p style={{ color: 'var(--diq-muted)' }}>
          Select a dispute case in the sidebar to test OCR extraction and Luhn PAN/PII redaction.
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
    <section aria-labelledby="idp-heading" style={{ display: 'grid', gap: '1.25rem' }}>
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
          <h2 id="idp-heading" style={{ fontSize: '1.125rem', fontWeight: 600, margin: 0 }}>
            Evidence IDP &amp; Redaction Lab — {selectedDispute.externalReference}
          </h2>
          <p style={{ margin: '0.25rem 0 0', fontSize: '0.8125rem', color: 'var(--diq-muted)' }}>
            Luhn-valid card PANs, email addresses, and phone numbers are masked prior to database
            storage or Kafka event emission.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setDocumentType('RECEIPT');
            setFileName('sample-receipt.txt');
            setRawText(SAMPLE_RECEIPT_TEXT);
            setDocError(null);
          }}
          style={{
            padding: '0.375rem 0.75rem',
            fontSize: '0.8125rem',
            borderRadius: 6,
            border: '1px solid var(--diq-border)',
            backgroundColor: 'var(--diq-surface)',
            color: 'var(--diq-text)',
            cursor: 'pointer',
          }}
        >
          Load Sample Receipt
        </button>
      </div>

      <div
        style={{
          border: '1px solid var(--diq-border)',
          borderRadius: 8,
          backgroundColor: 'var(--diq-surface)',
          padding: '0.875rem',
        }}
      >
        <div style={{ fontSize: '0.75rem', fontWeight: 600, marginBottom: '0.5rem' }}>
          One-Click Sample Evidence Presets (Click to Populate OCR Text):
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
          {EVIDENCE_IDP_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => {
                setDocumentType(preset.documentType);
                setFileName(preset.fileName);
                setRawText(preset.rawText);
                setDocError(null);
              }}
              style={{
                padding: '0.3rem 0.6rem',
                fontSize: '0.75rem',
                borderRadius: 6,
                border: '1px solid var(--diq-border)',
                backgroundColor: 'var(--diq-bg)',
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
          gridTemplateColumns: 'minmax(300px, 1fr) minmax(320px, 1.15fr)',
          gap: '1.25rem',
          alignItems: 'start',
        }}
      >
        <form
          onSubmit={handleExtractSubmit}
          style={{
            border: '1px solid var(--diq-border)',
            borderRadius: 8,
            backgroundColor: 'var(--diq-surface)',
            padding: '1rem',
            display: 'grid',
            gap: '0.75rem',
          }}
        >
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.625rem' }}>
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
              rows={6}
              value={rawText}
              onChange={(e) => {
                setRawText(e.target.value);
              }}
              placeholder="Choose a preset above or paste receipt text with PAN, email, order ID, tracking..."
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

        <div style={{ display: 'grid', gap: '0.75rem' }}>
          <h3 style={{ fontSize: '0.9375rem', fontWeight: 600, margin: 0 }}>
            Redacted Evidence Vault for {selectedDispute.externalReference} ({evidenceDocs.length})
          </h3>
          {evidenceDocs.length === 0 ? (
            <p
              style={{
                border: '1px solid var(--diq-border)',
                borderRadius: 8,
                backgroundColor: 'var(--diq-surface)',
                padding: '1rem',
                margin: 0,
                fontSize: '0.8125rem',
                color: 'var(--diq-muted)',
              }}
            >
              No evidence extracted for this case yet. Pick one of the 5 presets above and click
              Extract &amp; Redact Evidence.
            </p>
          ) : (
            evidenceDocs.map((doc) => (
              <article
                key={doc.id}
                style={{
                  border: '1px solid var(--diq-border)',
                  borderRadius: 8,
                  backgroundColor: 'var(--diq-surface)',
                  padding: '0.875rem',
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
                    margin: '0.5rem 0',
                    padding: '0.5rem',
                    borderRadius: 6,
                    backgroundColor: 'var(--diq-bg)',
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
                        padding: '0.125rem 0.4rem',
                        fontSize: '0.75rem',
                      }}
                    >
                      {k}: {v}
                    </span>
                  ))}
                </div>
              </article>
            ))
          )}
        </div>
      </div>
    </section>
  );
}
