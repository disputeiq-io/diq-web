import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { App } from './App';
import { INITIAL_DISPUTES } from './data/seedDisputes';

function readBlobAsArrayBuffer(blob: Blob): Promise<ArrayBuffer> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (reader.result instanceof ArrayBuffer) {
        resolve(reader.result);
      } else {
        reject(new Error('Expected ArrayBuffer result'));
      }
    };
    reader.onerror = () => {
      reject(new Error('Failed to read blob'));
    };
    reader.readAsArrayBuffer(blob);
  });
}

async function readBlobAsText(blob: Blob): Promise<string> {
  const buf = await readBlobAsArrayBuffer(blob);
  return new TextDecoder('utf-8').decode(buf);
}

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

describe('Roadmap P1 & P2 workspace features (DIQ-444)', () => {
  beforeEach(() => {
    window.history.replaceState(null, '', '/');
    window.localStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  describe('P1 #5 — Bulk triage checkboxes, bulk transition, and audit export', () => {
    it('supports Select All Visible, per-row selection, local bulk advance, and CSV/JSON audit export', async () => {
      const createdBlobs: Blob[] = [];
      const createObjectUrlSpy = vi.fn((blob: Blob) => {
        createdBlobs.push(blob);
        return 'blob:mock-url';
      });
      const revokeObjectUrlSpy = vi.fn();
      vi.stubGlobal('URL', {
        ...URL,
        createObjectURL: createObjectUrlSpy,
        revokeObjectURL: revokeObjectUrlSpy,
      });
      vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);

      render(<App />);

      const advanceBtn = screen.getByRole('button', {
        name: 'Advance Selected to Awaiting Review',
      });
      expect(advanceBtn).toBeDisabled();
      expect(screen.getByText('0 selected')).toBeInTheDocument();

      // Select NET-ALPHA-9044 (currently AI_TRIAGE)
      const rowCheckbox = screen.getByRole('checkbox', { name: 'Select NET-ALPHA-9044' });
      fireEvent.click(rowCheckbox);
      expect(screen.getByText('1 selected')).toBeInTheDocument();
      expect(advanceBtn).not.toBeDisabled();

      // Export CSV & JSON for the selected row
      fireEvent.click(screen.getByRole('button', { name: 'Export CSV' }));
      fireEvent.click(screen.getByRole('button', { name: 'Export JSON' }));
      expect(createObjectUrlSpy).toHaveBeenCalledTimes(2);
      const firstBlob = createdBlobs[0];
      const secondBlob = createdBlobs[1];
      expect(firstBlob).toBeDefined();
      expect(secondBlob).toBeDefined();
      const csvText = firstBlob !== undefined ? await readBlobAsText(firstBlob) : '';
      const jsonText = secondBlob !== undefined ? await readBlobAsText(secondBlob) : '';
      expect(csvText).toContain('NET-ALPHA-9044');
      expect(csvText).not.toContain('NET-ALPHA-9042');
      expect(jsonText).toContain('"count": 1');
      expect(jsonText).toContain('NET-ALPHA-9044');

      // Advance NET-ALPHA-9044 to AWAITING_REVIEW locally
      fireEvent.click(advanceBtn);
      expect(screen.getByText(/Advanced 1 case\(s\) to AWAITING_REVIEW/i)).toBeInTheDocument();

      // Verify NET-ALPHA-9044 is now AWAITING_REVIEW
      fireEvent.click(screen.getByRole('button', { name: 'NET-ALPHA-9044' }));
      expect(screen.getByText('Current State: AWAITING_REVIEW')).toBeInTheDocument();

      // Select All Visible checks all visible rows
      const selectAll = screen.getByRole('checkbox', { name: 'Select all visible disputes' });
      fireEvent.click(selectAll);
      expect(screen.getByText('6 selected')).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: 'Clear Selection' }));
      expect(screen.getByText('0 selected')).toBeInTheDocument();
    });

    it('calls POST /api/v1/disputes/bulk-transition in gateway-live mode and handles UUID[] succeeded', async () => {
      const aiCase = INITIAL_DISPUTES[2];
      expect(aiCase).toBeDefined();
      const fetchMock = vi.fn<typeof fetch>((input, init) => {
        const url = resolveFetchUrl(input);
        if (url.startsWith('/api/v1/disputes?')) {
          return Promise.resolve(
            new Response(
              JSON.stringify({
                items: INITIAL_DISPUTES.slice(0, 3),
                nextCursor: null,
                hasMore: false,
                totalCount: 3,
              }),
              { status: 200, headers: { 'Content-Type': 'application/json' } },
            ),
          );
        }
        if (url === '/api/v1/disputes/bulk-transition' && init?.method === 'POST') {
          return Promise.resolve(
            new Response(
              JSON.stringify({
                succeeded: [aiCase?.id ?? ''],
                failed: [],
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
        expect(screen.getByText('Gateway API')).toBeInTheDocument();
      });

      fireEvent.click(screen.getByRole('checkbox', { name: 'Select NET-ALPHA-9044' }));
      fireEvent.click(screen.getByRole('button', { name: 'Advance Selected to Awaiting Review' }));

      await waitFor(() => {
        expect(screen.getByText(/Advanced 1 case\(s\) to AWAITING_REVIEW/i)).toBeInTheDocument();
      });

      const bulkCall = fetchMock.mock.calls.find(
        ([url]) => resolveFetchUrl(url) === '/api/v1/disputes/bulk-transition',
      );
      expect(bulkCall).toBeDefined();
      expect(bulkCall?.[1]?.body).toBe(
        JSON.stringify({
          caseIds: [aiCase?.id],
          targetState: 'AWAITING_REVIEW',
        }),
      );
    });
  });

  describe('P1 #7 — HITL feedback promotion, eval export, and reviewed cases eval toggle', () => {
    it('promotes an approved review to Policy Rulebook and executes HITL actions in Quality Lab offline', () => {
      const createObjectUrlSpy = vi.fn(() => 'blob:hitl-url');
      vi.stubGlobal('URL', {
        ...URL,
        createObjectURL: createObjectUrlSpy,
        revokeObjectURL: vi.fn(),
      });
      vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);

      render(<App />);

      // Open AI Triage on NET-ALPHA-9042 (AWAITING_REVIEW) and approve
      fireEvent.click(screen.getByRole('button', { name: /AI Triage & Copilot/i }));
      fireEvent.click(screen.getByRole('button', { name: 'Approve & Submit Representment' }));

      const promoteReviewBtn = screen.getByRole('button', {
        name: 'Promote Review to Rulebook',
      });
      fireEvent.click(promoteReviewBtn);
      expect(screen.getByRole('button', { name: 'Promoted to Rulebook' })).toBeDisabled();
      expect(screen.getByText(/Promoted scrubbed review to Policy Rulebook/i)).toBeInTheDocument();

      // Navigate to Quality & Resilience Lab
      fireEvent.click(screen.getByRole('button', { name: /Quality & Resilience Lab/i }));
      expect(screen.getByRole('heading', { name: 'HITL Feedback Candidates' })).toBeInTheDocument();

      // Export eval candidates
      fireEvent.click(screen.getByRole('button', { name: 'Export Eval Candidates' }));
      expect(createObjectUrlSpy).toHaveBeenCalledTimes(1);
      expect(
        screen.getAllByText(/Exported 1 scrubbed Golden Eval candidate\(s\)\./i).length,
      ).toBeGreaterThan(0);

      // Promote candidate in Quality Lab
      const promoteCandBtn = screen.getByRole('button', { name: 'Promote to Rulebook' });
      fireEvent.click(promoteCandBtn);
      expect(screen.getByRole('button', { name: 'Promoted' })).toBeDisabled();

      // Toggle "Include Reviewed Tenant Cases" and run evals
      const toggle = screen.getByLabelText('Include Reviewed Tenant Cases');
      fireEvent.click(toggle);
      fireEvent.click(screen.getByRole('button', { name: 'Run Golden AI Eval Suite' }));
      expect(screen.getByText('Cases: 7')).toBeInTheDocument();
      expect(screen.getByText(/^HITL-/)).toBeInTheDocument();
    });

    it('wires live HITL endpoints in gateway-live mode', async () => {
      vi.stubGlobal('URL', {
        ...URL,
        createObjectURL: vi.fn(() => 'blob:live-hitl'),
        revokeObjectURL: vi.fn(),
      });
      vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);

      const fetchMock = vi.fn<typeof fetch>((input) => {
        const url = resolveFetchUrl(input);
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
        if (url === '/api/v1/agent/feedback-candidates') {
          return Promise.resolve(
            new Response(
              JSON.stringify({
                items: [
                  {
                    reviewId: 'rev-live-1',
                    recommendationId: 'rec-live-1',
                    caseId: INITIAL_DISPUTES[0]?.id ?? 'c1',
                    reasonCode: '10.4-CARD-ABSENT-FRAUD',
                    action: 'EDITED_BY_ANALYST',
                    suggestedRuleCode: 'PLAYBOOK-HITL-LIVE01',
                    suggestedTitle: 'Live HITL Candidate',
                    scrubbedParagraph: 'Scrubbed telemetry verified on ****-****-****-1111.',
                    charDelta: 18,
                    submittedAt: '2026-12-08T10:00:00Z',
                  },
                ],
              }),
              { status: 200, headers: { 'Content-Type': 'application/json' } },
            ),
          );
        }
        if (url === '/api/v1/agent/evals/export-candidates') {
          return Promise.resolve(
            new Response(
              JSON.stringify({
                items: [
                  {
                    caseKey: 'HITL-LIVE-1',
                    reasonCode: '10.4-CARD-ABSENT-FRAUD',
                    expectedDecision: 'RECOMMEND_REPRESENTMENT',
                    expectedRuleCode: 'PLAYBOOK-HITL-LIVE01',
                    scrubbedDraft: 'Scrubbed telemetry verified.',
                    reviewerAction: 'EDITED_BY_ANALYST',
                  },
                ],
              }),
              { status: 200, headers: { 'Content-Type': 'application/json' } },
            ),
          );
        }
        if (url === '/api/v1/agent/evals/run') {
          return Promise.resolve(
            new Response(
              JSON.stringify({
                totalCases: 7,
                decisionAccuracy: 1,
                retrievalRecallAt5: 1,
                citationPrecision: 1,
                averageGroundedness: 1,
                passedGate: true,
                caseResults: [],
              }),
              { status: 200, headers: { 'Content-Type': 'application/json' } },
            ),
          );
        }
        if (url === '/api/v1/knowledge/sources') {
          return Promise.resolve(
            new Response(
              JSON.stringify({
                id: 'kc-live-1',
                tenantId: '11111111-1111-1111-1111-111111111111',
                ruleCode: 'PLAYBOOK-HITL-LIVE01',
                title: 'Live HITL Candidate',
                network: 'CARDNET_SYNTH',
                reasonCode: '10.4-CARD-ABSENT-FRAUD',
                sourceType: 'TENANT_PLAYBOOK',
                headingPath: 'Tenant Playbook > HITL',
                content: 'Scrubbed telemetry verified on ****-****-****-1111.',
              }),
              { status: 201, headers: { 'Content-Type': 'application/json' } },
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
        expect(screen.getByText('Gateway API')).toBeInTheDocument();
      });

      fireEvent.click(screen.getByRole('button', { name: /Quality & Resilience Lab/i }));
      expect(await screen.findByText('PLAYBOOK-HITL-LIVE01')).toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: 'Promote to Rulebook' }));
      await waitFor(() => {
        expect(
          fetchMock.mock.calls.some(([u]) => resolveFetchUrl(u) === '/api/v1/knowledge/sources'),
        ).toBe(true);
      });

      fireEvent.click(screen.getByRole('button', { name: 'Export Eval Candidates' }));
      await waitFor(() => {
        expect(
          fetchMock.mock.calls.some(
            ([u]) => resolveFetchUrl(u) === '/api/v1/agent/evals/export-candidates',
          ),
        ).toBe(true);
      });

      fireEvent.click(screen.getByLabelText('Include Reviewed Tenant Cases'));
      fireEvent.click(screen.getByRole('button', { name: 'Run Golden AI Eval Suite' }));
      await waitFor(() => {
        expect(screen.getByText('Cases: 7')).toBeInTheDocument();
      });
      const evalCall = fetchMock.mock.calls.find(
        ([u]) => resolveFetchUrl(u) === '/api/v1/agent/evals/run',
      );
      expect(evalCall?.[1]?.body).toBe(JSON.stringify({ includeReviewedCases: true }));
    });
  });

  describe('P1 #8 — Representment Packet Builder buttons in PolicyRagAndAiView', () => {
    it('downloads cardnet-packet-1.0 JSON and valid PDF 1.4 bytes without raw PANs', async () => {
      const createdBlobs: Blob[] = [];
      vi.stubGlobal('URL', {
        ...URL,
        createObjectURL: vi.fn((blob: Blob) => {
          createdBlobs.push(blob);
          return 'blob:packet-url';
        }),
        revokeObjectURL: vi.fn(),
      });
      vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);

      render(<App />);
      fireEvent.click(screen.getByRole('button', { name: /AI Triage & Copilot/i }));

      fireEvent.click(screen.getByRole('button', { name: 'Download Network JSON' }));
      fireEvent.click(screen.getByRole('button', { name: 'Download PDF Packet' }));

      expect(createdBlobs).toHaveLength(2);
      const jsonBlob = createdBlobs[0];
      const pdfBlob = createdBlobs[1];
      expect(jsonBlob).toBeDefined();
      expect(pdfBlob).toBeDefined();
      const networkJson = jsonBlob !== undefined ? await readBlobAsText(jsonBlob) : '';
      expect(networkJson).toContain('"schemaVersion": "cardnet-packet-1.0"');
      expect(networkJson).toContain('NET-ALPHA-9042');
      const forbiddenBrandPattern = new RegExp(['v' + 'isa', 'v' + 'rol'].join('|'), 'i');
      expect(networkJson).not.toMatch(forbiddenBrandPattern);

      const pdfBuffer =
        pdfBlob !== undefined ? await readBlobAsArrayBuffer(pdfBlob) : new ArrayBuffer(0);
      const pdfText = new TextDecoder('latin1').decode(pdfBuffer);
      expect(pdfText.startsWith('%PDF-1.4\n')).toBe(true);
      expect(pdfText.trimEnd().endsWith('%%EOF')).toBe(true);
      expect(pdfText).not.toMatch(forbiddenBrandPattern);
    });
  });

  describe('P1 #9 — Ctrl+Enter / Cmd+Enter submit shortcuts', () => {
    it('submits FileDisputeView on Ctrl+Enter and PolicyRagAndAiView draft review on Cmd+Enter', () => {
      render(<App />);

      fireEvent.click(screen.getByRole('button', { name: /File Dispute/i }));
      expect(screen.getByText(/Ctrl\+Enter/i)).toBeInTheDocument();

      fireEvent.change(screen.getByLabelText('External Reference'), {
        target: { value: 'NET-ALPHA-CTRL' },
      });
      fireEvent.change(screen.getByLabelText('Merchant Name'), {
        target: { value: 'Shortcut Cloud Co' },
      });
      const claimArea = screen.getByLabelText('Cardholder Claim');
      fireEvent.change(claimArea, {
        target: { value: 'Submitted via keyboard shortcut.' },
      });
      fireEvent.keyDown(claimArea, { key: 'Enter', ctrlKey: true });

      expect(screen.getByRole('button', { name: 'NET-ALPHA-CTRL' })).toBeInTheDocument();

      // Switch back to NET-ALPHA-9042 (AWAITING_REVIEW) and submit via Cmd+Enter in AI Triage
      fireEvent.click(screen.getByRole('button', { name: 'NET-ALPHA-9042' }));
      fireEvent.click(screen.getByRole('button', { name: /AI Triage & Copilot/i }));
      const draftEditor = screen.getByLabelText(
        /Grounded Representment Package \(Editable Before Approval\)/i,
      );
      fireEvent.keyDown(draftEditor, { key: 'Enter', metaKey: true });
      expect(screen.getByText('Current State: RESPONDED')).toBeInTheDocument();
    });
  });

  describe('P2 #11 — Analytics & Recovery Dashboard & unique role="status"', () => {
    it('navigates to /analytics, computes local KPIs/SLA/token budget, and preserves unique role="status"', () => {
      render(<App />);

      fireEvent.click(screen.getByRole('button', { name: /Analytics & Recovery/i }));
      expect(window.location.pathname).toBe('/analytics');
      expect(document.title).toBe('Analytics & Recovery · DisputeIQ');

      expect(
        screen.getByRole('heading', { name: /Analytics & Recovery — Issuer Alpha/i }),
      ).toBeInTheDocument();
      expect(screen.getByText('Win / Recovery Rate')).toBeInTheDocument();
      expect(screen.getByText('Recovered USD')).toBeInTheDocument();
      expect(screen.getByText('Open Exposure')).toBeInTheDocument();
      expect(screen.getByText('AI Groundedness')).toBeInTheDocument();
      expect(screen.getByText('Analyst Edit Rate')).toBeInTheDocument();
      expect(
        screen.getByRole('progressbar', { name: 'LLM Monthly Token Budget' }),
      ).toBeInTheDocument();
      expect(screen.getByText('SLA Urgency Summary')).toBeInTheDocument();
      expect(screen.getByText('State Breakdown')).toBeInTheDocument();

      // Strict check: unique role="status" ONLY on SidebarNav mTLS badge
      const statusElements = screen.getAllByRole('status');
      expect(statusElements).toHaveLength(1);
      expect(statusElements[0]).toHaveTextContent('Istio Ambient mTLS: STRICT');
    });

    it('hydrates live analytics and tenant quota when gateway endpoints respond', async () => {
      const fetchMock = vi.fn<typeof fetch>((input) => {
        const url = resolveFetchUrl(input);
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
        if (url === '/api/v1/disputes/analytics') {
          return Promise.resolve(
            new Response(
              JSON.stringify({
                totalCases: 12,
                openCases: 4,
                wonCases: 6,
                lostCases: 2,
                respondedCases: 1,
                acceptedLiabilityCases: 0,
                expiredCases: 0,
                recoveryRate: 0.75,
                recoveredAmountCents: 420000,
                openExposureAmountCents: 150000,
                totalAmountCents: 650000,
                overdueOpenCases: 1,
                dueWithin24hCases: 2,
                stateCounts: { WON: 6, LOST: 2, FILED: 2, AWAITING_REVIEW: 2 },
              }),
              { status: 200, headers: { 'Content-Type': 'application/json' } },
            ),
          );
        }
        if (url === '/api/v1/agent/analytics') {
          return Promise.resolve(
            new Response(
              JSON.stringify({
                totalRecommendations: 100,
                totalReviews: 20,
                acceptedAsIsCount: 14,
                editedByAnalystCount: 5,
                rejectedLiabilityCount: 1,
                analystEditRate: 0.25,
                averageGroundedness: 0.98,
                averageCitationPrecision: 1.0,
                averageConfidence: 0.93,
                estimatedTokensConsumed: 45000,
              }),
              { status: 200, headers: { 'Content-Type': 'application/json' } },
            ),
          );
        }
        if (url === '/api/v1/tenants/current') {
          return Promise.resolve(
            new Response(
              JSON.stringify({
                id: '11111111-1111-1111-1111-111111111111',
                slug: 'issuer-alpha',
                displayName: 'Issuer Alpha',
                plan: 'ENTERPRISE_PLUS',
                requestsPerMinute: 2400,
                monthlyTokenBudget: 2000000,
                active: true,
                createdAt: '2026-11-01T00:00:00Z',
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
        expect(screen.getByText('Gateway API')).toBeInTheDocument();
      });

      fireEvent.click(screen.getByRole('button', { name: /Analytics & Recovery/i }));
      expect(await screen.findByText('75.0%')).toBeInTheDocument();
      expect(screen.getByText('$4,200.00')).toBeInTheDocument();
      expect(screen.getByText('$1,500.00')).toBeInTheDocument();
      expect(screen.getByText('98.0%')).toBeInTheDocument();
      expect(screen.getByText('25.0%')).toBeInTheDocument();
      expect(screen.getByText('ENTERPRISE_PLUS')).toBeInTheDocument();
      expect(screen.getByText(/45,000 \/ 2,000,000 tokens/i)).toBeInTheDocument();

      const statusElements = screen.getAllByRole('status');
      expect(statusElements).toHaveLength(1);
    });
  });

  it('maintains unique role="status" across all workspace sections', () => {
    render(<App />);
    const navLabels = [
      /Triage Queue/i,
      /File Dispute/i,
      /Evidence IDP Lab/i,
      /Events & DLQ/i,
      /AI Triage & Copilot/i,
      /Analytics & Recovery/i,
      /Policy Rulebook/i,
      /Quality & Resilience Lab/i,
    ];
    for (const label of navLabels) {
      fireEvent.click(within(screen.getByRole('navigation')).getByRole('button', { name: label }));
      const statuses = screen.getAllByRole('status');
      expect(statuses).toHaveLength(1);
      expect(statuses[0]).toHaveTextContent('Istio Ambient mTLS: STRICT');
    }
  });
});
