import { type KeyboardEvent, useEffect, useState } from 'react';

import type {
  AgentTriageResult,
  AnalystFeedbackRecord,
  CopilotMessage,
  DisputeCase,
  EvidenceDocument,
} from '../types/dispute';
import { triggerBrowserDownload } from '../utils/auditExport';
import { isPostReviewState, isPreReviewState } from '../utils/disputeStateMachine';
import {
  buildNetworkRepresentmentJson,
  buildRepresentmentPdfBytes,
} from '../utils/representmentPacket';
import { CaseCopilotPanel } from './CaseCopilotPanel';
import { EvidenceChecklistCard } from './EvidenceChecklistCard';

export interface PolicyRagAndAiViewProps {
  readonly selectedDispute: DisputeCase | undefined;
  readonly activeRecommendation: AgentTriageResult | undefined;
  readonly isAdvancingCase: boolean;
  readonly analystFeedback: AnalystFeedbackRecord | undefined;
  readonly copilotMessages: readonly CopilotMessage[];
  readonly isCopilotStreaming: boolean;
  readonly evidenceDocs?: readonly EvidenceDocument[];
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
  readonly onPromoteReviewToRulebook?: (
    dispute: DisputeCase,
    recommendation: AgentTriageResult,
    reviewParagraph: string,
  ) => void;
}

type AiTriageTab = 'triage' | 'copilot';

export function PolicyRagAndAiView({
  selectedDispute,
  activeRecommendation,
  isAdvancingCase,
  analystFeedback,
  copilotMessages,
  isCopilotStreaming,
  evidenceDocs = [],
  onRunAgentTriage,
  onAdvanceToAwaitingReview,
  onSubmitHumanDecision,
  onSendCopilotQuestion,
  onPromoteReviewToRulebook,
}: PolicyRagAndAiViewProps) {
  const [activeTab, setActiveTab] = useState<AiTriageTab>('triage');
  const [promotedRecommendationIds, setPromotedRecommendationIds] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  const recId = activeRecommendation?.recommendationId;
  const recDraft = activeRecommendation?.representmentDraft;
  const feedbackRecId = analystFeedback?.recommendationId;
  const feedbackFinalDraft = analystFeedback?.finalDraft;

  const syncedDraft =
    recId !== undefined && feedbackRecId === recId && feedbackFinalDraft !== undefined
      ? feedbackFinalDraft
      : (recDraft ?? '');

  const [editedDraft, setEditedDraft] = useState(syncedDraft);

  useEffect(() => {
    setEditedDraft(syncedDraft);
  }, [syncedDraft]);

  const originalDraft = activeRecommendation?.representmentDraft ?? '';
  const isDraftEdited =
    activeRecommendation !== undefined && editedDraft.trim() !== originalDraft.trim();
  const isPreReview = selectedDispute !== undefined && isPreReviewState(selectedDispute.state);
  const isPostReview = selectedDispute !== undefined && isPostReviewState(selectedDispute.state);
  const canSubmitReview = selectedDispute?.state === 'AWAITING_REVIEW';
  const charDelta = editedDraft.trim().length - originalDraft.trim().length;

  function handleDraftKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (
      (event.ctrlKey || event.metaKey) &&
      event.key === 'Enter' &&
      selectedDispute !== undefined &&
      activeRecommendation !== undefined &&
      canSubmitReview &&
      !isPostReview &&
      editedDraft.trim().length > 0
    ) {
      event.preventDefault();
      onSubmitHumanDecision(
        selectedDispute.id,
        activeRecommendation.recommendationId,
        'RESPONDED',
        activeRecommendation.representmentDraft,
        editedDraft,
      );
    }
  }

  function handleDownloadNetworkJson() {
    if (selectedDispute === undefined || activeRecommendation === undefined) {
      return;
    }
    const packet = buildNetworkRepresentmentJson({
      dispute: selectedDispute,
      recommendation: activeRecommendation,
      draftText: editedDraft,
      evidenceDocs,
      analystFeedback,
    });
    triggerBrowserDownload(
      `${selectedDispute.externalReference}-network-packet.json`,
      JSON.stringify(packet, null, 2),
      'application/json;charset=utf-8',
    );
  }

  function handleDownloadPdfPacket() {
    if (selectedDispute === undefined || activeRecommendation === undefined) {
      return;
    }
    const pdfBytes = buildRepresentmentPdfBytes({
      dispute: selectedDispute,
      recommendation: activeRecommendation,
      draftText: editedDraft,
      evidenceDocs,
      analystFeedback,
    });
    triggerBrowserDownload(
      `${selectedDispute.externalReference}-representment-packet.pdf`,
      pdfBytes,
      'application/pdf',
    );
  }

  return (
    <section aria-labelledby="ai-triage-heading" style={{ display: 'grid', gap: '0.875rem' }}>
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
          <h2 id="ai-triage-heading" style={{ fontSize: '1.125rem', fontWeight: 600, margin: 0 }}>
            AI Triage &amp; Copilot
            {selectedDispute ? ` — ${selectedDispute.externalReference}` : ''}
          </h2>
          <p style={{ margin: '0.2rem 0 0', fontSize: '0.8125rem', color: 'var(--diq-muted)' }}>
            Execute LangGraph4j triage, edit the cited representment draft, or ask Case Copilot.
          </p>
        </div>

        {selectedDispute ? (
          <button
            type="button"
            className="diq-btn-primary"
            onClick={() => {
              onRunAgentTriage(selectedDispute);
            }}
          >
            Run LangGraph4j Triage on {selectedDispute.externalReference}
          </button>
        ) : null}
      </div>

      <div role="tablist" aria-label="AI Workspace Views" className="diq-tabs">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'triage'}
          className="diq-tab"
          onClick={() => {
            setActiveTab('triage');
          }}
        >
          Triage &amp; Draft Review
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'copilot'}
          className="diq-tab"
          onClick={() => {
            setActiveTab('copilot');
          }}
        >
          Case Copilot ({copilotMessages.length})
        </button>
      </div>

      {activeTab === 'triage' ? (
        <div className="diq-card" style={{ display: 'grid', gap: '0.875rem' }}>
          {selectedDispute !== undefined ? (
            <EvidenceChecklistCard
              reasonCode={selectedDispute.reasonCode}
              evidenceDocs={evidenceDocs}
            />
          ) : null}
          {activeRecommendation === undefined ? (
            <p style={{ margin: 0, fontSize: '0.84375rem', color: 'var(--diq-muted)' }}>
              Click <strong>Run LangGraph4j Triage</strong> above to execute the 6-node stateful
              dispute evaluation graph and generate a grounded representment response.
            </p>
          ) : (
            <>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem' }}>
                <span className="diq-pill" style={{ fontWeight: 600 }}>
                  Decision: {activeRecommendation.decision}
                </span>
                <span className="diq-pill">
                  Confidence: {(activeRecommendation.confidenceScore * 100).toFixed(0)}%
                </span>
                <span className="diq-pill">
                  Groundedness: {(activeRecommendation.groundednessScore * 100).toFixed(0)}%
                </span>
                <span className="diq-pill">Prompt: {activeRecommendation.promptVersion}</span>
              </div>

              <div className="diq-triage-layout">
                <div style={{ display: 'grid', gap: '0.875rem', minWidth: 0 }}>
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
                        className="diq-pill"
                        style={{
                          borderColor: isDraftEdited ? '#d97706' : 'var(--diq-border)',
                          color: isDraftEdited ? '#b45309' : 'var(--diq-muted)',
                          fontWeight: 600,
                        }}
                      >
                        {isDraftEdited
                          ? 'Edited by Analyst (Diff Captured)'
                          : 'Unmodified AI Draft'}
                      </span>
                    </div>

                    <textarea
                      id="representment-draft-editor"
                      rows={7}
                      className="diq-input"
                      value={editedDraft}
                      readOnly={isPostReview}
                      onKeyDown={handleDraftKeyDown}
                      onChange={(e) => {
                        setEditedDraft(e.target.value);
                      }}
                      style={{ lineHeight: 1.5, minHeight: 'clamp(140px, 22vh, 320px)' }}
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
                        {!isPostReview ? (
                          <>
                            {' '}
                            · Tip: <kbd>Ctrl+Enter</kbd> / <kbd>Cmd+Enter</kbd> to approve
                          </>
                        ) : null}
                      </span>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem' }}>
                        {isDraftEdited && !isPostReview ? (
                          <button
                            type="button"
                            className="diq-btn"
                            style={{ padding: '0.2rem 0.5rem', fontSize: '0.75rem' }}
                            onClick={() => {
                              setEditedDraft(originalDraft);
                            }}
                          >
                            Reset to AI Draft
                          </button>
                        ) : null}
                        {selectedDispute !== undefined ? (
                          <>
                            <button
                              type="button"
                              className="diq-btn"
                              style={{ padding: '0.2rem 0.55rem', fontSize: '0.75rem' }}
                              onClick={handleDownloadNetworkJson}
                            >
                              Download Network JSON
                            </button>
                            <button
                              type="button"
                              className="diq-btn"
                              style={{ padding: '0.2rem 0.55rem', fontSize: '0.75rem' }}
                              onClick={handleDownloadPdfPacket}
                            >
                              Download PDF Packet
                            </button>
                          </>
                        ) : null}
                      </div>
                    </div>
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
                            Case is currently in <strong>{selectedDispute.state}</strong>. It must
                            reach <code>AWAITING_REVIEW</code> before human approval or liability
                            acceptance.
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
                            border: '1px solid var(--diq-success)',
                            borderRadius: 6,
                            backgroundColor: 'rgba(21, 128, 61, 0.08)',
                            padding: '0.55rem 0.75rem',
                            fontSize: '0.8125rem',
                            fontWeight: 600,
                            display: 'flex',
                            flexWrap: 'wrap',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            gap: '0.5rem',
                          }}
                        >
                          <span>Human Review Complete — Case State: {selectedDispute.state}</span>
                          {analystFeedback?.recommendationId !==
                            activeRecommendation.recommendationId &&
                          onPromoteReviewToRulebook !== undefined &&
                          editedDraft.trim().length > 0 ? (
                            <button
                              type="button"
                              className="diq-btn"
                              style={{ padding: '0.25rem 0.6rem', fontSize: '0.75rem' }}
                              disabled={promotedRecommendationIds.has(
                                activeRecommendation.recommendationId,
                              )}
                              onClick={() => {
                                onPromoteReviewToRulebook(
                                  selectedDispute,
                                  activeRecommendation,
                                  editedDraft,
                                );
                                setPromotedRecommendationIds((prev) => {
                                  const next = new Set(prev);
                                  next.add(activeRecommendation.recommendationId);
                                  return next;
                                });
                              }}
                            >
                              {promotedRecommendationIds.has(activeRecommendation.recommendationId)
                                ? 'Promoted to Rulebook'
                                : 'Promote Review to Rulebook'}
                            </button>
                          ) : null}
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
                            className="diq-btn"
                            style={{
                              cursor: canSubmitReview ? 'pointer' : 'not-allowed',
                              opacity: canSubmitReview ? 1 : 0.6,
                            }}
                          >
                            Accept Liability
                          </button>
                        </div>
                      )}

                      {analystFeedback?.recommendationId ===
                      activeRecommendation.recommendationId ? (
                        <div
                          style={{
                            border: '1px solid var(--diq-border)',
                            borderRadius: 6,
                            padding: '0.55rem 0.75rem',
                            backgroundColor: 'var(--diq-bg)',
                            fontSize: '0.78125rem',
                            display: 'flex',
                            flexWrap: 'wrap',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            gap: '0.5rem',
                          }}
                        >
                          <div>
                            <strong>Analyst Decision &amp; Feedback Audit:</strong>{' '}
                            <code>{analystFeedback.action}</code> →{' '}
                            <code>{analystFeedback.targetState}</code> · Draft Edited:{' '}
                            {analystFeedback.wasEdited ? 'Yes' : 'No'} (
                            {analystFeedback.charDelta >= 0
                              ? `+${String(analystFeedback.charDelta)}`
                              : String(analystFeedback.charDelta)}{' '}
                            chars)
                            {analystFeedback.reviewerId
                              ? ` · Reviewer: ${analystFeedback.reviewerId}`
                              : null}
                          </div>
                          {onPromoteReviewToRulebook !== undefined ? (
                            <button
                              type="button"
                              className="diq-btn"
                              style={{ padding: '0.25rem 0.6rem', fontSize: '0.75rem' }}
                              disabled={promotedRecommendationIds.has(
                                activeRecommendation.recommendationId,
                              )}
                              onClick={() => {
                                onPromoteReviewToRulebook(
                                  selectedDispute,
                                  activeRecommendation,
                                  analystFeedback.finalDraft,
                                );
                                setPromotedRecommendationIds((prev) => {
                                  const next = new Set(prev);
                                  next.add(activeRecommendation.recommendationId);
                                  return next;
                                });
                              }}
                            >
                              {promotedRecommendationIds.has(activeRecommendation.recommendationId)
                                ? 'Promoted to Rulebook'
                                : 'Promote Review to Rulebook'}
                            </button>
                          ) : null}
                        </div>
                      ) : null}
                    </div>
                  ) : null}
                </div>

                <div style={{ display: 'grid', gap: '0.5rem', minWidth: 0 }}>
                  <details className="diq-disclosure">
                    <summary>Policy Citations ({activeRecommendation.citations.length})</summary>
                    <ul
                      style={{
                        margin: '0.5rem 0 0',
                        paddingLeft: '1.125rem',
                        fontSize: '0.78125rem',
                      }}
                    >
                      {activeRecommendation.citations.map((cit) => (
                        <li key={cit.ruleCode} style={{ marginBottom: 4 }}>
                          <strong>[{cit.ruleCode}]</strong> {cit.title} — {cit.snippet}
                        </li>
                      ))}
                    </ul>
                  </details>

                  <details className="diq-disclosure">
                    <summary>
                      LangGraph4j 6-Node Execution Trace ({activeRecommendation.stepTraces.length})
                    </summary>
                    <ol
                      style={{
                        margin: '0.5rem 0 0',
                        paddingLeft: '1.25rem',
                        fontSize: '0.78125rem',
                      }}
                    >
                      {activeRecommendation.stepTraces.map((step) => (
                        <li key={step.node} style={{ marginBottom: 4 }}>
                          <code>{step.node}</code> ({step.status}, {step.durationMs}ms) —{' '}
                          {step.summary}
                        </li>
                      ))}
                    </ol>
                  </details>
                </div>
              </div>
            </>
          )}
        </div>
      ) : (
        <CaseCopilotPanel
          selectedDispute={selectedDispute}
          messages={copilotMessages}
          isStreaming={isCopilotStreaming}
          onSendQuestion={onSendCopilotQuestion}
        />
      )}
    </section>
  );
}
