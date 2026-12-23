import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type {
  AgentTriageResult,
  CopilotMessage,
  DisputeCase,
  EvidenceDocument,
} from '../types/dispute';
import { CaseCopilotPanel } from './CaseCopilotPanel';
import { EvidenceChecklistCard } from './EvidenceChecklistCard';
import { EvidenceIdpView } from './EvidenceIdpView';
import { FileDisputeView } from './FileDisputeView';
import { PolicyRagAndAiView } from './PolicyRagAndAiView';
import { TriageQueueView } from './TriageQueueView';

afterEach(() => {
  cleanup();
});

const SAMPLE_CASE: DisputeCase = {
  id: 'case-1',
  tenantId: 'tenant-1',
  externalReference: 'NET-TEST-1001',
  cardNetwork: 'CARDNET_SYNTH',
  reasonCode: '10.4-CARD-ABSENT-FRAUD',
  amountCents: 25000,
  currency: 'USD',
  merchantName: 'Acme Cloud Corp',
  cardholderClaim:
    'Cardholder reports an unauthorized recurring charge across multiple billing cycles after cancellation confirmation was received.',
  state: 'AI_TRIAGE',
  responseDeadline: '2026-12-30T00:00:00Z',
  createdAt: '2026-12-01T00:00:00Z',
};

const SAMPLE_EVIDENCE: EvidenceDocument = {
  id: 'ev-1',
  tenantId: 'tenant-1',
  caseId: 'case-1',
  documentType: 'RECEIPT',
  fileName: 'receipt.txt',
  objectKey: 'tenant-1/case-1/receipt.txt',
  redactedText: 'Order: ORD-1\nCard: ****-****-****-1111\nLongToken: ' + 'A'.repeat(120),
  extractedFields: { orderId: 'ORD-1' },
  maskedPanCount: 1,
  piiRedactedCount: 0,
  createdAt: '2026-12-02T00:00:00Z',
};

const SAMPLE_RECOMMENDATION: AgentTriageResult = {
  recommendationId: 'rec-1',
  tenantId: 'tenant-1',
  caseId: 'case-1',
  reasonCode: '10.4-CARD-ABSENT-FRAUD',
  decision: 'RECOMMEND_REPRESENTMENT',
  confidenceScore: 0.91,
  groundednessScore: 0.94,
  citationPrecision: 1.0,
  promptVersion: 'v1.4.0',
  evidenceGaps: [],
  representmentDraft: 'We contest this dispute based on authenticated device delivery evidence.',
  citations: [
    {
      ruleCode: 'RULE-10.4',
      title: 'Card-Absent Fraud Defense',
      snippet: 'AVS and device telemetry confirm cardholder authorization.',
    },
  ],
  stepTraces: [
    {
      node: 'retrieve_policy',
      status: 'COMPLETED',
      durationMs: 42,
      summary: 'Retrieved 1 governing rule citation.',
    },
  ],
  createdAt: '2026-12-02T00:05:00Z',
};

describe('WorkflowUiCraft', () => {
  describe('FileDisputeView', () => {
    it('renders live formatted USD preview beside Amount (cents), caps form width, and uses .diq-kbd & semantic danger', () => {
      const { container } = render(
        <FileDisputeView tenantName="Alpha Bank" onCreateDispute={vi.fn()} />,
      );

      const form = container.querySelector('form');
      expect(form).not.toBeNull();
      expect(form).toHaveClass('diq-form-max');

      expect(screen.getByText('$250.00 USD')).toBeInTheDocument();

      const amountInput = screen.getByLabelText('Amount (cents)');
      fireEvent.change(amountInput, { target: { value: '12345' } });
      expect(screen.getByText('$123.45 USD')).toBeInTheDocument();

      fireEvent.change(amountInput, { target: { value: '0' } });
      expect(screen.queryByText('$123.45 USD')).not.toBeInTheDocument();

      const kbds = container.querySelectorAll('kbd');
      expect(kbds.length).toBe(2);
      for (const kbd of kbds) {
        expect(kbd).toHaveClass('diq-kbd');
      }

      if (form !== null) {
        fireEvent.submit(form);
      }
      const alert = screen.getByRole('alert');
      expect(alert.getAttribute('style') ?? '').not.toContain('#b91c1c');
      expect(alert.getAttribute('style') ?? '').toContain('var(--diq-danger)');
    });
  });

  describe('EvidenceIdpView & EvidenceChecklistCard', () => {
    it('visually hides duplicate native #evidence-file-upload with .diq-sr-only while keeping it enabled and label-accessible', () => {
      const { container } = render(
        <EvidenceIdpView
          selectedDispute={SAMPLE_CASE}
          evidenceDocs={[SAMPLE_EVIDENCE]}
          onSubmitEvidence={vi.fn()}
        />,
      );

      const fileInput = screen.getByLabelText(/Upload Evidence File/i);
      expect(fileInput).toHaveAttribute('id', 'evidence-file-upload');
      expect(fileInput).toBeEnabled();
      expect(fileInput).toHaveClass('diq-sr-only');

      const dropzone = container.querySelector('button.diq-dropzone');
      expect(dropzone).toBeInTheDocument();
      expect(dropzone).toBeEnabled();

      const pre = container.querySelector('details pre');
      expect(pre).not.toBeNull();
      const preStyle = pre?.getAttribute('style') ?? '';
      expect(preStyle).toContain('overflow-x: auto');
      expect(preStyle).toContain('overflow-wrap: anywhere');
    });

    it('flattens checklist item nesting with hairline dividers instead of nested bordered cards', () => {
      const { container } = render(
        <EvidenceChecklistCard
          reasonCode={SAMPLE_CASE.reasonCode}
          evidenceDocs={[SAMPLE_EVIDENCE]}
        />,
      );

      const items = container.querySelectorAll('ul > li');
      expect(items.length).toBeGreaterThan(0);
      for (const li of items) {
        const style = li.getAttribute('style') ?? '';
        expect(style).not.toMatch(/border:\s*1px solid/i);
      }
    });
  });

  describe('TriageQueueView', () => {
    it('consolidates filter, search, bulk, and export controls into a single responsive .diq-toolbar and uses .diq-table', () => {
      const { container } = render(
        <TriageQueueView
          tenantName="Alpha Bank"
          tenantDisputes={[SAMPLE_CASE]}
          filteredDisputes={[SAMPLE_CASE]}
          selectedDispute={SAMPLE_CASE}
          stateFilter="ALL"
          searchTerm=""
          evidenceCount={1}
          outboxCount={2}
          onSearchChange={vi.fn()}
          onStateFilterChange={vi.fn()}
          onSelectCase={vi.fn()}
          onNavigateSection={vi.fn()}
        />,
      );

      const toolbar = screen.getByRole('toolbar', { name: 'Bulk Triage and Audit Export' });
      expect(toolbar).toHaveClass('diq-toolbar');
      expect(toolbar).toContainElement(screen.getByLabelText('Filter by Status'));
      expect(toolbar).toContainElement(screen.getByLabelText('Search Queue'));
      expect(toolbar).toContainElement(
        screen.getByRole('button', { name: 'Advance Selected to Awaiting Review' }),
      );
      expect(toolbar).toContainElement(screen.getByRole('button', { name: 'Export CSV' }));

      const table = container.querySelector('table');
      expect(table).toHaveClass('diq-table');
      const selectedRow = container.querySelector('tbody tr[data-selected="true"]');
      expect(selectedRow).toBeInTheDocument();

      const footer = container.querySelector('.diq-queue-footer');
      expect(footer).toBeInTheDocument();
      expect(container.querySelector('.diq-table-scroll')).toBeInTheDocument();
    });
  });

  describe('PolicyRagAndAiView & CaseCopilotPanel', () => {
    it('uses semantic classes with zero hardcoded hex/rgba in triage and copilot views', () => {
      const { container: triageContainer } = render(
        <PolicyRagAndAiView
          selectedDispute={SAMPLE_CASE}
          activeRecommendation={SAMPLE_RECOMMENDATION}
          isAdvancingCase={false}
          analystFeedback={undefined}
          copilotMessages={[]}
          isCopilotStreaming={false}
          evidenceDocs={[SAMPLE_EVIDENCE]}
          onRunAgentTriage={vi.fn()}
          onAdvanceToAwaitingReview={vi.fn()}
          onSubmitHumanDecision={vi.fn()}
          onSendCopilotQuestion={vi.fn()}
        />,
      );

      expect(triageContainer.querySelector('.diq-triage-layout')).toBeInTheDocument();
      expect(triageContainer.innerHTML).not.toMatch(/#(?:b45309|d97706|94a3b8|ffffff)/i);
      expect(triageContainer.innerHTML).not.toMatch(/rgba\(/i);

      const sampleMessages: readonly CopilotMessage[] = [
        {
          id: 'm1',
          role: 'analyst',
          content: 'What is missing?',
          citations: [],
          createdAt: '2026-12-02T00:06:00Z',
        },
        {
          id: 'm2',
          role: 'copilot',
          content: 'Delivery tracking is recommended.',
          citations: [{ ruleCode: 'RULE-10.4', title: 'Fraud', snippet: 'AVS' }],
          groundednessScore: 0.92,
          redactedTokensCount: 1,
          createdAt: '2026-12-02T00:06:02Z',
        },
      ];

      const { container: copilotContainer } = render(
        <CaseCopilotPanel
          selectedDispute={SAMPLE_CASE}
          messages={sampleMessages}
          isStreaming={false}
          onSendQuestion={vi.fn()}
        />,
      );

      const copilotInput = screen.getByLabelText('Ask Case Copilot');
      expect(copilotInput).toHaveAttribute('id', 'copilot-question-input');
      expect(copilotInput).toHaveClass('diq-input');
      expect(copilotContainer.innerHTML).not.toMatch(/#(?:b45309|d97706|94a3b8|ffffff)/i);
      expect(copilotContainer.innerHTML).not.toMatch(/rgba\(/i);
    });
  });
});
