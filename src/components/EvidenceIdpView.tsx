import { type DragEvent, type SyntheticEvent, useRef, useState } from 'react';

import { EVIDENCE_IDP_PRESETS, SAMPLE_RECEIPT_TEXT } from '../data/seedDisputes';
import type { DisputeCase, DocumentType, EvidenceDocument } from '../types/dispute';
import { EvidenceChecklistCard } from './EvidenceChecklistCard';

const MAX_EVIDENCE_FILE_BYTES = 5 * 1024 * 1024;
const ALLOWED_EVIDENCE_EXTENSIONS = new Set(['.txt', '.csv', '.json', '.md', '.pdf']);

export interface EvidenceSubmission {
  readonly caseId: string;
  readonly documentType: DocumentType;
  readonly fileName: string;
  readonly rawText: string;
}

export interface EvidenceFileUpload {
  readonly caseId: string;
  readonly documentType: DocumentType;
  readonly fileName: string;
  readonly contentType: string;
  readonly contentBase64: string;
  readonly fallbackRawText: string;
}

export interface EvidenceIdpViewProps {
  readonly selectedDispute: DisputeCase | undefined;
  readonly evidenceDocs: readonly EvidenceDocument[];
  readonly onSubmitEvidence: (submission: EvidenceSubmission) => void;
  readonly onUploadEvidenceFile?: (upload: EvidenceFileUpload) => Promise<void> | void;
}

function uint8ArrayToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

async function readFileAsBytes(file: File): Promise<Uint8Array> {
  if (typeof file.arrayBuffer === 'function') {
    return new Uint8Array(await file.arrayBuffer());
  }
  return await new Promise<Uint8Array>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (reader.result instanceof ArrayBuffer) {
        resolve(new Uint8Array(reader.result));
      } else {
        reject(new Error('Unable to read uploaded file bytes.'));
      }
    };
    reader.onerror = () => {
      reject(new Error('Unable to read uploaded file bytes.'));
    };
    reader.readAsArrayBuffer(file);
  });
}

function isAllowedEvidenceFileName(name: string): boolean {
  const lower = name.trim().toLowerCase();
  const dotIdx = lower.lastIndexOf('.');
  if (dotIdx < 0) {
    return false;
  }
  return ALLOWED_EVIDENCE_EXTENSIONS.has(lower.slice(dotIdx));
}

export function EvidenceIdpView({
  selectedDispute,
  evidenceDocs,
  onSubmitEvidence,
  onUploadEvidenceFile,
}: EvidenceIdpViewProps) {
  const [selectedPresetIdx, setSelectedPresetIdx] = useState('');
  const [documentType, setDocumentType] = useState<DocumentType>('RECEIPT');
  const [fileName, setFileName] = useState('evidence-receipt.txt');
  const [rawText, setRawText] = useState('');
  const [docError, setDocError] = useState<string | null>(null);
  const [isDragActive, setIsDragActive] = useState(false);
  const [isUploadingFile, setIsUploadingFile] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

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

  function handlePresetSelect(indexValue: string) {
    setSelectedPresetIdx(indexValue);
    if (!indexValue) {
      return;
    }
    const preset = EVIDENCE_IDP_PRESETS[Number.parseInt(indexValue, 10)];
    if (!preset) {
      return;
    }
    setDocumentType(preset.documentType);
    setFileName(preset.fileName);
    setRawText(preset.rawText);
    setDocError(null);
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
    setSelectedPresetIdx('');
  }

  async function processUploadedFile(file: File | undefined) {
    if (!file || selectedDispute === undefined) {
      return;
    }
    if (!isAllowedEvidenceFileName(file.name)) {
      setDocError('Unsupported file type. Allowed formats: .txt, .csv, .json, .md, .pdf.');
      return;
    }
    if (file.size > MAX_EVIDENCE_FILE_BYTES) {
      setDocError('File exceeds the 5 MB upload size limit.');
      return;
    }
    if (file.size === 0) {
      setDocError('Uploaded file is empty.');
      return;
    }

    setDocError(null);
    setIsUploadingFile(true);
    try {
      const bytes = await readFileAsBytes(file);
      const contentBase64 = uint8ArrayToBase64(bytes);
      const isPdf = file.name.toLowerCase().endsWith('.pdf');
      const decodedText = isPdf
        ? `Uploaded PDF evidence (${file.name}, ${String(bytes.length)} bytes)`
        : new TextDecoder('utf-8', { fatal: false }).decode(bytes).trim() ||
          `Uploaded evidence (${file.name})`;
      const contentType = file.type || (isPdf ? 'application/pdf' : 'text/plain');

      if (onUploadEvidenceFile !== undefined) {
        await onUploadEvidenceFile({
          caseId: selectedDispute.id,
          documentType,
          fileName: file.name,
          contentType,
          contentBase64,
          fallbackRawText: decodedText,
        });
      } else {
        onSubmitEvidence({
          caseId: selectedDispute.id,
          documentType,
          fileName: file.name,
          rawText: decodedText,
        });
      }
      setFileName(file.name);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to upload evidence file.';
      setDocError(message);
    } finally {
      setIsUploadingFile(false);
    }
  }

  function handleDragOver(event: DragEvent<HTMLElement>) {
    event.preventDefault();
    setIsDragActive(true);
  }

  function handleDragLeave(event: DragEvent<HTMLElement>) {
    if (event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget)) {
      return;
    }
    setIsDragActive(false);
  }

  function handleDrop(event: DragEvent<HTMLElement>) {
    event.preventDefault();
    setIsDragActive(false);
    const dropped = event.dataTransfer.files[0];
    void processUploadedFile(dropped);
  }

  return (
    <section aria-labelledby="idp-heading" style={{ display: 'grid', gap: '1rem' }}>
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
          <p style={{ margin: '0.2rem 0 0', fontSize: '0.8125rem', color: 'var(--diq-muted)' }}>
            Luhn-valid card PANs, emails, and phones are masked before persistence or Kafka
            publishing.
          </p>
        </div>
        <button
          type="button"
          className="diq-btn"
          onClick={() => {
            setSelectedPresetIdx('0');
            setDocumentType('RECEIPT');
            setFileName('sample-receipt.txt');
            setRawText(SAMPLE_RECEIPT_TEXT);
            setDocError(null);
          }}
        >
          Load Sample Receipt
        </button>
      </div>

      <div className="diq-split-2">
        <form
          onSubmit={handleExtractSubmit}
          className="diq-card"
          style={{ display: 'grid', gap: '0.75rem' }}
        >
          <div>
            <label
              htmlFor="evidence-preset-select"
              style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, marginBottom: 4 }}
            >
              Load Sample Document
            </label>
            <select
              id="evidence-preset-select"
              className="diq-select"
              value={selectedPresetIdx}
              onChange={(e) => {
                handlePresetSelect(e.target.value);
              }}
            >
              <option value="">Choose a synthetic document fixture...</option>
              {EVIDENCE_IDP_PRESETS.map((preset, idx) => (
                <option key={preset.id} value={String(idx)}>
                  {preset.label}
                </option>
              ))}
            </select>
          </div>

          <div className="diq-grid-2">
            <div>
              <label
                htmlFor="doc-type"
                style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, marginBottom: 4 }}
              >
                Document Type
              </label>
              <select
                id="doc-type"
                className="diq-select"
                value={documentType}
                onChange={(e) => {
                  setDocumentType(e.target.value as DocumentType);
                }}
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
                style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, marginBottom: 4 }}
              >
                File Name
              </label>
              <input
                id="doc-filename"
                type="text"
                className="diq-input"
                value={fileName}
                onChange={(e) => {
                  setFileName(e.target.value);
                }}
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="doc-raw-text"
              style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, marginBottom: 4 }}
            >
              Raw Receipt / Evidence Text (PAN/PII Masked Before Storage)
            </label>
            <textarea
              id="doc-raw-text"
              rows={6}
              className="diq-input"
              value={rawText}
              onChange={(e) => {
                setRawText(e.target.value);
              }}
              placeholder="Choose a sample document above or paste text containing synthetic PAN/PII..."
            />
          </div>

          <div style={{ display: 'grid', gap: '0.4rem' }}>
            <label
              htmlFor="evidence-file-upload"
              style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600 }}
            >
              Upload Evidence File (.txt, .csv, .json, .md, .pdf)
            </label>
            <input
              ref={fileInputRef}
              id="evidence-file-upload"
              type="file"
              accept=".txt,.csv,.json,.md,.pdf"
              disabled={isUploadingFile}
              style={{ width: '100%' }}
              onDragOver={handleDragOver}
              onDragLeave={handleDragLeave}
              onDrop={handleDrop}
              onChange={(e) => {
                const chosen = e.target.files?.[0];
                e.target.value = '';
                void processUploadedFile(chosen);
              }}
            />
            <button
              type="button"
              className="diq-dropzone"
              data-drag-active={isDragActive ? 'true' : 'false'}
              disabled={isUploadingFile}
              onClick={() => {
                fileInputRef.current?.click();
              }}
              onDragOver={handleDragOver}
              onDragLeave={handleDragLeave}
              onDrop={handleDrop}
            >
              <span style={{ fontSize: '0.78125rem', fontWeight: 600 }}>
                {isUploadingFile
                  ? 'Uploading via presigned document gateway...'
                  : 'Drop evidence file anywhere here, or click to browse'}
              </span>
              <span style={{ fontSize: '0.71875rem', color: 'var(--diq-muted)' }}>
                Max 5 MB (.txt, .csv, .json, .md, .pdf). Presigned upload + automatic PAN/PII
                redaction.
              </span>
            </button>
          </div>

          {docError ? (
            <p
              role="alert"
              style={{ margin: 0, fontSize: '0.8125rem', color: 'var(--diq-danger)' }}
            >
              {docError}
            </p>
          ) : null}

          <button type="submit" className="diq-btn-primary">
            Extract &amp; Redact Evidence
          </button>
        </form>

        <div style={{ display: 'grid', gap: '0.625rem' }}>
          <EvidenceChecklistCard
            reasonCode={selectedDispute.reasonCode}
            evidenceDocs={evidenceDocs}
          />
          <h3 style={{ fontSize: '0.9375rem', fontWeight: 600, margin: 0 }}>
            Redacted Evidence Vault ({evidenceDocs.length})
          </h3>
          {evidenceDocs.length === 0 ? (
            <p
              className="diq-card"
              style={{ margin: 0, fontSize: '0.8125rem', color: 'var(--diq-muted)' }}
            >
              No evidence extracted for {selectedDispute.externalReference} yet. Load a sample
              document and click <strong>Extract &amp; Redact Evidence</strong>.
            </p>
          ) : (
            evidenceDocs.map((doc) => (
              <article key={doc.id} className="diq-card" style={{ padding: '0.8rem 0.9rem' }}>
                <div
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    justifyContent: 'space-between',
                    gap: '0.5rem',
                    fontSize: '0.8125rem',
                  }}
                >
                  <strong>
                    {doc.documentType} · {doc.fileName}
                  </strong>
                  <span className="diq-pill">
                    Masked PANs: {doc.maskedPanCount} · PII: {doc.piiRedactedCount}
                  </span>
                </div>

                <div
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    gap: '0.35rem',
                    marginTop: '0.45rem',
                  }}
                >
                  {Object.entries(doc.extractedFields).map(([k, v]) => (
                    <span key={k} className="diq-pill" style={{ borderRadius: 4 }}>
                      {k}: {v}
                    </span>
                  ))}
                </div>

                <details className="diq-disclosure" style={{ marginTop: '0.5rem' }}>
                  <summary>Show Redacted Text</summary>
                  <pre
                    style={{
                      margin: '0.45rem 0 0',
                      padding: '0.5rem',
                      borderRadius: 6,
                      backgroundColor: 'var(--diq-surface)',
                      whiteSpace: 'pre-wrap',
                      fontFamily: 'monospace',
                      fontSize: '0.75rem',
                    }}
                  >
                    {doc.redactedText}
                  </pre>
                </details>
              </article>
            ))
          )}
        </div>
      </div>
    </section>
  );
}
