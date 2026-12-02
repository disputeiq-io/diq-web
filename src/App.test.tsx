import { fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import indexHtml from '../index.html?raw';
import { App } from './App';
import { PolicyRagAndAiView } from './components/PolicyRagAndAiView';
import { PolicyRulebookView } from './components/PolicyRulebookView';
import { TriageQueueView } from './components/TriageQueueView';
import type { AgentTriageResult, AnalystFeedbackRecord, DisputeCase } from './types/dispute';
import { buildDisputeQueryParams, isServerUuid } from './utils/disputeApi';

const faviconSvgModules = import.meta.glob<string>('../public/favicon.svg', {
  query: '?raw',
  import: 'default',
  eager: true,
});

describe('App multi-view sidebar workspace', () => {
  beforeEach(() => {
    window.history.replaceState(null, '', '/');
  });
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
    expect(screen.getByLabelText('Load Sample Document')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Load Sample Receipt' }));
    fireEvent.click(screen.getByRole('button', { name: 'Extract & Redact Evidence' }));

    expect(screen.getAllByText(/\*\*\*\*-\*\*\*\*-\*\*\*\*-1111/).length).toBeGreaterThan(0);
    expect(screen.queryByText(/4111-1111-1111-1111/)).not.toBeInTheDocument();
    expect(screen.getAllByText('Show Redacted Text').length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole('button', { name: /Events & DLQ/i }));
    expect(screen.getByRole('tab', { name: /Live Timeline/i })).toBeInTheDocument();
    expect(
      screen.getByText(/Extracted RECEIPT \(sample-receipt\.txt\) · Masked 1 PAN\(s\)/),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: /Dead Letter Queue/i }));
    expect(screen.getByLabelText('Simulate Failure')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Simulate DLQ Failure' }));
    expect(screen.getByText(/document\.evidence\.extracted\.v1\.dlq/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Replay DLQ' }));
    fireEvent.click(screen.getByRole('tab', { name: /Live Timeline/i }));
    expect(
      screen.getByText(
        /Replayed document\.evidence\.extracted\.v1 from document\.evidence\.extracted\.v1\.dlq/,
      ),
    ).toBeInTheDocument();
  });

  it('navigates to AI Triage & Copilot view and runs LangGraph4j triage', () => {
    render(<App />);

    fireEvent.click(screen.getByRole('button', { name: /AI Triage & Copilot/i }));
    fireEvent.click(screen.getByRole('button', { name: /Run LangGraph4j Triage/i }));
    expect(screen.getByText(/Decision: RECOMMEND_REPRESENTMENT/)).toBeInTheDocument();
    expect(screen.getByText(/Groundedness: 100%/)).toBeInTheDocument();
    expect(screen.getByText(/Policy Citations/i)).toBeInTheDocument();
    expect(screen.getByText(/LangGraph4j 6-Node Execution Trace/i)).toBeInTheDocument();
  });

  it('guards premature approval on pre-review cases and supports 1-click advance to AWAITING_REVIEW', () => {
    render(<App />);

    fireEvent.click(screen.getByRole('button', { name: 'NET-ALPHA-9045' }));
    expect(screen.getByText(/Current State: FILED/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /AI Triage & Copilot/i }));
    expect(screen.getByRole('button', { name: 'Advance to Awaiting Review' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Advance to Awaiting Review' }));
    expect(screen.getByText(/Current State: AWAITING_REVIEW/)).toBeInTheDocument();
  });

  it('auto-advances EVIDENCE_COLLECTION case on triage, captures edited draft diff, and submits RESPONDED', () => {
    render(<App />);

    fireEvent.click(screen.getByRole('button', { name: 'NET-ALPHA-9043' }));
    expect(screen.getByText(/Current State: EVIDENCE_COLLECTION/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /AI Triage & Copilot/i }));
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

  it('answers follow-up questions in the Conversational Case Copilot tab (#2)', () => {
    render(<App />);

    fireEvent.click(screen.getByRole('button', { name: /AI Triage & Copilot/i }));
    fireEvent.click(screen.getByRole('tab', { name: /Case Copilot/i }));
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

  it('runs the Golden AI Eval Suite and Duplicate-Storm Resilience Lab tabs (#4)', () => {
    render(<App />);

    fireEvent.click(screen.getByRole('button', { name: /Quality & Resilience Lab/i }));

    expect(screen.getByRole('tab', { name: /Golden AI Eval Gate/i })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Run Golden AI Eval Suite' }));
    expect(screen.getByText('Gate: PASSED')).toBeInTheDocument();
    expect(screen.getByText('EVAL-10.4-CE30-COMPLETE')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: /Duplicate-Storm Lab/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Launch Duplicate Storm' }));
    expect(screen.getByText('ZERO DUPLICATES VERIFIED')).toBeInTheDocument();
    expect(screen.getByText(/Java 21 Virtual Threads:/)).toBeInTheDocument();
  });

  it('renders PolicyRulebookView safely when knowledge chunks carry null RRF scores', () => {
    render(
      <PolicyRulebookView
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
        onSearchKnowledge={vi.fn()}
        onIngestKnowledge={vi.fn()}
      />,
    );

    expect(
      screen.getByText(/\[PLAYBOOK-NULL-SCORE\] Null RRF Score Chunks Regression Case/),
    ).toBeInTheDocument();
    expect(screen.queryByText(/RRF:/)).not.toBeInTheDocument();
  });

  it('groups sidebar into Case Workspace & Platform and scopes Case Lifecycle Stepper to case views', () => {
    render(<App />);

    expect(screen.getByText('Case Workspace')).toBeInTheDocument();
    expect(screen.getByText('Platform')).toBeInTheDocument();

    const rulebookButton = screen.getByRole('button', { name: /Policy Rulebook/i });
    expect(rulebookButton).toBeInTheDocument();

    // Queue is active by default — stepper should be hidden outside case-scoped views
    expect(
      screen.queryByRole('region', { name: 'Case Lifecycle Stepper' }),
    ).not.toBeInTheDocument();

    // File Dispute — stepper hidden
    fireEvent.click(screen.getByRole('button', { name: /File Dispute/i }));
    expect(
      screen.queryByRole('region', { name: 'Case Lifecycle Stepper' }),
    ).not.toBeInTheDocument();

    // Policy Rulebook — stepper hidden
    fireEvent.click(rulebookButton);
    expect(
      screen.queryByRole('region', { name: 'Case Lifecycle Stepper' }),
    ).not.toBeInTheDocument();

    // Quality & Resilience Lab — stepper hidden
    fireEvent.click(screen.getByRole('button', { name: /Quality & Resilience/i }));
    expect(
      screen.queryByRole('region', { name: 'Case Lifecycle Stepper' }),
    ).not.toBeInTheDocument();

    // Case-scoped views — stepper visible
    fireEvent.click(screen.getByRole('button', { name: /Evidence IDP/i }));
    expect(screen.getByRole('region', { name: 'Case Lifecycle Stepper' })).toBeInTheDocument();
  });

  it('supports compact Queue status dropdown, Review Case action, and File Dispute preset dropdown', () => {
    render(<App />);

    const statusSelect = screen.getByLabelText('Filter by Status');
    fireEvent.change(statusSelect, { target: { value: 'FILED' } });
    expect(screen.getByRole('button', { name: 'NET-ALPHA-9045' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'NET-ALPHA-9042' })).not.toBeInTheDocument();

    const reviewButtons = screen.getAllByRole('button', { name: 'Review Case' });
    const firstReviewButton = reviewButtons[0];
    expect(firstReviewButton).toBeDefined();
    if (firstReviewButton) {
      fireEvent.click(firstReviewButton);
    }
    expect(screen.getByRole('region', { name: 'Case Lifecycle Stepper' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /File Dispute/i }));
    const presetSelect = screen.getByLabelText('Load Sample Preset');
    fireEvent.change(presetSelect, { target: { value: '0' } });
    expect(screen.getByLabelText<HTMLInputElement>('External Reference').value).toBeTruthy();
  });

  it('splits Policy Rulebook into its dedicated Platform view with collapsible playbook ingest', () => {
    render(<App />);

    fireEvent.click(screen.getByRole('button', { name: /Policy Rulebook/i }));
    expect(screen.getByRole('button', { name: 'Search Rulebook' })).toBeInTheDocument();
    expect(screen.getAllByText(/RULE-VISA-10\.4-CE30/).length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole('button', { name: /\+ Ingest Tenant Playbook/i }));
    expect(screen.getByRole('button', { name: 'Ingest Tenant Policy Chunk' })).toBeInTheDocument();
  });

  it('uses fluid responsive shell classes without fixed max-width caps across views', () => {
    const { container } = render(<App />);

    const shell = container.querySelector('.diq-app-shell');
    expect(shell).not.toBeNull();

    const sidebar = container.querySelector('aside.diq-sidebar');
    expect(sidebar).not.toBeNull();

    const main = container.querySelector<HTMLElement>('main.diq-main');
    expect(main).not.toBeNull();
    expect(main?.style.maxWidth).toBe('');

    fireEvent.click(screen.getByRole('button', { name: /File Dispute/i }));
    const fileHeading = screen.getByRole('heading', { name: /File Dispute/i });
    const fileSection = fileHeading.closest('section');
    expect(fileSection).not.toBeNull();
    expect(fileSection?.style.maxWidth).toBe('');
  });

  it('paginates scrollable triage queue on scroll offset and pins selected-case footer', () => {
    const manyDisputes: DisputeCase[] = Array.from({ length: 35 }, (_, idx) => ({
      id: `case-scroll-${String(idx + 1)}`,
      tenantId: '11111111-1111-1111-1111-111111111111',
      externalReference: `SYNTH-SCROLL-${String(idx + 1).padStart(3, '0')}`,
      cardNetwork: 'CARDNET_SYNTH',
      reasonCode: '10.4-CARD-ABSENT-FRAUD',
      amountCents: 15000,
      currency: 'USD',
      merchantName: `Synthetic Merchant ${String(idx + 1)}`,
      cardholderClaim: 'Unauthorized transaction.',
      state: 'FILED',
      responseDeadline: '2026-12-30T00:00:00.000Z',
      createdAt: '2026-11-29T00:00:00.000Z',
    }));

    const { container } = render(
      <TriageQueueView
        tenantName="Issuer Alpha"
        tenantDisputes={manyDisputes}
        filteredDisputes={manyDisputes}
        selectedDispute={manyDisputes[0]}
        stateFilter="ALL"
        searchTerm=""
        evidenceCount={1}
        outboxCount={1}
        pageSize={10}
        onSearchChange={vi.fn()}
        onStateFilterChange={vi.fn()}
        onSelectCase={vi.fn()}
        onNavigateSection={vi.fn()}
      />,
    );

    const scrollBox = container.querySelector<HTMLElement>('.diq-table-scroll');
    expect(scrollBox).not.toBeNull();
    expect(container.querySelector('.diq-queue-footer')).not.toBeNull();
    expect(screen.queryByRole('button', { name: /Load More/i })).not.toBeInTheDocument();
    expect(screen.getByText('Showing 10 of 35 cases')).toBeInTheDocument();

    if (scrollBox) {
      Object.defineProperty(scrollBox, 'scrollHeight', { value: 1000, configurable: true });
      Object.defineProperty(scrollBox, 'clientHeight', { value: 400, configurable: true });
      Object.defineProperty(scrollBox, 'scrollTop', { value: 550, configurable: true });
      fireEvent.scroll(scrollBox);
    }
    expect(screen.getByText('Showing 20 of 35 cases')).toBeInTheDocument();

    if (scrollBox) {
      Object.defineProperty(scrollBox, 'scrollHeight', { value: 1600, configurable: true });
      Object.defineProperty(scrollBox, 'scrollTop', { value: 1150, configurable: true });
      fireEvent.scroll(scrollBox);
    }
    expect(screen.getByText('Showing 30 of 35 cases')).toBeInTheDocument();
  });

  it('normalizes root pathname to /queue and sets descriptive document.title on mount', () => {
    render(<App />);

    expect(window.location.pathname).toBe('/queue');
    expect(document.title).toContain('Triage Queue');
  });

  it('updates window.location.pathname and document.title when navigating via sidebar buttons', () => {
    render(<App />);

    fireEvent.click(screen.getByRole('button', { name: /File Dispute/i }));
    expect(window.location.pathname).toBe('/file-dispute');
    expect(document.title).toContain('File Dispute');

    fireEvent.click(screen.getByRole('button', { name: /Policy Rulebook/i }));
    expect(window.location.pathname).toBe('/policy-rulebook');
    expect(document.title).toContain('Policy Rulebook');

    fireEvent.click(screen.getByRole('button', { name: /Quality & Resilience Lab/i }));
    expect(window.location.pathname).toBe('/quality-lab');
    expect(document.title).toContain('Quality & Resilience Lab');

    fireEvent.click(screen.getByRole('button', { name: /Evidence IDP Lab/i }));
    expect(window.location.pathname).toBe('/cases/a1000001-0000-4000-8000-000000000001/evidence');
    expect(document.title).toContain('Evidence IDP Lab');

    fireEvent.click(screen.getByRole('button', { name: /Events & DLQ/i }));
    expect(window.location.pathname).toBe('/cases/a1000001-0000-4000-8000-000000000001/events');
    expect(document.title).toContain('Events & DLQ');

    fireEvent.click(screen.getByRole('button', { name: /AI Triage & Copilot/i }));
    expect(window.location.pathname).toBe('/cases/a1000001-0000-4000-8000-000000000001/ai-triage');
    expect(document.title).toContain('AI Triage & Copilot');
  });

  it('navigates directly to /cases/:id/ai-triage when clicking Review Case on NET-ALPHA-9043', () => {
    render(<App />);

    const row = screen.getByRole('button', { name: 'NET-ALPHA-9043' }).closest('tr');
    expect(row).not.toBeNull();
    if (row) {
      fireEvent.click(within(row).getByRole('button', { name: 'Review Case' }));
    }

    expect(window.location.pathname).toBe('/cases/a1000002-0000-4000-8000-000000000002/ai-triage');
    expect(document.title).toContain('NET-ALPHA-9043');
    expect(document.title).toContain('AI Triage & Copilot');
  });

  it('renders deep-linked Platform and case-scoped routes directly on initial mount', () => {
    window.history.replaceState(null, '', '/policy-rulebook');
    const firstRender = render(<App />);

    expect(screen.getByRole('button', { name: 'Search Rulebook' })).toBeInTheDocument();
    expect(window.location.pathname).toBe('/policy-rulebook');
    firstRender.unmount();

    window.history.replaceState(null, '', '/cases/a1000004-0000-4000-8000-000000000004/ai-triage');
    render(<App />);

    expect(window.location.pathname).toBe('/cases/a1000004-0000-4000-8000-000000000004/ai-triage');
    expect(screen.getByText(/Current State: FILED/)).toBeInTheDocument();
    expect(document.title).toContain('NET-ALPHA-9045');
  });

  it('syncs active view and selected case on browser popstate events', () => {
    render(<App />);

    window.history.replaceState(null, '', '/quality-lab');
    fireEvent(window, new PopStateEvent('popstate'));

    expect(screen.getByRole('tab', { name: /Golden AI Eval Gate/i })).toBeInTheDocument();
    expect(window.location.pathname).toBe('/quality-lab');

    window.history.replaceState(null, '', '/cases/a1000002-0000-4000-8000-000000000002/evidence');
    fireEvent(window, new PopStateEvent('popstate'));

    expect(screen.getByLabelText('Load Sample Document')).toBeInTheDocument();
    expect(screen.getByText(/Current State: EVIDENCE_COLLECTION/)).toBeInTheDocument();
    expect(window.location.pathname).toBe('/cases/a1000002-0000-4000-8000-000000000002/evidence');

    window.history.replaceState({ tenantId: '11111111-1111-1111-1111-111111111111' }, '', '/queue');
    fireEvent(
      window,
      new PopStateEvent('popstate', {
        state: { tenantId: '11111111-1111-1111-1111-111111111111' },
      }),
    );

    expect(window.location.pathname).toBe('/queue');
    expect(screen.getByText(/Selected Case: NET-ALPHA-9043/)).toBeInTheDocument();
  });

  it('declares SVG favicon link in index.html and ships public/favicon.svg', () => {
    expect(indexHtml).toContain('<link rel="icon" type="image/svg+xml" href="/favicon.svg"');
    const faviconSvg = faviconSvgModules['../public/favicon.svg'];
    expect(faviconSvg).toBeDefined();
    expect(faviconSvg).toContain('<svg');
  });

  it('restores tenant context on popstate without writing redundant history entries', () => {
    render(<App />);

    // Navigate to a case-scoped view under Issuer Alpha (records history state with tenantId)
    fireEvent.click(screen.getByRole('button', { name: /AI Triage & Copilot/i }));
    const alphaState = window.history.state as { readonly tenantId?: string } | null;
    expect(alphaState?.tenantId).toBe('11111111-1111-1111-1111-111111111111');
    expect(window.location.pathname).toBe('/cases/a1000001-0000-4000-8000-000000000001/ai-triage');

    // Switch tenant to Acquirer Beta while on case-scoped view -> replaces URL with Beta case
    const replaceSpy = vi.spyOn(window.history, 'replaceState');
    const pushSpy = vi.spyOn(window.history, 'pushState');
    fireEvent.change(screen.getByLabelText('Active Tenant'), {
      target: { value: '22222222-2222-2222-2222-222222222222' },
    });
    expect(window.location.pathname).toBe('/cases/b2000001-0000-4000-8000-000000000001/ai-triage');
    expect(replaceSpy).toHaveBeenCalled();

    // Clicking the already active section is a no-op and must not arm pushState
    const pushCallsBeforeNoOp = pushSpy.mock.calls.length;
    fireEvent.click(screen.getByRole('button', { name: /AI Triage & Copilot/i }));
    expect(pushSpy).toHaveBeenCalledTimes(pushCallsBeforeNoOp);

    // Simulate browser Back to Issuer Alpha's route + state -> emits zero push/replace calls
    const pushCountBeforePop = pushSpy.mock.calls.length;
    const replaceCountBeforePop = replaceSpy.mock.calls.length;
    window.history.replaceState(
      { tenantId: '11111111-1111-1111-1111-111111111111' },
      '',
      '/cases/a1000001-0000-4000-8000-000000000001/ai-triage',
    );
    const replaceCountAfterSimulateNav = replaceSpy.mock.calls.length;
    fireEvent(
      window,
      new PopStateEvent('popstate', {
        state: { tenantId: '11111111-1111-1111-1111-111111111111' },
      }),
    );

    expect(pushSpy).toHaveBeenCalledTimes(pushCountBeforePop);
    expect(replaceSpy).toHaveBeenCalledTimes(replaceCountAfterSimulateNav);
    expect(replaceCountAfterSimulateNav).toBe(replaceCountBeforePop + 1);
    expect(screen.getByLabelText('Active Tenant')).toHaveValue(
      '11111111-1111-1111-1111-111111111111',
    );
    expect(window.location.pathname).toBe('/cases/a1000001-0000-4000-8000-000000000001/ai-triage');
    replaceSpy.mockRestore();
    pushSpy.mockRestore();
  });

  it('displays server total count in TriageQueueView and triggers onLoadMore on scroll to bottom', () => {
    const pageOneDisputes: DisputeCase[] = Array.from({ length: 20 }, (_, idx) => ({
      id: `case-srv-${String(idx + 1)}`,
      tenantId: '11111111-1111-1111-1111-111111111111',
      externalReference: `SRV-CASE-${String(idx + 1).padStart(3, '0')}`,
      cardNetwork: 'CARDNET_SYNTH',
      reasonCode: '10.4-CARD-ABSENT-FRAUD',
      amountCents: 12500,
      currency: 'USD',
      merchantName: `Server Merchant ${String(idx + 1)}`,
      cardholderClaim: 'Unrecognized online purchase.',
      state: 'FILED',
      responseDeadline: '2026-12-30T00:00:00.000Z',
      createdAt: '2026-11-29T00:00:00.000Z',
    }));
    const onLoadMore = vi.fn();

    const { container } = render(
      <TriageQueueView
        tenantName="Issuer Alpha"
        tenantDisputes={pageOneDisputes}
        filteredDisputes={pageOneDisputes}
        selectedDispute={pageOneDisputes[0]}
        stateFilter="ALL"
        searchTerm=""
        evidenceCount={0}
        outboxCount={0}
        totalServerCount={30}
        hasMoreServerRows={true}
        onLoadMore={onLoadMore}
        onSearchChange={vi.fn()}
        onStateFilterChange={vi.fn()}
        onSelectCase={vi.fn()}
        onNavigateSection={vi.fn()}
      />,
    );

    expect(screen.getByText('Showing 20 of 30 cases')).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: /Triage Queue — Issuer Alpha \(20 \/ 30\)/ }),
    ).toBeInTheDocument();

    const scrollBox = container.querySelector<HTMLElement>('.diq-table-scroll');
    expect(scrollBox).not.toBeNull();
    if (scrollBox) {
      Object.defineProperty(scrollBox, 'scrollHeight', { value: 1200, configurable: true });
      Object.defineProperty(scrollBox, 'clientHeight', { value: 400, configurable: true });
      Object.defineProperty(scrollBox, 'scrollTop', { value: 780, configurable: true });
      fireEvent.scroll(scrollBox);
    }

    expect(onLoadMore).toHaveBeenCalledTimes(1);
  });

  it('hydrates PolicyRagAndAiView draft editor from persisted analystFeedback and renders reviewerId', () => {
    const dispute: DisputeCase = {
      id: 'c1000001-0000-4000-8000-000000000001',
      tenantId: '11111111-1111-1111-1111-111111111111',
      externalReference: 'NET-ALPHA-PERSISTED',
      cardNetwork: 'CARDNET_SYNTH',
      reasonCode: '10.4-CARD-ABSENT-FRAUD',
      amountCents: 24500,
      currency: 'USD',
      merchantName: 'Cloud Hosting Co',
      cardholderClaim: 'Disputed subscription charge.',
      state: 'RESPONDED',
      responseDeadline: '2026-12-30T00:00:00.000Z',
      createdAt: '2026-11-29T00:00:00.000Z',
    };
    const rec: AgentTriageResult = {
      recommendationId: 'd1000001-0000-4000-8000-000000000001',
      tenantId: dispute.tenantId,
      caseId: dispute.id,
      reasonCode: dispute.reasonCode,
      decision: 'RECOMMEND_REPRESENTMENT',
      confidenceScore: 0.94,
      groundednessScore: 1.0,
      citationPrecision: 1.0,
      promptVersion: 'triage-v1',
      evidenceGaps: [],
      representmentDraft: 'Original AI representment draft.',
      citations: [
        {
          ruleCode: 'RULE-VISA-10.4-CE30',
          title: 'CE 3.0 Remedy',
          snippet: 'Prior undisputed transactions.',
        },
      ],
      stepTraces: [],
      createdAt: '2026-11-29T00:05:00.000Z',
    };
    const feedback: AnalystFeedbackRecord = {
      reviewId: 'e1000001-0000-4000-8000-000000000001',
      caseId: dispute.id,
      recommendationId: rec.recommendationId,
      action: 'EDITED_BY_ANALYST',
      targetState: 'RESPONDED',
      originalDraft: 'Original AI representment draft.',
      finalDraft: 'Persisted analyst edited representment draft with tracking ID.',
      wasEdited: true,
      charDelta: 25,
      reviewerId: 'alice@alpha.example',
      submittedAt: '2026-11-29T00:10:00.000Z',
    };

    render(
      <PolicyRagAndAiView
        selectedDispute={dispute}
        activeRecommendation={rec}
        isAdvancingCase={false}
        analystFeedback={feedback}
        copilotMessages={[]}
        isCopilotStreaming={false}
        onRunAgentTriage={vi.fn()}
        onAdvanceToAwaitingReview={vi.fn()}
        onSubmitHumanDecision={vi.fn()}
        onSendCopilotQuestion={vi.fn()}
      />,
    );

    const draftEditor = screen.getByLabelText<HTMLTextAreaElement>(
      /Grounded Representment Package \(Editable Before Approval\)/i,
    );
    expect(draftEditor.value).toBe(
      'Persisted analyst edited representment draft with tracking ID.',
    );
    expect(screen.getByText(/EDITED_BY_ANALYST/)).toBeInTheDocument();
    expect(screen.getByText(/Reviewer: alice@alpha\.example/)).toBeInTheDocument();
  });

  it('serializes cursor, limit, state, and search query params via buildDisputeQueryParams', () => {
    expect(
      buildDisputeQueryParams({
        limit: 25,
        cursor: null,
        stateFilter: 'ALL',
        searchTerm: '   ',
      }),
    ).toBe('limit=25');

    expect(
      buildDisputeQueryParams({
        limit: 25,
        cursor: '2026-12-01T00:00:00Z|a1000001-0000-4000-8000-000000000001',
        stateFilter: 'AWAITING_REVIEW',
        searchTerm: '  acme cloud  ',
      }),
    ).toBe(
      'limit=25&state=AWAITING_REVIEW&q=acme+cloud&cursor=2026-12-01T00%3A00%3A00Z%7Ca1000001-0000-4000-8000-000000000001',
    );

    expect(isServerUuid('d1000001-0000-4000-8000-000000000001')).toBe(true);
    expect(isServerUuid('rec-local-123')).toBe(false);
  });

  it('separates unfiltered tenant total from filtered server total in TriageQueueView and scopes audit banner by recommendationId', () => {
    const filteredSlice: DisputeCase[] = [
      {
        id: 'case-filt-1',
        tenantId: '11111111-1111-1111-1111-111111111111',
        externalReference: 'FILT-001',
        cardNetwork: 'CARDNET_SYNTH',
        reasonCode: '10.4-CARD-ABSENT-FRAUD',
        amountCents: 15000,
        currency: 'USD',
        merchantName: 'Filtered Merchant',
        cardholderClaim: 'Claim text.',
        state: 'FILED',
        responseDeadline: '2026-12-30T00:00:00.000Z',
        createdAt: '2026-11-29T00:00:00.000Z',
      },
    ];

    render(
      <TriageQueueView
        tenantName="Issuer Alpha"
        tenantDisputes={filteredSlice}
        filteredDisputes={filteredSlice}
        selectedDispute={filteredSlice[0]}
        stateFilter="FILED"
        searchTerm=""
        evidenceCount={0}
        outboxCount={0}
        totalServerCount={5}
        tenantTotalCount={42}
        hasMoreServerRows={false}
        onLoadMore={vi.fn()}
        onSearchChange={vi.fn()}
        onStateFilterChange={vi.fn()}
        onSelectCase={vi.fn()}
        onNavigateSection={vi.fn()}
      />,
    );

    expect(
      screen.getByRole('heading', { name: /Triage Queue — Issuer Alpha \(1 \/ 42\)/ }),
    ).toBeInTheDocument();
    expect(screen.getByText('Showing 1 of 5 cases')).toBeInTheDocument();

    const staleRecommendation: AgentTriageResult = {
      recommendationId: 'rec-new-999',
      tenantId: '11111111-1111-1111-1111-111111111111',
      caseId: 'case-filt-1',
      reasonCode: '10.4-CARD-ABSENT-FRAUD',
      decision: 'RECOMMEND_REPRESENTMENT',
      confidenceScore: 0.94,
      groundednessScore: 1,
      citationPrecision: 1,
      promptVersion: 'triage-v1',
      evidenceGaps: [],
      representmentDraft: 'Fresh draft.',
      citations: [],
      stepTraces: [],
      createdAt: '2026-12-02T00:00:00.000Z',
    };

    render(
      <PolicyRagAndAiView
        selectedDispute={filteredSlice[0]}
        activeRecommendation={staleRecommendation}
        isAdvancingCase={false}
        analystFeedback={{
          caseId: 'case-filt-1',
          recommendationId: 'rec-old-111',
          action: 'EDITED_BY_ANALYST',
          targetState: 'RESPONDED',
          originalDraft: 'Old draft',
          finalDraft: 'Old edited draft',
          wasEdited: true,
          charDelta: 7,
          reviewerId: 'alice@alpha.example',
          submittedAt: '2026-12-01T12:00:00.000Z',
        }}
        copilotMessages={[]}
        isCopilotStreaming={false}
        onRunAgentTriage={vi.fn()}
        onAdvanceToAwaitingReview={vi.fn()}
        onSubmitHumanDecision={vi.fn()}
        onSendCopilotQuestion={vi.fn()}
      />,
    );

    expect(screen.queryByText(/Analyst Decision & Feedback Audit/i)).not.toBeInTheDocument();
  });

  it('reveals newly fetched server cursor page rows when pageSize equals loaded row count', () => {
    const makeRows = (count: number): DisputeCase[] =>
      Array.from({ length: count }, (_, idx) => ({
        id: `page-row-${String(idx + 1)}`,
        tenantId: '11111111-1111-1111-1111-111111111111',
        externalReference: `CURSOR-ROW-${String(idx + 1).padStart(3, '0')}`,
        cardNetwork: 'CARDNET_SYNTH',
        reasonCode: '10.4-CARD-ABSENT-FRAUD',
        amountCents: 10000,
        currency: 'USD',
        merchantName: `Cursor Merchant ${String(idx + 1)}`,
        cardholderClaim: 'Claim.',
        state: 'FILED',
        responseDeadline: '2026-12-30T00:00:00.000Z',
        createdAt: '2026-11-29T00:00:00.000Z',
      }));

    const pageOne = makeRows(25);
    const pageTwoCombined = makeRows(50);
    const onLoadMore = vi.fn();

    const { container, rerender } = render(
      <TriageQueueView
        tenantName="Issuer Alpha"
        tenantDisputes={pageOne}
        filteredDisputes={pageOne}
        selectedDispute={pageOne[0]}
        stateFilter="ALL"
        searchTerm=""
        evidenceCount={0}
        outboxCount={0}
        pageSize={25}
        totalServerCount={50}
        hasMoreServerRows={true}
        onLoadMore={onLoadMore}
        onSearchChange={vi.fn()}
        onStateFilterChange={vi.fn()}
        onSelectCase={vi.fn()}
        onNavigateSection={vi.fn()}
      />,
    );

    const scrollBox = container.querySelector<HTMLElement>('.diq-table-scroll');
    expect(scrollBox).not.toBeNull();
    if (scrollBox) {
      Object.defineProperty(scrollBox, 'scrollHeight', { value: 1400, configurable: true });
      Object.defineProperty(scrollBox, 'clientHeight', { value: 400, configurable: true });
      Object.defineProperty(scrollBox, 'scrollTop', { value: 980, configurable: true });
      fireEvent.scroll(scrollBox);
    }

    expect(onLoadMore).toHaveBeenCalledTimes(1);

    rerender(
      <TriageQueueView
        tenantName="Issuer Alpha"
        tenantDisputes={pageTwoCombined}
        filteredDisputes={pageTwoCombined}
        selectedDispute={pageTwoCombined[0]}
        stateFilter="ALL"
        searchTerm=""
        evidenceCount={0}
        outboxCount={0}
        pageSize={25}
        totalServerCount={50}
        hasMoreServerRows={false}
        onLoadMore={onLoadMore}
        onSearchChange={vi.fn()}
        onStateFilterChange={vi.fn()}
        onSelectCase={vi.fn()}
        onNavigateSection={vi.fn()}
      />,
    );

    expect(screen.getByText('Showing 50 of 50 cases')).toBeInTheDocument();
  });

  it('caps visibleCount on tall viewports and respects isLoadingMore to prevent unbounded load loops', () => {
    const makeRows = (count: number): DisputeCase[] =>
      Array.from({ length: count }, (_, idx) => ({
        id: `tall-row-${String(idx + 1)}`,
        tenantId: '11111111-1111-1111-1111-111111111111',
        externalReference: `TALL-ROW-${String(idx + 1).padStart(3, '0')}`,
        cardNetwork: 'CARDNET_SYNTH',
        reasonCode: '10.4-CARD-ABSENT-FRAUD',
        amountCents: 10000,
        currency: 'USD',
        merchantName: `Tall Merchant ${String(idx + 1)}`,
        cardholderClaim: 'Claim.',
        state: 'FILED',
        responseDeadline: '2026-12-30T00:00:00.000Z',
        createdAt: '2026-11-29T00:00:00.000Z',
      }));

    const rows = makeRows(25);
    const onLoadMore = vi.fn();

    const origClientHeight = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientHeight');
    const origScrollHeight = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'scrollHeight');
    Object.defineProperty(HTMLElement.prototype, 'clientHeight', {
      configurable: true,
      get() {
        return (this as HTMLElement).classList.contains('diq-table-scroll') ? 900 : 0;
      },
    });
    Object.defineProperty(HTMLElement.prototype, 'scrollHeight', {
      configurable: true,
      get() {
        return (this as HTMLElement).classList.contains('diq-table-scroll') ? 400 : 0;
      },
    });

    try {
      const { rerender } = render(
        <TriageQueueView
          tenantName="Issuer Alpha"
          tenantDisputes={rows}
          filteredDisputes={rows}
          selectedDispute={rows[0]}
          stateFilter="ALL"
          searchTerm=""
          evidenceCount={0}
          outboxCount={0}
          pageSize={25}
          totalServerCount={50}
          hasMoreServerRows={true}
          isLoadingMore={false}
          onLoadMore={onLoadMore}
          onSearchChange={vi.fn()}
          onStateFilterChange={vi.fn()}
          onSelectCase={vi.fn()}
          onNavigateSection={vi.fn()}
        />,
      );

      expect(onLoadMore).toHaveBeenCalledTimes(1);

      onLoadMore.mockClear();
      rerender(
        <TriageQueueView
          tenantName="Issuer Alpha"
          tenantDisputes={rows}
          filteredDisputes={rows}
          selectedDispute={rows[0]}
          stateFilter="ALL"
          searchTerm=""
          evidenceCount={0}
          outboxCount={0}
          pageSize={25}
          totalServerCount={50}
          hasMoreServerRows={true}
          isLoadingMore={true}
          onLoadMore={onLoadMore}
          onSearchChange={vi.fn()}
          onStateFilterChange={vi.fn()}
          onSelectCase={vi.fn()}
          onNavigateSection={vi.fn()}
        />,
      );

      expect(onLoadMore).not.toHaveBeenCalled();
    } finally {
      if (origClientHeight) {
        Object.defineProperty(HTMLElement.prototype, 'clientHeight', origClientHeight);
      } else {
        delete (HTMLElement.prototype as { clientHeight?: number }).clientHeight;
      }
      if (origScrollHeight) {
        Object.defineProperty(HTMLElement.prototype, 'scrollHeight', origScrollHeight);
      } else {
        delete (HTMLElement.prototype as { scrollHeight?: number }).scrollHeight;
      }
    }
  });
});
