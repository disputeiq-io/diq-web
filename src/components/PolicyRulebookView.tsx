import { type SyntheticEvent, useState } from 'react';

import type { KnowledgeChunkItem } from '../types/dispute';

export interface PolicyIngestInput {
  readonly ruleCode: string;
  readonly title: string;
  readonly reasonCode: string;
  readonly content: string;
}

export interface PolicyRulebookViewProps {
  readonly knowledgeChunks: readonly KnowledgeChunkItem[];
  readonly onSearchKnowledge: (query: string, reasonCode: string) => void;
  readonly onIngestKnowledge: (input: PolicyIngestInput) => void;
}

const SAMPLE_QUERIES: readonly {
  readonly label: string;
  readonly query: string;
  readonly reasonCode: string;
}[] = [
  {
    label: '10.4 CE 3.0 Device & IP Match',
    query:
      'Compelling Evidence 3.0 two prior undisputed transactions device fingerprint IP address',
    reasonCode: '10.4-CARD-ABSENT-FRAUD',
  },
  {
    label: '13.1 Signed Proof of Delivery',
    query: 'tangible goods carrier signed proof of delivery AVS billing address',
    reasonCode: '13.1-MERCHANDISE-NOT-RECEIVED',
  },
  {
    label: '12.6 Duplicate Terminal Settlement',
    query: 'duplicate processing same settlement batch distinct invoice credit reversal',
    reasonCode: '12.6-DUPLICATE-PROCESSING',
  },
  {
    label: '13.7 Cancelled Recurring Notice',
    query: 'cancelled subscription 7 days renewal reminder usage after billing',
    reasonCode: '13.7-CANCELLED-RECURRING',
  },
];

export function PolicyRulebookView({
  knowledgeChunks,
  onSearchKnowledge,
  onIngestKnowledge,
}: PolicyRulebookViewProps) {
  const [searchQuery, setSearchQuery] = useState(
    'Compelling Evidence 3.0 prior undisputed device fingerprint IP match',
  );
  const [reasonFilter, setReasonFilter] = useState('');
  const [isIngestOpen, setIsIngestOpen] = useState(false);
  const [newRuleCode, setNewRuleCode] = useState('PLAYBOOK-TENANT-104');
  const [newTitle, setNewTitle] = useState('Tenant Enterprise SaaS Telemetry Playbook');
  const [newReasonCode, setNewReasonCode] = useState('10.4-CARD-ABSENT-FRAUD');
  const [newContent, setNewContent] = useState(
    'For enterprise cloud renewals over $250, always attach OAuth2 audit logs, SSO SAML assertion timestamps, and 90-day API key invocation history alongside CE 3.0 device fingerprints.',
  );

  function handleSearchSubmit(event: SyntheticEvent<HTMLFormElement>) {
    event.preventDefault();
    onSearchKnowledge(searchQuery.trim(), reasonFilter);
  }

  function handleIngestSubmit(event: SyntheticEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!newRuleCode.trim() || !newTitle.trim() || !newContent.trim()) {
      return;
    }
    onIngestKnowledge({
      ruleCode: newRuleCode.trim(),
      title: newTitle.trim(),
      reasonCode: newReasonCode,
      content: newContent.trim(),
    });
    setIsIngestOpen(false);
  }

  return (
    <section aria-labelledby="rulebook-heading" className="diq-page">
      <div className="diq-page-header">
        <div>
          <h2 id="rulebook-heading" style={{ fontSize: '1.125rem', fontWeight: 600, margin: 0 }}>
            Policy Rulebook &amp; Hybrid RAG Knowledge Base ({knowledgeChunks.length})
          </h2>
          <p
            className="diq-prose"
            style={{ margin: '0.2rem 0 0', fontSize: '0.8125rem', color: 'var(--diq-muted)' }}
          >
            Tenant-isolated pgvector cosine + BM25 Reciprocal Rank Fusion (RRF) search across card
            network playbooks.
          </p>
        </div>

        <button
          type="button"
          className="diq-btn-primary"
          aria-expanded={isIngestOpen}
          onClick={() => {
            setIsIngestOpen((open) => !open);
          }}
        >
          {isIngestOpen ? 'Close Playbook Drawer' : '+ Ingest Tenant Playbook'}
        </button>
      </div>

      {isIngestOpen ? (
        <form
          onSubmit={handleIngestSubmit}
          className="diq-card diq-form-max"
          style={{ display: 'grid', gap: '0.65rem' }}
        >
          <h3 style={{ fontSize: '0.9375rem', fontWeight: 600, margin: 0 }}>
            Ingest Tenant Playbook Rule (PII-Scrubbed &amp; Embedded)
          </h3>
          <div className="diq-grid-2">
            <div>
              <label htmlFor="new-rule-code" className="diq-field-label">
                Rule Code
              </label>
              <input
                id="new-rule-code"
                type="text"
                className="diq-input diq-mono"
                value={newRuleCode}
                onChange={(e) => {
                  setNewRuleCode(e.target.value);
                }}
              />
            </div>
            <div>
              <label htmlFor="new-rule-reason" className="diq-field-label">
                Reason Code
              </label>
              <input
                id="new-rule-reason"
                type="text"
                className="diq-input diq-mono"
                value={newReasonCode}
                onChange={(e) => {
                  setNewReasonCode(e.target.value);
                }}
              />
            </div>
          </div>
          <div>
            <label htmlFor="new-rule-title" className="diq-field-label">
              Policy Title
            </label>
            <input
              id="new-rule-title"
              type="text"
              className="diq-input"
              value={newTitle}
              onChange={(e) => {
                setNewTitle(e.target.value);
              }}
            />
          </div>
          <div>
            <label htmlFor="new-rule-content" className="diq-field-label">
              Policy Content
            </label>
            <textarea
              id="new-rule-content"
              rows={3}
              className="diq-input"
              value={newContent}
              onChange={(e) => {
                setNewContent(e.target.value);
              }}
            />
          </div>
          <div>
            <button type="submit" className="diq-btn-primary">
              Ingest Tenant Policy Chunk
            </button>
          </div>
        </form>
      ) : null}

      <div className="diq-card diq-form-max" style={{ display: 'grid', gap: '0.7rem' }}>
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            gap: '0.4rem',
          }}
        >
          <span style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--diq-muted)' }}>
            Quick Queries:
          </span>
          {SAMPLE_QUERIES.map((sq) => (
            <button
              key={sq.label}
              type="button"
              className="diq-btn diq-btn-sm"
              style={{ fontWeight: 500 }}
              onClick={() => {
                setSearchQuery(sq.query);
                setReasonFilter(sq.reasonCode);
                onSearchKnowledge(sq.query, sq.reasonCode);
              }}
            >
              {sq.label}
            </button>
          ))}
        </div>

        <form
          onSubmit={handleSearchSubmit}
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: '0.625rem',
            alignItems: 'end',
          }}
        >
          <div style={{ flex: '2 1 260px', minWidth: 0 }}>
            <label htmlFor="rag-search-input" className="diq-field-label">
              Hybrid Retrieval Query
            </label>
            <input
              id="rag-search-input"
              type="text"
              className="diq-input"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
              }}
            />
          </div>

          <div style={{ flex: '1 1 200px', minWidth: 0 }}>
            <label htmlFor="rag-reason-filter" className="diq-field-label">
              Reason Code Filter
            </label>
            <select
              id="rag-reason-filter"
              className="diq-select diq-select-mono"
              value={reasonFilter}
              onChange={(e) => {
                setReasonFilter(e.target.value);
              }}
            >
              <option value="">All Reason Codes</option>
              <option value="10.4-CARD-ABSENT-FRAUD">10.4-CARD-ABSENT-FRAUD</option>
              <option value="13.1-MERCHANDISE-NOT-RECEIVED">13.1-MERCHANDISE-NOT-RECEIVED</option>
              <option value="12.6-DUPLICATE-PROCESSING">12.6-DUPLICATE-PROCESSING</option>
              <option value="13.7-CANCELLED-RECURRING">13.7-CANCELLED-RECURRING</option>
              <option value="13.6-CREDIT-NOT-PROCESSED">13.6-CREDIT-NOT-PROCESSED</option>
            </select>
          </div>

          <button type="submit" className="diq-btn-primary">
            Search Rulebook
          </button>
        </form>
      </div>

      {knowledgeChunks.length === 0 ? (
        <div className="diq-empty-state">
          <strong style={{ color: 'var(--diq-text)', fontSize: '0.9375rem' }}>
            No policy rules matched your query
          </strong>
          <p className="diq-prose" style={{ margin: 0 }}>
            Try broadening your retrieval terms, clearing the reason code filter, or ingesting a
            tenant-specific playbook rule.
          </p>
          <button
            type="button"
            className="diq-btn diq-btn-sm"
            onClick={() => {
              setReasonFilter('');
              onSearchKnowledge('', '');
            }}
          >
            Reset Rulebook Filter
          </button>
        </div>
      ) : (
        <div className="diq-rulebook-grid">
          {knowledgeChunks.map((chunk) => (
            <article key={chunk.id} className="diq-card" style={{ padding: '0.8rem 0.95rem' }}>
              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: '0.5rem',
                }}
              >
                <strong style={{ fontSize: '0.875rem' }}>
                  [{chunk.ruleCode}] {chunk.title}
                </strong>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem' }}>
                  <span className="diq-pill diq-mono">{chunk.reasonCode}</span>
                  {typeof chunk.rrfScore === 'number' ? (
                    <span className="diq-pill diq-pill-accent">
                      RRF: {chunk.rrfScore.toFixed(4)}
                    </span>
                  ) : null}
                </div>
              </div>
              <div style={{ fontSize: '0.75rem', color: 'var(--diq-muted)', marginTop: 4 }}>
                {chunk.headingPath} · {chunk.sourceType}
              </div>
              <details className="diq-disclosure" style={{ marginTop: '0.5rem' }}>
                <summary>View Rule Text</summary>
                <p
                  className="diq-prose"
                  style={{ margin: '0.45rem 0 0', fontSize: '0.8125rem', lineHeight: 1.5 }}
                >
                  {chunk.content}
                </p>
              </details>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
