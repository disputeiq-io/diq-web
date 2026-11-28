import { type SyntheticEvent, useEffect, useState } from 'react';

import type {
  AgentTriageResult,
  AnalystFeedbackRecord,
  CopilotMessage,
  DisputeCase,
  KnowledgeChunkItem,
} from '../types/dispute';
import { isPostReviewState, isPreReviewState } from '../utils/disputeStateMachine';
import { CaseCopilotPanel } from './CaseCopilotPanel';

export interface PolicyIngestInput {
  readonly ruleCode: string;
  readonly title: string;
  readonly reasonCode: string;
  readonly content: string;
}

export interface PolicyRagAndAiViewProps {
  readonly selectedDispute: DisputeCase | undefined;
  readonly knowledgeChunks: readonly KnowledgeChunkItem[];
  readonly activeRecommendation: AgentTriageResult | undefined;
  readonly isAdvancingCase: boolean;
  readonly analystFeedback: AnalystFeedbackRecord | undefined;
  readonly copilotMessages: readonly CopilotMessage[];
  readonly isCopilotStreaming: boolean;
  readonly onSearchKnowledge: (query: string, reasonCode: string) => void;
  readonly onIngestKnowledge: (input: PolicyIngestInput) => void;
  readonly onRunAgentTriage: (dispute: DisputeCase) => void;
  readonly onAdvanceToAwaitingReview: (caseId: string) => void;
  readonly onSubmitHumanDecision: (
    caseId: string,
    recommendationId: string,
    targetState: 'RESPONDED' | 'ACCEPTED_LIABILITY',
    originalDraft: string,
    finalDraft: string,
  ) => void;
  readonly onSendCopilotQuestion: (dispute: DisputeCase, question: string) => void;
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

export function PolicyRagAndAiView({
  selectedDispute,
  knowledgeChunks,
  activeRecommendation,
  isAdvancingCase,
  analystFeedback,
  copilotMessages,
  isCopilotStreaming,
  onSearchKnowledge,
  onIngestKnowledge,
  onRunAgentTriage,
  onAdvanceToAwaitingReview,
  onSubmitHumanDecision,
  onSendCopilotQuestion,
}: PolicyRagAndAiViewProps) {
  const [searchQuery, setSearchQuery] = useState(
    'Compelling Evidence 3.0 prior undisputed device fingerprint IP match',
  );
  const [reasonFilter, setReasonFilter] = useState('');
  const [newRuleCode, setNewRuleCode] = useState('PLAYBOOK-TENANT-104');
  const [newTitle, setNewTitle] = useState('Tenant Enterprise SaaS Telemetry Playbook');
  const [newReasonCode, setNewReasonCode] = useState('10.4-CARD-ABSENT-FRAUD');
  const [newContent, setNewContent] = useState(
    'For enterprise cloud renewals over $250, always attach OAuth2 audit logs, SSO SAML assertion timestamps, and 90-day API key invocation history alongside CE 3.0 device fingerprints.',
  );
  const [editedDraft, setEditedDraft] = useState(activeRecommendation?.representmentDraft ?? '');

  useEffect(() => {
    setEditedDraft(activeRecommendation?.representmentDraft ?? '');
  }, [activeRecommendation?.recommendationId, activeRecommendation?.representmentDraft]);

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
  }

  const originalDraft = activeRecommendation?.representmentDraft ?? '';
  const isDraftEdited =
    activeRecommendation !== undefined && editedDraft.trim() !== originalDraft.trim();
  const isPreReview = selectedDispute !== undefined && isPreReviewState(selectedDispute.state);
  const isPostReview = selectedDispute !== undefined && isPostReviewState(selectedDispute.state);
  const canSubmitReview = selectedDispute?.state === 'AWAITING_REVIEW';
  const charDelta = editedDraft.trim().length - originalDraft.trim().length;

  return (
    <section aria-labelledby="rag-ai-heading" style={{ display: 'grid', gap: '1.25rem' }}>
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
          <h2 id="rag-ai-heading" style={{ fontSize: '1.125rem', fontWeight: 600, margin: 0 }}>
            Policy RAG &amp; LangGraph4j AI Triage Copilot
          </h2>
          <p style={{ margin: '0.25rem 0 0', fontSize: '0.8125rem', color: 'var(--diq-muted)' }}>
            Parallel virtual-thread Dense (pgvector cosine) + Sparse (BM25/FTS) retrieval fused via
            Reciprocal Rank Fusion (RRF), feeding the 6-node stateful triage graph.
          </p>
        </div>

        {selectedDispute ? (
          <button
            type="button"
            onClick={() => {
              onRunAgentTriage(selectedDispute);
            }}
            style={{
              padding: '0.5rem 0.9rem',
              borderRadius: 6,
              border: 'none',
              backgroundColor: 'var(--diq-accent)',
              color: '#ffffff',
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            Run LangGraph4j Triage on {selectedDispute.externalReference}
          </button>
        ) : null}
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))',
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
            display: 'grid',
            gap: '0.875rem',
          }}
        >
          <h3 style={{ fontSize: '0.9375rem', fontWeight: 600, margin: 0 }}>
            Hybrid Policy &amp; Rulebook Search (Dense + BM25 RRF)
          </h3>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.375rem' }}>
            {SAMPLE_QUERIES.map((sq) => (
              <button
                key={sq.label}
                type="button"
                onClick={() => {
                  setSearchQuery(sq.query);
                  setReasonFilter(sq.reasonCode);
                  onSearchKnowledge(sq.query, sq.reasonCode);
                }}
                style={{
                  padding: '0.25rem 0.5rem',
                  fontSize: '0.75rem',
                  borderRadius: 6,
                  border: '1px solid var(--diq-border)',
                  backgroundColor: 'var(--diq-bg)',
                  color: 'var(--diq-text)',
                  cursor: 'pointer',
                }}
              >
                {sq.label}
              </button>
            ))}
          </div>

          <form onSubmit={handleSearchSubmit} style={{ display: 'grid', gap: '0.5rem' }}>
            <div>
              <label
                htmlFor="rag-search-input"
                style={{ display: 'block', fontSize: '0.75rem', marginBottom: 4 }}
              >
                Hybrid Retrieval Query
              </label>
              <input
                id="rag-search-input"
                type="text"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                }}
                style={{ width: '100%', padding: '0.375rem 0.5rem', boxSizing: 'border-box' }}
              />
            </div>
            <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'end' }}>
              <div style={{ flex: 1 }}>
                <label
                  htmlFor="rag-reason-filter"
                  style={{ display: 'block', fontSize: '0.75rem', marginBottom: 4 }}
                >
                  Reason Code Filter
                </label>
                <select
                  id="rag-reason-filter"
                  value={reasonFilter}
                  onChange={(e) => {
                    setReasonFilter(e.target.value);
                  }}
                  style={{ width: '100%', padding: '0.375rem 0.5rem', boxSizing: 'border-box' }}
                >
                  <option value="">All Reason Codes</option>
                  <option value="10.4-CARD-ABSENT-FRAUD">10.4-CARD-ABSENT-FRAUD</option>
                  <option value="13.1-MERCHANDISE-NOT-RECEIVED">
                    13.1-MERCHANDISE-NOT-RECEIVED
                  </option>
                  <option value="12.6-DUPLICATE-PROCESSING">12.6-DUPLICATE-PROCESSING</option>
                  <option value="13.7-CANCELLED-RECURRING">13.7-CANCELLED-RECURRING</option>
                  <option value="13.6-CREDIT-NOT-PROCESSED">13.6-CREDIT-NOT-PROCESSED</option>
                </select>
              </div>
              <button
                type="submit"
                style={{
                  padding: '0.42rem 0.75rem',
                  borderRadius: 6,
                  border: 'none',
                  backgroundColor: 'var(--diq-accent)',
                  color: '#ffffff',
                  cursor: 'pointer',
                }}
              >
                Search Rulebook
              </button>
            </div>
          </form>

          <div style={{ display: 'grid', gap: '0.625rem' }}>
            {knowledgeChunks.map((chunk) => (
              <article
                key={chunk.id}
                style={{
                  border: '1px solid var(--diq-border)',
                  borderRadius: 6,
                  padding: '0.65rem',
                  backgroundColor: 'var(--diq-bg)',
                  fontSize: '0.8125rem',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.5rem' }}>
                  <strong>
                    [{chunk.ruleCode}] {chunk.title}
                  </strong>
                  {typeof chunk.rrfScore === 'number' ? (
                    <span style={{ fontSize: '0.75rem', color: 'var(--diq-muted)' }}>
                      RRF: {chunk.rrfScore.toFixed(4)}
                    </span>
                  ) : null}
                </div>
                <div style={{ fontSize: '0.71875rem', color: 'var(--diq-muted)', marginTop: 2 }}>
                  {chunk.headingPath} · {chunk.reasonCode}
                </div>
                <p style={{ margin: '0.375rem 0 0', lineHeight: 1.45 }}>{chunk.content}</p>
              </article>
            ))}
          </div>

          <form
            onSubmit={handleIngestSubmit}
            style={{
              borderTop: '1px solid var(--diq-border)',
              paddingTop: '0.75rem',
              display: 'grid',
              gap: '0.5rem',
            }}
          >
            <h4 style={{ fontSize: '0.84375rem', fontWeight: 600, margin: 0 }}>
              Ingest Tenant Playbook Rule (PII-Scrubbed &amp; Embedded)
            </h4>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem' }}>
              <div>
                <label
                  htmlFor="new-rule-code"
                  style={{ display: 'block', fontSize: '0.75rem', marginBottom: 2 }}
                >
                  Rule Code
                </label>
                <input
                  id="new-rule-code"
                  type="text"
                  value={newRuleCode}
                  onChange={(e) => {
                    setNewRuleCode(e.target.value);
                  }}
                  style={{ width: '100%', padding: '0.3rem 0.45rem', boxSizing: 'border-box' }}
                />
              </div>
              <div>
                <label
                  htmlFor="new-rule-reason"
                  style={{ display: 'block', fontSize: '0.75rem', marginBottom: 2 }}
                >
                  Reason Code
                </label>
                <input
                  id="new-rule-reason"
                  type="text"
                  value={newReasonCode}
                  onChange={(e) => {
                    setNewReasonCode(e.target.value);
                  }}
                  style={{ width: '100%', padding: '0.3rem 0.45rem', boxSizing: 'border-box' }}
                />
              </div>
            </div>
            <div>
              <label
                htmlFor="new-rule-title"
                style={{ display: 'block', fontSize: '0.75rem', marginBottom: 2 }}
              >
                Policy Title
              </label>
              <input
                id="new-rule-title"
                type="text"
                value={newTitle}
                onChange={(e) => {
                  setNewTitle(e.target.value);
                }}
                style={{ width: '100%', padding: '0.3rem 0.45rem', boxSizing: 'border-box' }}
              />
            </div>
            <div>
              <label
                htmlFor="new-rule-content"
                style={{ display: 'block', fontSize: '0.75rem', marginBottom: 2 }}
              >
                Policy Content
              </label>
              <textarea
                id="new-rule-content"
                rows={2}
                value={newContent}
                onChange={(e) => {
                  setNewContent(e.target.value);
                }}
                style={{ width: '100%', padding: '0.3rem 0.45rem', boxSizing: 'border-box' }}
              />
            </div>
            <button
              type="submit"
              style={{
                padding: '0.4rem 0.65rem',
                borderRadius: 6,
                border: '1px solid var(--diq-border)',
                backgroundColor: 'var(--diq-bg)',
                color: 'var(--diq-text)',
                fontSize: '0.75rem',
                cursor: 'pointer',
              }}
            >
              Ingest Tenant Policy Chunk
            </button>
          </form>
        </div>

        <div
          style={{
            border: '1px solid var(--diq-border)',
            borderRadius: 8,
            backgroundColor: 'var(--diq-surface)',
            padding: '1rem',
            display: 'grid',
            gap: '0.875rem',
          }}
        >
          <h3 style={{ fontSize: '0.9375rem', fontWeight: 600, margin: 0 }}>
            LangGraph4j Execution Trace &amp; Cited Representment Draft
          </h3>

          {activeRecommendation === undefined ? (
            <p style={{ margin: 0, fontSize: '0.8125rem', color: 'var(--diq-muted)' }}>
              Click &ldquo;Run LangGraph4j Triage&rdquo; above to execute the 6-node stateful
              dispute evaluation graph and generate a grounded representment response.
            </p>
          ) : (
            <>
              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  gap: '0.5rem',
                  fontSize: '0.75rem',
                }}
              >
                <span
                  style={{
                    border: '1px solid var(--diq-border)',
                    borderRadius: 6,
                    padding: '0.2rem 0.5rem',
                    fontWeight: 600,
                  }}
                >
                  Decision: {activeRecommendation.decision}
                </span>
                <span
                  style={{
                    border: '1px solid var(--diq-border)',
                    borderRadius: 6,
                    padding: '0.2rem 0.5rem',
                  }}
                >
                  Confidence: {(activeRecommendation.confidenceScore * 100).toFixed(0)}%
                </span>
                <span
                  style={{
                    border: '1px solid var(--diq-border)',
                    borderRadius: 6,
                    padding: '0.2rem 0.5rem',
                  }}
                >
                  Groundedness: {(activeRecommendation.groundednessScore * 100).toFixed(0)}%
                </span>
                <span
                  style={{
                    border: '1px solid var(--diq-border)',
                    borderRadius: 6,
                    padding: '0.2rem 0.5rem',
                  }}
                >
                  Prompt: {activeRecommendation.promptVersion}
                </span>
              </div>

              <div
                style={{
                  border: '1px solid var(--diq-border)',
                  borderRadius: 6,
                  backgroundColor: 'var(--diq-bg)',
                  padding: '0.75rem',
                  display: 'grid',
                  gap: '0.5rem',
                  fontSize: '0.8125rem',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: '0.5rem',
                  }}
                >
                  <label htmlFor="representment-draft-editor" style={{ fontWeight: 600 }}>
                    Grounded Representment Package (Editable Before Approval)
                  </label>
                  <span
                    style={{
                      fontSize: '0.75rem',
                      padding: '0.15rem 0.45rem',
                      borderRadius: 999,
                      border: isDraftEdited ? '1px solid #d97706' : '1px solid var(--diq-border)',
                      color: isDraftEdited ? '#b45309' : 'var(--diq-muted)',
                      fontWeight: 600,
                    }}
                  >
                    {isDraftEdited ? 'Edited by Analyst (Diff Captured)' : 'Unmodified AI Draft'}
                  </span>
                </div>

                <textarea
                  id="representment-draft-editor"
                  rows={5}
                  value={editedDraft}
                  readOnly={isPostReview}
                  onChange={(e) => {
                    setEditedDraft(e.target.value);
                  }}
                  style={{
                    width: '100%',
                    padding: '0.5rem',
                    boxSizing: 'border-box',
                    fontFamily: 'inherit',
                    fontSize: '0.8125rem',
                    lineHeight: 1.5,
                  }}
                />

                <div
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: '0.5rem',
                    fontSize: '0.75rem',
                    color: 'var(--diq-muted)',
                  }}
                >
                  <span>
                    AI Draft: {originalDraft.trim().length} chars · Final:{' '}
                    {editedDraft.trim().length} chars (
                    {charDelta >= 0 ? `+${String(charDelta)}` : String(charDelta)} delta)
                  </span>
                  {isDraftEdited && !isPostReview ? (
                    <button
                      type="button"
                      onClick={() => {
                        setEditedDraft(originalDraft);
                      }}
                      style={{
                        padding: '0.2rem 0.5rem',
                        fontSize: '0.75rem',
                        borderRadius: 4,
                        border: '1px solid var(--diq-border)',
                        backgroundColor: 'var(--diq-surface)',
                        color: 'var(--diq-text)',
                        cursor: 'pointer',
                      }}
                    >
                      Reset to AI Draft
                    </button>
                  ) : null}
                </div>
              </div>

              <div>
                <h4 style={{ fontSize: '0.8125rem', fontWeight: 600, margin: '0 0 0.4rem' }}>
                  Verified Rulebook Citations ({activeRecommendation.citations.length})
                </h4>
                <ul style={{ margin: 0, paddingLeft: '1.125rem', fontSize: '0.78125rem' }}>
                  {activeRecommendation.citations.map((cit) => (
                    <li key={cit.ruleCode} style={{ marginBottom: 4 }}>
                      <strong>[{cit.ruleCode}]</strong> {cit.title} — {cit.snippet}
                    </li>
                  ))}
                </ul>
              </div>

              <div>
                <h4 style={{ fontSize: '0.8125rem', fontWeight: 600, margin: '0 0 0.4rem' }}>
                  Checkpointed Graph Nodes ({activeRecommendation.stepTraces.length})
                </h4>
                <ol style={{ margin: 0, paddingLeft: '1.25rem', fontSize: '0.78125rem' }}>
                  {activeRecommendation.stepTraces.map((step) => (
                    <li key={step.node} style={{ marginBottom: 4 }}>
                      <code>{step.node}</code> ({step.status}, {step.durationMs}ms) — {step.summary}
                    </li>
                  ))}
                </ol>
              </div>

              {selectedDispute ? (
                <div style={{ display: 'grid', gap: '0.625rem' }}>
                  {isPreReview ? (
                    <div
                      style={{
                        border: '1px solid #d97706',
                        borderRadius: 6,
                        backgroundColor: 'rgba(217, 119, 6, 0.08)',
                        padding: '0.625rem 0.75rem',
                        display: 'flex',
                        flexWrap: 'wrap',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: '0.5rem',
                        fontSize: '0.78125rem',
                      }}
                    >
                      <span>
                        Case is currently in <strong>{selectedDispute.state}</strong>. It must reach{' '}
                        <code>AWAITING_REVIEW</code> before human approval or liability acceptance.
                      </span>
                      <button
                        type="button"
                        disabled={isAdvancingCase}
                        onClick={() => {
                          onAdvanceToAwaitingReview(selectedDispute.id);
                        }}
                        style={{
                          padding: '0.35rem 0.65rem',
                          borderRadius: 6,
                          border: 'none',
                          backgroundColor: '#b45309',
                          color: '#ffffff',
                          fontSize: '0.75rem',
                          fontWeight: 600,
                          cursor: isAdvancingCase ? 'wait' : 'pointer',
                        }}
                      >
                        {isAdvancingCase ? 'Advancing...' : 'Advance Case to Awaiting Review'}
                      </button>
                    </div>
                  ) : null}

                  {isPostReview ? (
                    <div
                      style={{
                        border: '1px solid #15803d',
                        borderRadius: 6,
                        backgroundColor: 'rgba(21, 128, 61, 0.08)',
                        padding: '0.55rem 0.75rem',
                        fontSize: '0.8125rem',
                        fontWeight: 600,
                      }}
                    >
                      Human Review Complete — Case State: {selectedDispute.state}
                    </div>
                  ) : (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
                      <button
                        type="button"
                        disabled={!canSubmitReview || editedDraft.trim().length === 0}
                        onClick={() => {
                          onSubmitHumanDecision(
                            selectedDispute.id,
                            activeRecommendation.recommendationId,
                            'RESPONDED',
                            activeRecommendation.representmentDraft,
                            editedDraft,
                          );
                        }}
                        style={{
                          padding: '0.45rem 0.75rem',
                          borderRadius: 6,
                          border: 'none',
                          backgroundColor: canSubmitReview ? 'var(--diq-accent)' : '#94a3b8',
                          color: '#ffffff',
                          fontSize: '0.8125rem',
                          fontWeight: 500,
                          cursor:
                            canSubmitReview && editedDraft.trim().length > 0
                              ? 'pointer'
                              : 'not-allowed',
                          opacity: canSubmitReview && editedDraft.trim().length > 0 ? 1 : 0.7,
                        }}
                      >
                        Approve &amp; Submit Representment
                      </button>
                      <button
                        type="button"
                        disabled={!canSubmitReview}
                        onClick={() => {
                          onSubmitHumanDecision(
                            selectedDispute.id,
                            activeRecommendation.recommendationId,
                            'ACCEPTED_LIABILITY',
                            activeRecommendation.representmentDraft,
                            editedDraft,
                          );
                        }}
                        style={{
                          padding: '0.45rem 0.75rem',
                          borderRadius: 6,
                          border: '1px solid var(--diq-border)',
                          backgroundColor: 'var(--diq-bg)',
                          color: 'var(--diq-text)',
                          fontSize: '0.8125rem',
                          cursor: canSubmitReview ? 'pointer' : 'not-allowed',
                          opacity: canSubmitReview ? 1 : 0.6,
                        }}
                      >
                        Accept Liability
                      </button>
                    </div>
                  )}

                  {analystFeedback ? (
                    <div
                      style={{
                        border: '1px solid var(--diq-border)',
                        borderRadius: 6,
                        padding: '0.625rem 0.75rem',
                        backgroundColor: 'var(--diq-bg)',
                        fontSize: '0.78125rem',
                      }}
                    >
                      <strong>Analyst Decision &amp; Feedback Audit:</strong>{' '}
                      <code>{analystFeedback.action}</code> →{' '}
                      <code>{analystFeedback.targetState}</code> · Draft Edited:{' '}
                      {analystFeedback.wasEdited ? 'Yes' : 'No'} (
                      {analystFeedback.charDelta >= 0
                        ? `+${String(analystFeedback.charDelta)}`
                        : String(analystFeedback.charDelta)}{' '}
                      chars)
                    </div>
                  ) : null}
                </div>
              ) : null}
            </>
          )}
        </div>
      </div>

      <CaseCopilotPanel
        selectedDispute={selectedDispute}
        messages={copilotMessages}
        isStreaming={isCopilotStreaming}
        onSendQuestion={onSendCopilotQuestion}
      />
    </section>
  );
}
