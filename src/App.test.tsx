import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { App } from './App';
import { PolicyRagAndAiView } from './components/PolicyRagAndAiView';

describe('App multi-view sidebar workspace', () => {
  it('renders active tenant queue and mTLS status in sidebar shell', () => {
    render(<App />);

    expect(screen.getByRole('heading', { name: 'DisputeIQ' })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Istio Ambient mTLS: STRICT');
    expect(
      screen.getByRole('navigation', { name: 'Primary Workspace Navigation' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'NET-ALPHA-9042' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'NET-BETA-3310' })).not.toBeInTheDocument();
  });

  it('isolates disputes when switching active tenant', () => {
    render(<App />);

    const select = screen.getByLabelText('Active Tenant');
    fireEvent.change(select, { target: { value: '22222222-2222-2222-2222-222222222222' } });

    expect(screen.getByRole('button', { name: 'NET-BETA-3310' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'NET-ALPHA-9042' })).not.toBeInTheDocument();
  });

  it('navigates to File Dispute view via sidebar and files a new dispute', () => {
    render(<App />);

    fireEvent.click(screen.getByRole('button', { name: /File Dispute/i }));

    fireEvent.change(screen.getByLabelText('External Reference'), {
      target: { value: 'NET-ALPHA-9901' },
    });
    fireEvent.change(screen.getByLabelText('Merchant Name'), {
      target: { value: 'Acme Cloud Services' },
    });
    fireEvent.change(screen.getByLabelText('Cardholder Claim'), {
      target: { value: 'Unauthorized renewal charge.' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Submit Dispute' }));

    expect(screen.getByRole('button', { name: 'NET-ALPHA-9901' })).toBeInTheDocument();
  });

  it('navigates between Evidence IDP Lab and Events & DLQ views via sidebar', () => {
    render(<App />);

    fireEvent.click(screen.getByRole('button', { name: /Evidence IDP Lab/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Load Sample Receipt' }));
    fireEvent.click(screen.getByRole('button', { name: 'Extract & Redact Evidence' }));

    expect(screen.getAllByText(/\*\*\*\*-\*\*\*\*-\*\*\*\*-1111/).length).toBeGreaterThan(0);
    expect(screen.queryByText(/4111-1111-1111-1111/)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Events & DLQ/i }));
    expect(
      screen.getByText(/Extracted RECEIPT \(sample-receipt\.txt\) · Masked 1 PAN\(s\)/),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Simulate DLQ Failure' }));
    expect(screen.getByText(/document\.evidence\.extracted\.v1\.dlq/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Replay DLQ' }));
    expect(
      screen.getByText(
        /Replayed document\.evidence\.extracted\.v1 from document\.evidence\.extracted\.v1\.dlq/,
      ),
    ).toBeInTheDocument();
  });

  it('navigates to Policy RAG & AI Triage view and runs LangGraph4j triage with citations', () => {
    render(<App />);

    fireEvent.click(screen.getByRole('button', { name: /Policy RAG & AI Triage/i }));
    expect(screen.getAllByText(/RULE-VISA-10\.4-CE30/).length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole('button', { name: /Run LangGraph4j Triage/i }));
    expect(screen.getByText(/Decision: RECOMMEND_REPRESENTMENT/)).toBeInTheDocument();
    expect(screen.getByText(/Groundedness: 100%/)).toBeInTheDocument();
  });

  it('guards premature approval on pre-review cases and supports 1-click advance to AWAITING_REVIEW', () => {
    render(<App />);

    fireEvent.click(screen.getByRole('button', { name: 'NET-ALPHA-9045' }));
    expect(screen.getByText(/Current State: FILED/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Policy RAG & AI Triage/i }));
    expect(screen.getByRole('button', { name: 'Advance to Awaiting Review' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Advance to Awaiting Review' }));
    expect(screen.getByText(/Current State: AWAITING_REVIEW/)).toBeInTheDocument();
  });

  it('auto-advances EVIDENCE_COLLECTION case on triage, captures edited draft diff, and submits RESPONDED', () => {
    render(<App />);

    fireEvent.click(screen.getByRole('button', { name: 'NET-ALPHA-9043' }));
    expect(screen.getByText(/Current State: EVIDENCE_COLLECTION/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Policy RAG & AI Triage/i }));
    fireEvent.click(screen.getByRole('button', { name: /Run LangGraph4j Triage/i }));

    expect(screen.getByText(/Current State: AWAITING_REVIEW/)).toBeInTheDocument();
    const approveBtn = screen.getByRole('button', { name: 'Approve & Submit Representment' });
    expect(approveBtn).not.toBeDisabled();

    const draftEditor = screen.getByLabelText(
      /Grounded Representment Package \(Editable Before Approval\)/i,
    );
    fireEvent.change(draftEditor, {
      target: {
        value:
          'Edited Representment Package citing [RULE-VISA-13.1] with carrier signed POD TRK-UPS-77319044.',
      },
    });
    expect(screen.getByText('Edited by Analyst (Diff Captured)')).toBeInTheDocument();

    fireEvent.click(approveBtn);
    expect(screen.getByText(/Current State: RESPONDED/)).toBeInTheDocument();
    expect(screen.getByText(/EDITED_BY_ANALYST/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Events & DLQ/i }));
    expect(
      screen.getByText(/Analyst Review \[EDITED_BY_ANALYST\] -> RESPONDED/),
    ).toBeInTheDocument();
  });

  it('answers follow-up questions in the Conversational Case Copilot (#2)', () => {
    render(<App />);

    fireEvent.click(screen.getByRole('button', { name: /Policy RAG & AI Triage/i }));
    const copilotInput = screen.getByLabelText('Ask Case Copilot');
    fireEvent.change(copilotInput, {
      target: { value: 'What evidence is still missing under CE 3.0?' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Ask Copilot' }));

    expect(screen.getByText(/Grounded Copilot guidance for NET-ALPHA-9042/)).toBeInTheDocument();
    expect(screen.getAllByText('[RULE-VISA-10.4-CE30]').length).toBeGreaterThan(0);
  });

  it('triggers and displays a live SSE timeline notification alert (#3)', () => {
    render(<App />);

    fireEvent.click(screen.getByRole('button', { name: /Events & DLQ/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Send Live SSE Notification' }));

    expect(screen.getByText(/Live SSE alert dispatched for NET-ALPHA-9042/)).toBeInTheDocument();
  });

  it('runs the Golden AI Eval Suite and Duplicate-Storm Resilience Lab (#4)', () => {
    render(<App />);

    fireEvent.click(screen.getByRole('button', { name: /Quality & Resilience Lab/i }));

    fireEvent.click(screen.getByRole('button', { name: 'Run Golden AI Eval Suite' }));
    expect(screen.getByText('Gate: PASSED')).toBeInTheDocument();
    expect(screen.getByText('EVAL-10.4-CE30-COMPLETE')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Launch Duplicate Storm' }));
    expect(screen.getByText('ZERO DUPLICATES VERIFIED')).toBeInTheDocument();
    expect(screen.getByText(/Java 21 Virtual Threads:/)).toBeInTheDocument();
  });

  it('renders PolicyRagAndAiView safely when knowledge chunks carry null RRF scores', () => {
    render(
      <PolicyRagAndAiView
        selectedDispute={undefined}
        knowledgeChunks={[
          {
            id: 'kc-null-score',
            tenantId: '11111111-1111-1111-1111-111111111111',
            ruleCode: 'PLAYBOOK-NULL-SCORE',
            title: 'Null RRF Score Chunks Regression Case',
            network: 'CARDNET_SYNTH',
            reasonCode: '10.4-CARD-ABSENT-FRAUD',
            sourceType: 'TENANT_PLAYBOOK',
            headingPath: 'Tenant Playbook > Null Test',
            content: 'Chunk loaded from /api/v1/knowledge/chunks with null score fields.',
            rrfScore: null,
            cosineScore: null,
            lexicalScore: null,
          },
        ]}
        activeRecommendation={undefined}
        isAdvancingCase={false}
        analystFeedback={undefined}
        copilotMessages={[]}
        isCopilotStreaming={false}
        onSearchKnowledge={vi.fn()}
        onIngestKnowledge={vi.fn()}
        onRunAgentTriage={vi.fn()}
        onAdvanceToAwaitingReview={vi.fn()}
        onSubmitHumanDecision={vi.fn()}
        onSendCopilotQuestion={vi.fn()}
      />,
    );

    expect(
      screen.getByText(/\[PLAYBOOK-NULL-SCORE\] Null RRF Score Chunks Regression Case/),
    ).toBeInTheDocument();
    expect(screen.queryByText(/RRF:/)).not.toBeInTheDocument();
  });
});
