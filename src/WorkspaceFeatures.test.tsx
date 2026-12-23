import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { StrictMode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { App } from './App';
import { CaseLifecycleStepper } from './components/CaseLifecycleStepper';
import { EvidenceIdpView } from './components/EvidenceIdpView';
import { PolicyRagAndAiView } from './components/PolicyRagAndAiView';
import { SidebarNav } from './components/SidebarNav';
import { TriageQueueView } from './components/TriageQueueView';
import { ViewErrorBoundary } from './components/ViewErrorBoundary';
import { INITIAL_DISPUTES, TENANT_SESSIONS } from './data/seedDisputes';
import type { DisputeCase, EvidenceDocument } from './types/dispute';
import { clearStoredOidcToken, getStoredOidcToken, savePkceSession } from './utils/oidcAuth';

const indexCssModules = import.meta.glob<string>('./index.css', {
  query: '?raw',
  import: 'default',
  eager: true,
});

function resolveFetchUrl(input: unknown): string {
  if (typeof input === 'string') {
    return input;
  }
  if (input instanceof URL) {
    return input.toString();
  }
  if (typeof input === 'object' && input !== null && 'url' in input) {
    return String((input as { readonly url: unknown }).url);
  }
  return '';
}

function makeDispute(overrides: Partial<DisputeCase> = {}): DisputeCase {
  return {
    id: 'case-test-1',
    tenantId: '11111111-1111-1111-1111-111111111111',
    externalReference: 'TEST-CASE-001',
    cardNetwork: 'CARDNET_SYNTH',
    reasonCode: '10.4-CARD-ABSENT-FRAUD',
    amountCents: 25000,
    currency: 'USD',
    merchantName: 'Test Merchant',
    cardholderClaim: 'Unauthorized charge.',
    state: 'FILED',
    responseDeadline: '2099-12-30T00:00:00.000Z',
    createdAt: '2026-11-29T00:00:00.000Z',
    ...overrides,
  };
}

function makeEvidenceDoc(
  docType: EvidenceDocument['documentType'],
  caseId = 'case-test-1',
): EvidenceDocument {
  return {
    id: `doc-${docType}`,
    tenantId: '11111111-1111-1111-1111-111111111111',
    caseId,
    documentType: docType,
    fileName: `${docType.toLowerCase()}.txt`,
    objectKey: `tenants/t/cases/${caseId}/${docType.toLowerCase()}.txt`,
    redactedText: 'Redacted evidence text',
    maskedPanCount: 0,
    piiRedactedCount: 0,
    extractedFields: {},
    createdAt: '2026-12-01T00:00:00Z',
  };
}

describe('P0/P1 workspace features (DIQ-435, DIQ-436)', () => {
  beforeEach(() => {
    window.history.replaceState(null, '', '/');
    window.localStorage.clear();
    clearStoredOidcToken();
    delete document.documentElement.dataset.theme;
  });

  afterEach(() => {
    clearStoredOidcToken();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  describe('P0 #3 — Role selector, OIDC controls, and RBAC settlement guard', () => {
    it('renders role selector, color theme group, OIDC action, and unique mTLS status role in SidebarNav', () => {
      const onSelectRole = vi.fn();
      const onSelectTheme = vi.fn();
      const onOidcLogin = vi.fn();

      render(
        <SidebarNav
          serviceName="DisputeIQ"
          activeSection="queue"
          activeSession={
            TENANT_SESSIONS[0] ?? {
              tenantId: '11111111-1111-1111-1111-111111111111',
              tenantName: 'Issuer Alpha',
              analystEmail: 'analyst.alpha@issuer-alpha.example',
              role: 'DISPUTE_ANALYST',
            }
          }
          tenantSessions={TENANT_SESSIONS}
          tenantDisputes={INITIAL_DISPUTES.slice(0, 2)}
          selectedDispute={INITIAL_DISPUTES[0]}
          backendMode="local-seed"
          sseStatus="local-only"
          livePushCount={0}
          evidenceCount={1}
          dlqCount={0}
          knowledgeCount={5}
          activeRole="TEAM_LEAD"
          onSelectRole={onSelectRole}
          themePreference="dark"
          onSelectTheme={onSelectTheme}
          oidcConfigured={true}
          oidcSignedIn={false}
          onOidcLogin={onOidcLogin}
          onSelectSection={vi.fn()}
          onSelectTenant={vi.fn()}
          onSelectCase={vi.fn()}
        />,
      );

      expect(screen.getByRole('status')).toHaveTextContent('Istio Ambient mTLS: STRICT');

      const roleSelect = screen.getByLabelText('Active Role');
      expect(roleSelect).toHaveValue('TEAM_LEAD');
      fireEvent.change(roleSelect, { target: { value: 'DISPUTE_ANALYST' } });
      expect(onSelectRole).toHaveBeenCalledWith('DISPUTE_ANALYST');

      const themeGroup = screen.getByRole('group', { name: 'Color Theme' });
      const darkBtn = within(themeGroup).getByRole('button', { name: 'Dark' });
      expect(darkBtn).toHaveAttribute('aria-pressed', 'true');
      fireEvent.click(within(themeGroup).getByRole('button', { name: 'Light' }));
      expect(onSelectTheme).toHaveBeenCalledWith('light');

      fireEvent.click(screen.getByRole('button', { name: /Sign In/i }));
      expect(onOidcLogin).toHaveBeenCalledTimes(1);
    });

    it('disables Mark WON and Mark LOST in CaseLifecycleStepper when canSettleOutcome is false', () => {
      const respondedCase = makeDispute({ state: 'RESPONDED' });
      const onTransition = vi.fn();

      const { rerender } = render(
        <CaseLifecycleStepper
          dispute={respondedCase}
          isAdvancing={false}
          canSettleOutcome={false}
          onAdvanceToAwaitingReview={vi.fn()}
          onTransitionState={onTransition}
        />,
      );

      const wonBtn = screen.getByRole('button', { name: 'Mark WON' });
      const lostBtn = screen.getByRole('button', { name: 'Mark LOST' });
      expect(wonBtn).toBeDisabled();
      expect(lostBtn).toBeDisabled();
      expect(wonBtn).toHaveAttribute('title', 'Requires TEAM_LEAD role');
      expect(lostBtn).toHaveAttribute('title', 'Requires TEAM_LEAD role');
      expect(screen.getByText('Requires TEAM_LEAD role')).toBeInTheDocument();

      rerender(
        <CaseLifecycleStepper
          dispute={respondedCase}
          isAdvancing={false}
          canSettleOutcome={true}
          onAdvanceToAwaitingReview={vi.fn()}
          onTransitionState={onTransition}
        />,
      );

      expect(screen.getByRole('button', { name: 'Mark WON' })).not.toBeDisabled();
      expect(screen.getByRole('button', { name: 'Mark LOST' })).not.toBeDisabled();
      expect(screen.queryByText('Requires TEAM_LEAD role')).not.toBeInTheDocument();
    });

    it('wires Active Role in App to CaseLifecycleStepper settlement RBAC guard', () => {
      render(<App />);

      // Select RESPONDED case NET-ALPHA-9046 and navigate to AI Triage
      fireEvent.click(screen.getByRole('button', { name: 'NET-ALPHA-9046' }));
      fireEvent.click(screen.getByRole('button', { name: /AI Triage & Copilot/i }));

      expect(screen.getByRole('button', { name: 'Mark WON' })).not.toBeDisabled();

      fireEvent.change(screen.getByLabelText('Active Role'), {
        target: { value: 'DISPUTE_ANALYST' },
      });

      expect(screen.getByRole('button', { name: 'Mark WON' })).toBeDisabled();
      expect(screen.getByRole('button', { name: 'Mark LOST' })).toBeDisabled();
      expect(screen.getByText('Requires TEAM_LEAD role')).toBeInTheDocument();
    });

    it('rejects OIDC PKCE callback fail-closed when stored pkce.state is missing', async () => {
      vi.stubEnv('VITE_KEYCLOAK_URL', 'https://sso.example.com');
      window.history.replaceState(null, '', '/queue?code=auth-code-1&state=state-1');
      window.sessionStorage.setItem('diq-oidc-pkce-verifier', 'verifier-1');
      window.sessionStorage.removeItem('diq-oidc-pkce-state');

      const fetchMock = vi.fn().mockResolvedValue({
        ok: true,
        json: () => Promise.resolve({ items: [] }),
      });
      vi.stubGlobal('fetch', fetchMock);

      render(<App enableLiveSync={true} />);

      await waitFor(() => {
        expect(fetchMock).toHaveBeenCalled();
      });
      const tokenCalls = fetchMock.mock.calls.filter(([url]) =>
        resolveFetchUrl(url).includes('/protocol/openid-connect/token'),
      );
      expect(tokenCalls).toHaveLength(0);
      expect(getStoredOidcToken()).toBeNull();
      await waitFor(() => {
        expect(window.location.search).toBe('');
      });
    });

    it('deduplicates OIDC PKCE exchange under React StrictMode and clears query params', async () => {
      vi.stubEnv('VITE_KEYCLOAK_URL', 'https://sso.example.com');
      window.history.replaceState(null, '', '/queue?code=abc&state=st-1');
      savePkceSession('verifier-strict', 'st-1');

      const fetchMock = vi.fn<typeof fetch>((input) => {
        const url = resolveFetchUrl(input);
        if (url.includes('/protocol/openid-connect/token')) {
          return Promise.resolve(
            new Response(
              JSON.stringify({
                access_token: 'oidc-strict-jwt',
                token_type: 'Bearer',
                expires_in: 300,
              }),
              { status: 200, headers: { 'Content-Type': 'application/json' } },
            ),
          );
        }
        if (url.startsWith('/api/v1/disputes?')) {
          return Promise.resolve(
            new Response(
              JSON.stringify({
                items: INITIAL_DISPUTES.slice(0, 1),
                nextCursor: null,
                hasMore: false,
                totalCount: 1,
              }),
              { status: 200, headers: { 'Content-Type': 'application/json' } },
            ),
          );
        }
        if (url === '/api/v1/notifications/stream') {
          return Promise.resolve(new Response(null, { status: 200 }));
        }
        return Promise.resolve(
          new Response(JSON.stringify({ items: [], events: [] }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
        );
      });
      vi.stubGlobal('fetch', fetchMock);

      render(
        <StrictMode>
          <App enableLiveSync={true} />
        </StrictMode>,
      );

      await waitFor(() => {
        expect(getStoredOidcToken()).toBe('oidc-strict-jwt');
      });
      expect(await screen.findByRole('button', { name: /Sign Out \(OIDC\)/i })).toBeInTheDocument();
      const tokenCalls = fetchMock.mock.calls.filter(([url]) =>
        resolveFetchUrl(url).includes('/protocol/openid-connect/token'),
      );
      expect(tokenCalls).toHaveLength(1);
      expect(window.location.search).toBe('');
    });

    it('re-hydrates gateway endpoints with OIDC Bearer token after valid PKCE sign-in', async () => {
      vi.stubEnv('VITE_KEYCLOAK_URL', 'https://sso.example.com');
      window.history.replaceState(null, '', '/queue?code=auth-code-2&state=state-2');
      savePkceSession('verifier-2', 'state-2');

      const fetchMock = vi.fn<typeof fetch>((input) => {
        const url = resolveFetchUrl(input);
        if (url.includes('/protocol/openid-connect/token')) {
          return Promise.resolve(
            new Response(
              JSON.stringify({
                access_token: 'oidc-live-jwt',
                token_type: 'Bearer',
                expires_in: 300,
              }),
              { status: 200, headers: { 'Content-Type': 'application/json' } },
            ),
          );
        }
        if (url.startsWith('/api/v1/disputes?')) {
          return Promise.resolve(
            new Response(
              JSON.stringify({
                items: INITIAL_DISPUTES.slice(0, 1),
                nextCursor: null,
                hasMore: false,
                totalCount: 1,
              }),
              { status: 200, headers: { 'Content-Type': 'application/json' } },
            ),
          );
        }
        if (url === '/api/v1/session') {
          return Promise.resolve(
            new Response(
              JSON.stringify({
                tenantId: '11111111-1111-1111-1111-111111111111',
                tenantName: 'Issuer Alpha',
                analystEmail: 'lead@issuer-alpha.example',
                role: 'TEAM_LEAD',
                roles: ['TEAM_LEAD'],
              }),
              { status: 200, headers: { 'Content-Type': 'application/json' } },
            ),
          );
        }
        if (url.startsWith('/api/v1/notifications/stream')) {
          return Promise.resolve(new Response(null, { status: 200 }));
        }
        return Promise.resolve(
          new Response(JSON.stringify({ items: [], events: [] }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
        );
      });
      vi.stubGlobal('fetch', fetchMock);

      render(<App enableLiveSync={true} />);

      await waitFor(() => {
        expect(getStoredOidcToken()).toBe('oidc-live-jwt');
      });

      const hasOidcBearer = (prefix: string) =>
        fetchMock.mock.calls.some(([url, init]) => {
          const authHeader = (init as { headers?: Record<string, string> } | undefined)?.headers
            ?.Authorization;
          return resolveFetchUrl(url).startsWith(prefix) && authHeader === 'Bearer oidc-live-jwt';
        });

      await waitFor(() => {
        expect(hasOidcBearer('/api/v1/disputes?')).toBe(true);
        expect(hasOidcBearer('/api/v1/knowledge/chunks')).toBe(true);
        expect(hasOidcBearer('/api/v1/session')).toBe(true);
        expect(hasOidcBearer('/api/v1/disputes/')).toBe(true);
        expect(hasOidcBearer('/api/v1/notifications/stream')).toBe(true);
      });
    });
  });

  describe('P0 #4 — Presigned file upload and extraction', () => {
    it('enforces 5 MB file size limit with role="alert" and uploads valid files as base64', async () => {
      const dispute = makeDispute();
      const onUploadEvidenceFile = vi.fn().mockResolvedValue(undefined);

      render(
        <EvidenceIdpView
          selectedDispute={dispute}
          evidenceDocs={[]}
          onSubmitEvidence={vi.fn()}
          onUploadEvidenceFile={onUploadEvidenceFile}
        />,
      );

      const fileInput = screen.getByLabelText<HTMLInputElement>(
        /Upload Evidence File \(\.txt, \.csv, \.json, \.md, \.pdf\)/i,
      );

      const oversized = new File(['x'], 'huge.txt', { type: 'text/plain' });
      Object.defineProperty(oversized, 'size', { value: 5 * 1024 * 1024 + 1 });
      fireEvent.change(fileInput, { target: { files: [oversized] } });

      expect(await screen.findByRole('alert')).toHaveTextContent(/5\s*MB/i);
      expect(onUploadEvidenceFile).not.toHaveBeenCalled();

      const validFile = new File(['Merchant: Acme\nCard: 4111-1111-1111-1111'], 'receipt.txt', {
        type: 'text/plain',
      });
      fireEvent.change(fileInput, { target: { files: [validFile] } });

      await waitFor(() => {
        expect(onUploadEvidenceFile).toHaveBeenCalledTimes(1);
      });
      const callArg = onUploadEvidenceFile.mock.calls[0]?.[0] as {
        caseId: string;
        fileName: string;
        contentType: string;
        contentBase64: string;
        fallbackRawText: string;
      };
      expect(callArg.caseId).toBe(dispute.id);
      expect(callArg.fileName).toBe('receipt.txt');
      expect(callArg.contentType).toBe('text/plain');
      expect(callArg.contentBase64.length).toBeGreaterThan(0);
      expect(callArg.fallbackRawText).toContain('4111-1111-1111-1111');
    });

    it('accepts drag-and-drop file uploads anywhere on .diq-dropzone', async () => {
      const dispute = makeDispute();
      const onUploadEvidenceFile = vi.fn().mockResolvedValue(undefined);

      const { container } = render(
        <EvidenceIdpView
          selectedDispute={dispute}
          evidenceDocs={[]}
          onSubmitEvidence={vi.fn()}
          onUploadEvidenceFile={onUploadEvidenceFile}
        />,
      );

      const dropzone = container.querySelector('.diq-dropzone');
      expect(dropzone).not.toBeNull();
      const droppedFile = new File(['Order ID: ORD-DROP-1'], 'dropped-pod.txt', {
        type: 'text/plain',
      });
      if (dropzone) {
        fireEvent.dragOver(dropzone);
        expect(dropzone).toHaveAttribute('data-drag-active', 'true');
        const innerSpan = dropzone.querySelector('span');
        expect(innerSpan).not.toBeNull();
        if (innerSpan) {
          const leaveEvent = new Event('dragleave', { bubbles: true });
          Object.defineProperty(leaveEvent, 'relatedTarget', { value: innerSpan });
          fireEvent(dropzone, leaveEvent);
          expect(dropzone).toHaveAttribute('data-drag-active', 'true');
        }
        fireEvent.drop(dropzone, { dataTransfer: { files: [droppedFile] } });
      }

      await waitFor(() => {
        expect(onUploadEvidenceFile).toHaveBeenCalledTimes(1);
      });
      expect(onUploadEvidenceFile.mock.calls[0]?.[0]).toMatchObject({
        caseId: dispute.id,
        fileName: 'dropped-pod.txt',
      });
    });

    it('surfaces live upload 4xx/5xx errors with role="alert" without adding ghost evidence in gateway-live mode', async () => {
      const fetchMock = vi.fn<typeof fetch>((input) => {
        const url = resolveFetchUrl(input);
        if (url.startsWith('/api/v1/disputes?')) {
          return Promise.resolve(
            new Response(
              JSON.stringify({
                items: [INITIAL_DISPUTES[1]],
                nextCursor: null,
                hasMore: false,
                totalCount: 1,
              }),
              { status: 200, headers: { 'Content-Type': 'application/json' } },
            ),
          );
        }
        if (url === '/api/v1/documents/presign') {
          return Promise.resolve(
            new Response(JSON.stringify({ objectKey: 'tenants/t/cases/c/fail.txt' }), {
              status: 201,
              headers: { 'Content-Type': 'application/json' },
            }),
          );
        }
        if (url === '/api/v1/documents/upload') {
          return Promise.resolve(
            new Response(
              JSON.stringify({
                title: 'Payload Too Large',
                detail: 'Gateway rejected evidence upload (413).',
                status: 413,
              }),
              { status: 413, headers: { 'Content-Type': 'application/problem+json' } },
            ),
          );
        }
        return Promise.resolve(
          new Response(JSON.stringify({ items: [], events: [] }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
        );
      });
      vi.stubGlobal('fetch', fetchMock);

      render(<App enableLiveSync={true} />);

      await waitFor(() => {
        expect(screen.getByText('Gateway API')).toBeInTheDocument();
      });

      fireEvent.click(screen.getByRole('button', { name: /Evidence IDP Lab/i }));
      expect(
        screen.getByRole('heading', { name: /Redacted Evidence Vault \(0\)/i }),
      ).toBeInTheDocument();

      const fileInput = screen.getByLabelText<HTMLInputElement>(
        /Upload Evidence File \(\.txt, \.csv, \.json, \.md, \.pdf\)/i,
      );
      const validFile = new File(['Merchant: Fail Co'], 'fail.txt', { type: 'text/plain' });
      fireEvent.change(fileInput, { target: { files: [validFile] } });

      expect(await screen.findByRole('alert')).toHaveTextContent(/Payload Too Large|413/i);
      expect(
        screen.getByRole('heading', { name: /Redacted Evidence Vault \(0\)/i }),
      ).toBeInTheDocument();
    });

    it('redacts uploaded file content locally in App standalone mode', async () => {
      render(<App />);

      fireEvent.click(screen.getByRole('button', { name: /Evidence IDP Lab/i }));
      const fileInput = screen.getByLabelText<HTMLInputElement>(
        /Upload Evidence File \(\.txt, \.csv, \.json, \.md, \.pdf\)/i,
      );
      const validFile = new File(
        ['Order ID: ORD-UPLOAD-1\nCard: 4111-1111-1111-1111\nEmail: test@example.com'],
        'uploaded-receipt.txt',
        { type: 'text/plain' },
      );
      fireEvent.change(fileInput, { target: { files: [validFile] } });

      expect(await screen.findByText(/uploaded-receipt\.txt/)).toBeInTheDocument();
      expect(screen.getAllByText(/\*\*\*\*-\*\*\*\*-\*\*\*\*-1111/).length).toBeGreaterThan(0);
    });
  });

  describe('P1 #5 — Sortable queue columns and accessible SLA badges', () => {
    it('sorts Amount and Deadline across all filtered rows before pagination and renders SLA badges', () => {
      const now = Date.now();
      const rows: DisputeCase[] = [
        makeDispute({
          id: 'r-mid',
          externalReference: 'CASE-MID',
          amountCents: 50000,
          state: 'FILED',
          responseDeadline: new Date(now + 48 * 3600 * 1000).toISOString(),
        }),
        makeDispute({
          id: 'r-high',
          externalReference: 'CASE-HIGH',
          amountCents: 99000,
          state: 'AWAITING_REVIEW',
          responseDeadline: new Date(now + 12 * 3600 * 1000).toISOString(),
        }),
        makeDispute({
          id: 'r-low',
          externalReference: 'CASE-LOW',
          amountCents: 10000,
          state: 'WON',
          responseDeadline: new Date(now + 120 * 3600 * 1000).toISOString(),
        }),
      ];

      render(
        <TriageQueueView
          tenantName="Issuer Alpha"
          tenantDisputes={rows}
          filteredDisputes={rows}
          selectedDispute={rows[0]}
          stateFilter="ALL"
          searchTerm=""
          evidenceCount={0}
          outboxCount={0}
          pageSize={2}
          onSearchChange={vi.fn()}
          onStateFilterChange={vi.fn()}
          onSelectCase={vi.fn()}
          onNavigateSection={vi.fn()}
        />,
      );

      // SLA badges visible
      expect(screen.getByText(/< 72h/)).toBeInTheDocument();
      expect(screen.getByText(/< 24h/)).toBeInTheDocument();

      const amountHeader = screen.getByRole('columnheader', { name: /Amount/i });
      const amountSortBtn = within(amountHeader).getByRole('button', { name: /Amount/i });
      expect(amountHeader).toHaveAttribute('aria-sort', 'none');

      // Click 1: ascending -> CASE-LOW ($100) and CASE-MID ($500) on page 1
      fireEvent.click(amountSortBtn);
      expect(amountHeader).toHaveAttribute('aria-sort', 'ascending');
      expect(screen.getByRole('button', { name: 'CASE-LOW' })).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'CASE-HIGH' })).not.toBeInTheDocument();

      // Click 2: descending -> CASE-HIGH ($990) and CASE-MID ($500) on page 1
      fireEvent.click(amountSortBtn);
      expect(amountHeader).toHaveAttribute('aria-sort', 'descending');
      expect(screen.getByRole('button', { name: 'CASE-HIGH' })).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'CASE-LOW' })).not.toBeInTheDocument();

      // Deadline sort ascending -> CASE-HIGH (+12h) first
      const deadlineHeader = screen.getByRole('columnheader', { name: /Deadline/i });
      const deadlineSortBtn = within(deadlineHeader).getByRole('button', { name: /Deadline/i });
      fireEvent.click(deadlineSortBtn);
      expect(deadlineHeader).toHaveAttribute('aria-sort', 'ascending');
      expect(screen.getByRole('button', { name: 'CASE-HIGH' })).toBeInTheDocument();
    });

    it('shows loaded-cases sort hint in footer when server has more pages and steps j/k in sorted order', () => {
      const rows = INITIAL_DISPUTES.slice(0, 3);
      const { unmount } = render(
        <TriageQueueView
          tenantName="Issuer Alpha"
          tenantDisputes={rows}
          filteredDisputes={rows}
          selectedDispute={rows[0]}
          stateFilter="ALL"
          searchTerm=""
          evidenceCount={0}
          outboxCount={0}
          hasMoreServerRows={true}
          sortMode="amount-asc"
          onSearchChange={vi.fn()}
          onStateFilterChange={vi.fn()}
          onSelectCase={vi.fn()}
          onNavigateSection={vi.fn()}
        />,
      );
      expect(screen.getByText('Sorting loaded cases — scroll to load more')).toBeInTheDocument();
      unmount();

      render(<App />);
      const amountHeader = screen.getByRole('columnheader', { name: /Amount/i });
      fireEvent.click(within(amountHeader).getByRole('button', { name: /Amount/i }));

      // Sorted ascending by amount: NET-ALPHA-9044 ($299) -> NET-ALPHA-9042 ($485) -> NET-ALPHA-9045 ($640)
      expect(screen.getByText(/Selected Case: NET-ALPHA-9042/)).toBeInTheDocument();
      fireEvent.keyDown(document.body, { key: 'k' });
      expect(screen.getByText(/Selected Case: NET-ALPHA-9044/)).toBeInTheDocument();
      fireEvent.keyDown(document.body, { key: 'j' });
      expect(screen.getByText(/Selected Case: NET-ALPHA-9042/)).toBeInTheDocument();
      fireEvent.keyDown(document.body, { key: 'j' });
      expect(screen.getByText(/Selected Case: NET-ALPHA-9045/)).toBeInTheDocument();
    });
  });

  describe('P1 #6 — Reason-code evidence completeness checklist', () => {
    it('renders EvidenceChecklistCard in both EvidenceIdpView and PolicyRagAndAiView', () => {
      const dispute131 = makeDispute({ reasonCode: '13.1-MERCHANDISE-NOT-RECEIVED' });
      const docs = [makeEvidenceDoc('RECEIPT', dispute131.id)];

      const { unmount } = render(
        <EvidenceIdpView
          selectedDispute={dispute131}
          evidenceDocs={docs}
          onSubmitEvidence={vi.fn()}
        />,
      );
      expect(screen.getByText(/13\.1 Merchandise Not Received Checklist/i)).toBeInTheDocument();
      expect(screen.getByText(/1 \/ 2 Complete/i)).toBeInTheDocument();
      unmount();

      render(
        <PolicyRagAndAiView
          selectedDispute={dispute131}
          activeRecommendation={undefined}
          isAdvancingCase={false}
          analystFeedback={undefined}
          copilotMessages={[]}
          isCopilotStreaming={false}
          evidenceDocs={docs}
          onRunAgentTriage={vi.fn()}
          onAdvanceToAwaitingReview={vi.fn()}
          onSubmitHumanDecision={vi.fn()}
          onSendCopilotQuestion={vi.fn()}
        />,
      );
      expect(screen.getByText(/13\.1 Merchandise Not Received Checklist/i)).toBeInTheDocument();
      expect(screen.getByText(/1 \/ 2 Complete/i)).toBeInTheDocument();
    });
  });

  describe('P1 #9 — Theme persistence and keyboard shortcuts', () => {
    it('persists color theme selection to localStorage and syncs documentElement.dataset.theme', () => {
      render(<App />);

      const themeGroup = screen.getByRole('group', { name: 'Color Theme' });
      fireEvent.click(within(themeGroup).getByRole('button', { name: 'Dark' }));
      expect(document.documentElement.dataset.theme).toBe('dark');
      expect(window.localStorage.getItem('diq-theme-preference')).toBe('dark');

      fireEvent.click(within(themeGroup).getByRole('button', { name: 'Light' }));
      expect(document.documentElement.dataset.theme).toBe('light');
      expect(window.localStorage.getItem('diq-theme-preference')).toBe('light');

      fireEvent.click(within(themeGroup).getByRole('button', { name: 'System' }));
      expect(document.documentElement.dataset.theme).toBeUndefined();
      expect(window.localStorage.getItem('diq-theme-preference')).toBe('system');
    });

    it('supports / to focus queue search and j/k to navigate cases while ignoring inputs and modifiers', async () => {
      render(<App />);

      // On queue initially: NET-ALPHA-9042 is selected
      expect(screen.getByText(/Selected Case: NET-ALPHA-9042/)).toBeInTheDocument();

      // Press j -> selects next case NET-ALPHA-9043
      fireEvent.keyDown(document.body, { key: 'j' });
      expect(screen.getByText(/Selected Case: NET-ALPHA-9043/)).toBeInTheDocument();

      // Press k -> returns to NET-ALPHA-9042
      fireEvent.keyDown(document.body, { key: 'k' });
      expect(screen.getByText(/Selected Case: NET-ALPHA-9042/)).toBeInTheDocument();

      // Modifier key is ignored
      fireEvent.keyDown(document.body, { key: 'j', ctrlKey: true });
      expect(screen.getByText(/Selected Case: NET-ALPHA-9042/)).toBeInTheDocument();

      // Typing inside search input is ignored for j/k
      const searchInput = screen.getByLabelText('Search Queue');
      fireEvent.keyDown(searchInput, { key: 'j' });
      expect(screen.getByText(/Selected Case: NET-ALPHA-9042/)).toBeInTheDocument();

      // Navigate away to File Dispute, then press / -> switches to queue and focuses #queue-search
      fireEvent.click(screen.getByRole('button', { name: /File Dispute/i }));
      expect(screen.queryByLabelText('Search Queue')).not.toBeInTheDocument();

      fireEvent.keyDown(document.body, { key: '/' });
      const focusedSearch = await screen.findByLabelText('Search Queue');
      await waitFor(() => {
        expect(document.activeElement).toBe(focusedSearch);
      });
    });
  });

  describe('DIQ-460 — UI craft shell, mobile drawer, and semantic classes', () => {
    it('supports collapsible mobile drawer toggle, nav-first DOM order, and inline SVG lock icon in SidebarNav', () => {
      const onSelectSection = vi.fn();
      const { container } = render(
        <SidebarNav
          serviceName="DisputeIQ"
          activeSection="queue"
          activeSession={
            TENANT_SESSIONS[0] ?? {
              tenantId: '11111111-1111-1111-1111-111111111111',
              tenantName: 'Issuer Alpha',
              analystEmail: 'analyst.alpha@issuer-alpha.example',
              role: 'DISPUTE_ANALYST',
            }
          }
          tenantSessions={TENANT_SESSIONS}
          tenantDisputes={INITIAL_DISPUTES.slice(0, 2)}
          selectedDispute={INITIAL_DISPUTES[0]}
          backendMode="local-seed"
          sseStatus="local-only"
          livePushCount={0}
          evidenceCount={1}
          dlqCount={0}
          knowledgeCount={5}
          onSelectSection={onSelectSection}
          onSelectTenant={vi.fn()}
          onSelectCase={vi.fn()}
        />,
      );

      const toggleBtn = screen.getByRole('button', { name: /Toggle workspace navigation/i });
      expect(toggleBtn).toHaveAttribute('aria-expanded', 'false');
      const controlsId = toggleBtn.getAttribute('aria-controls');
      expect(controlsId).toBeTruthy();
      const sidebar = container.querySelector('aside.diq-sidebar');
      expect(sidebar).toHaveAttribute('data-drawer-open', 'false');

      fireEvent.click(toggleBtn);
      expect(toggleBtn).toHaveAttribute('aria-expanded', 'true');
      expect(sidebar).toHaveAttribute('data-drawer-open', 'true');

      // Clicking a navigation item closes the mobile drawer
      fireEvent.click(screen.getByRole('button', { name: /File Dispute/i }));
      expect(onSelectSection).toHaveBeenCalledWith('file-dispute');
      expect(toggleBtn).toHaveAttribute('aria-expanded', 'false');
      expect(sidebar).toHaveAttribute('data-drawer-open', 'false');

      // Primary Workspace Navigation appears BEFORE Tenant/Role/Theme/Case controls in DOM order
      const nav = screen.getByRole('navigation', { name: 'Primary Workspace Navigation' });
      const tenantSelect = screen.getByLabelText('Active Tenant');
      expect(
        Boolean(nav.compareDocumentPosition(tenantSelect) & Node.DOCUMENT_POSITION_FOLLOWING),
      ).toBe(true);

      // Lock indicator uses crisp inline SVG icon with aria-hidden="true", not emoji
      const statusBadge = screen.getByRole('status');
      expect(statusBadge.textContent).not.toContain('🔒');
      const lockSvg = statusBadge.querySelector('svg[aria-hidden="true"]');
      expect(lockSvg).not.toBeNull();
    });

    it('renders CaseLifecycleStepper with semantic classes and no inline rgba or hardcoded white styles', () => {
      const respondedCase = makeDispute({ state: 'RESPONDED' });
      const { container } = render(
        <CaseLifecycleStepper
          dispute={respondedCase}
          isAdvancing={false}
          canSettleOutcome={true}
          onAdvanceToAwaitingReview={vi.fn()}
          onTransitionState={vi.fn()}
        />,
      );

      const stepper = screen.getByRole('region', { name: 'Case Lifecycle Stepper' });
      expect(stepper).toHaveClass('diq-stepper');
      expect(screen.getByRole('button', { name: 'Mark WON' })).toHaveClass(
        'diq-btn',
        'diq-btn-sm',
        'diq-btn-success-outline',
      );
      expect(screen.getByRole('button', { name: 'Mark LOST' })).toHaveClass(
        'diq-btn',
        'diq-btn-sm',
        'diq-btn-danger-outline',
      );
      expect(screen.getByText('Current State: RESPONDED')).toHaveClass(
        'diq-pill',
        'diq-pill-accent',
      );
      expect(
        container.querySelector('.diq-stepper-stage[data-stage-state="active"]'),
      ).not.toBeNull();
      expect(container.innerHTML).not.toMatch(/rgba\(|#ffffff/i);
    });

    it('renders ViewErrorBoundary with semantic danger banner classes and no hardcoded error hex values', () => {
      const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
      function Boom(): never {
        throw new Error('Synthetic view crash');
      }

      const { container } = render(
        <ViewErrorBoundary resetKey="test">
          <Boom />
        </ViewErrorBoundary>,
      );

      const alert = screen.getByRole('alert');
      expect(alert).toHaveClass('diq-banner', 'diq-banner-danger');
      expect(screen.getByRole('button', { name: 'Retry View' })).toHaveClass(
        'diq-btn',
        'diq-btn-sm',
        'diq-btn-danger-outline',
      );
      expect(container.innerHTML).not.toMatch(/#991b1b|#b91c1c|rgba\(/i);
      consoleErrorSpy.mockRestore();
    });

    it('uses semantic success banner classes for transitionNotice in App', () => {
      render(<App />);

      fireEvent.click(screen.getByRole('button', { name: 'NET-ALPHA-9045' }));
      fireEvent.click(screen.getByRole('button', { name: /AI Triage & Copilot/i }));
      fireEvent.click(screen.getByRole('button', { name: 'Advance to Awaiting Review' }));

      const notice = screen.getByText(/Case NET-ALPHA-9045/i).closest('[aria-live="polite"]');
      expect(notice).toHaveClass('diq-banner', 'diq-banner-success');
      expect(notice?.outerHTML).not.toMatch(/rgba\(/i);
    });

    it('unsticks .diq-queue-footer and compacts .diq-kpi-grid to 2 columns below 960px', () => {
      const indexCss = indexCssModules['./index.css'] ?? '';
      const normalizedCss = indexCss.replace(/\r\n/g, '\n');
      expect(normalizedCss).toContain('@media (max-width: 959px)');
      const mobileBlockMatch = /@media \(max-width: 959px\) \{([\s\S]*?)\n\}/.exec(normalizedCss);
      expect(mobileBlockMatch).not.toBeNull();
      const mobileBlock = mobileBlockMatch?.[1] ?? '';

      expect(mobileBlock).toMatch(
        /\.diq-queue-footer\s*\{[^}]*position:\s*static;[^}]*box-shadow:\s*none;/,
      );
      expect(mobileBlock).toMatch(
        /\.diq-kpi-grid(?!-)[^{]*\{[^}]*grid-template-columns:\s*repeat\(2,\s*minmax\(0,\s*1fr\)\);/,
      );
    });
  });
});
