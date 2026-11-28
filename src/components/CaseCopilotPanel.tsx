import { type SyntheticEvent, useState } from 'react';

import type { CopilotMessage, DisputeCase } from '../types/dispute';

export interface CaseCopilotPanelProps {
  readonly selectedDispute: DisputeCase | undefined;
  readonly messages: readonly CopilotMessage[];
  readonly isStreaming: boolean;
  readonly onSendQuestion: (dispute: DisputeCase, question: string) => void;
}

const QUICK_PROMPTS: readonly { readonly label: string; readonly prompt: string }[] = [
  {
    label: 'Missing Evidence Checklist',
    prompt: 'What evidence is still missing or required for this dispute reason code?',
  },
  {
    label: 'Explain Rule Citations',
    prompt: 'Which network rulebook citations apply and why do they govern this case?',
  },
  {
    label: '3 Representment Bullets',
    prompt: 'Draft 3 concise representment rebuttal bullet points grounded in our rules.',
  },
  {
    label: 'Fight vs Accept Liability',
    prompt: 'Should we submit representment or accept liability based on current evidence?',
  },
];

export function CaseCopilotPanel({
  selectedDispute,
  messages,
  isStreaming,
  onSendQuestion,
}: CaseCopilotPanelProps) {
  const [questionInput, setQuestionInput] = useState('');

  function handleSubmit(event: SyntheticEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = questionInput.trim();
    if (!selectedDispute || !trimmed || isStreaming) {
      return;
    }
    onSendQuestion(selectedDispute, trimmed);
    setQuestionInput('');
  }

  return (
    <section
      aria-labelledby="case-copilot-heading"
      style={{
        border: '1px solid var(--diq-border)',
        borderRadius: 8,
        backgroundColor: 'var(--diq-surface)',
        padding: '1rem',
        display: 'grid',
        gap: '0.875rem',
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
        <div>
          <h3
            id="case-copilot-heading"
            style={{ fontSize: '0.9375rem', fontWeight: 600, margin: 0 }}
          >
            Conversational Case Copilot (SSE Streaming · Hybrid RAG)
          </h3>
          <p style={{ margin: '0.2rem 0 0', fontSize: '0.78125rem', color: 'var(--diq-muted)' }}>
            Ask follow-up questions grounded in redacted case evidence, rulebook citations, and
            egress PII guardrails.
          </p>
        </div>
        {isStreaming ? (
          <span
            aria-live="polite"
            style={{
              fontSize: '0.75rem',
              padding: '0.15rem 0.55rem',
              borderRadius: 999,
              border: '1px solid var(--diq-accent)',
              color: 'var(--diq-accent)',
              fontWeight: 600,
            }}
          >
            Streaming SSE...
          </span>
        ) : null}
      </div>

      {selectedDispute ? (
        <>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.375rem' }}>
            {QUICK_PROMPTS.map((qp) => (
              <button
                key={qp.label}
                type="button"
                disabled={isStreaming}
                onClick={() => {
                  onSendQuestion(selectedDispute, qp.prompt);
                }}
                style={{
                  padding: '0.25rem 0.55rem',
                  fontSize: '0.75rem',
                  borderRadius: 6,
                  border: '1px solid var(--diq-border)',
                  backgroundColor: 'var(--diq-bg)',
                  color: 'var(--diq-text)',
                  cursor: isStreaming ? 'not-allowed' : 'pointer',
                }}
              >
                {qp.label}
              </button>
            ))}
          </div>

          <div
            style={{
              border: '1px solid var(--diq-border)',
              borderRadius: 6,
              backgroundColor: 'var(--diq-bg)',
              padding: '0.75rem',
              maxHeight: 280,
              overflowY: 'auto',
              display: 'grid',
              gap: '0.625rem',
            }}
          >
            {messages.length === 0 ? (
              <p style={{ margin: 0, fontSize: '0.8125rem', color: 'var(--diq-muted)' }}>
                Click a quick prompt above or ask a question about{' '}
                <strong>{selectedDispute.externalReference}</strong> to stream a cited copilot
                response.
              </p>
            ) : (
              messages.map((msg) => (
                <article
                  key={msg.id}
                  style={{
                    border:
                      msg.role === 'copilot'
                        ? '1px solid var(--diq-border)'
                        : '1px solid rgba(37, 99, 235, 0.35)',
                    borderRadius: 6,
                    padding: '0.6rem 0.75rem',
                    backgroundColor:
                      msg.role === 'copilot' ? 'var(--diq-surface)' : 'rgba(37, 99, 235, 0.08)',
                    fontSize: '0.8125rem',
                  }}
                >
                  <div style={{ fontSize: '0.71875rem', fontWeight: 700, marginBottom: 4 }}>
                    {msg.role === 'analyst' ? 'Analyst' : 'DisputeIQ Case Copilot'}
                  </div>
                  <p style={{ margin: 0, lineHeight: 1.5, whiteSpace: 'pre-wrap' }}>
                    {msg.content || (msg.streaming ? '...' : '')}
                  </p>
                  {msg.citations.length > 0 ? (
                    <div
                      style={{
                        display: 'flex',
                        flexWrap: 'wrap',
                        gap: '0.35rem',
                        marginTop: '0.45rem',
                      }}
                    >
                      {msg.citations.map((cit) => (
                        <span
                          key={cit.ruleCode}
                          style={{
                            fontSize: '0.71875rem',
                            padding: '0.1rem 0.45rem',
                            borderRadius: 4,
                            border: '1px solid var(--diq-border)',
                            backgroundColor: 'var(--diq-bg)',
                            fontFamily: 'monospace',
                          }}
                        >
                          [{cit.ruleCode}]
                        </span>
                      ))}
                    </div>
                  ) : null}
                  {msg.role === 'copilot' && typeof msg.groundednessScore === 'number' ? (
                    <div
                      style={{
                        marginTop: '0.35rem',
                        fontSize: '0.71875rem',
                        color: 'var(--diq-muted)',
                      }}
                    >
                      Groundedness: {(msg.groundednessScore * 100).toFixed(0)}% · Redacted PII
                      Tokens: {String(msg.redactedTokensCount ?? 0)}
                    </div>
                  ) : null}
                </article>
              ))
            )}
          </div>

          <form
            onSubmit={handleSubmit}
            style={{ display: 'flex', gap: '0.5rem', alignItems: 'end' }}
          >
            <div style={{ flex: 1 }}>
              <label
                htmlFor="copilot-question-input"
                style={{ display: 'block', fontSize: '0.75rem', marginBottom: 4 }}
              >
                Ask Case Copilot
              </label>
              <input
                id="copilot-question-input"
                type="text"
                value={questionInput}
                onChange={(e) => {
                  setQuestionInput(e.target.value);
                }}
                placeholder={`Ask about ${selectedDispute.externalReference} evidence, rules, or strategy...`}
                style={{ width: '100%', padding: '0.45rem 0.6rem', boxSizing: 'border-box' }}
              />
            </div>
            <button
              type="submit"
              disabled={isStreaming || questionInput.trim().length === 0}
              style={{
                padding: '0.48rem 0.9rem',
                borderRadius: 6,
                border: 'none',
                backgroundColor: 'var(--diq-accent)',
                color: '#ffffff',
                fontWeight: 600,
                cursor:
                  isStreaming || questionInput.trim().length === 0 ? 'not-allowed' : 'pointer',
                opacity: isStreaming || questionInput.trim().length === 0 ? 0.65 : 1,
              }}
            >
              Ask Copilot
            </button>
          </form>
        </>
      ) : (
        <p style={{ margin: 0, fontSize: '0.8125rem', color: 'var(--diq-muted)' }}>
          Select a dispute case in the sidebar to converse with the Case Copilot.
        </p>
      )}
    </section>
  );
}
