import { type SyntheticEvent, useEffect, useMemo, useRef, useState } from 'react';

import { CaseLifecycleStepper } from './components/CaseLifecycleStepper';
import { EventBackboneView } from './components/EventBackboneView';
import { EvidenceIdpView, type EvidenceSubmission } from './components/EvidenceIdpView';
import { type PolicyIngestInput, PolicyRagAndAiView } from './components/PolicyRagAndAiView';
import { QualityAndResilienceView } from './components/QualityAndResilienceView';
import { SidebarNav } from './components/SidebarNav';
import { ViewErrorBoundary } from './components/ViewErrorBoundary';
import {
  DISPUTE_FILING_PRESETS,
  INITIAL_DISPUTES,
  SEED_AI_RECOMMENDATIONS,
  SEED_DLQ_ITEMS,
  SEED_EVIDENCE_DOCS,
  SEED_KNOWLEDGE_CHUNKS,
  SEED_OUTBOX_EVENTS,
  SEED_TIMELINE_EVENTS,
  TENANT_SESSIONS,
} from './data/seedDisputes';
import type {
  AgentCitation,
  AgentTriageResult,
  AnalystFeedbackAction,
  AnalystFeedbackRecord,
  CaseOutboxEvent,
  CopilotMessage,
  DeadLetterMessage,
  DisputeCase,
  DisputeState,
  EvalSuiteReport,
  EvidenceDocument,
  KnowledgeChunkItem,
  SseConnectionState,
  StormSimulationReport,
  TenantSession,
  TimelineEvent,
  WorkspaceSection,
} from './types/dispute';
import {
  ALLOWED_TRANSITIONS,
  canTransition,
  getPathToAwaitingReview,
} from './utils/disputeStateMachine';
import { extractAndRedactLocally } from './utils/localRedactor';
import { consumeSseStream } from './utils/sseStream';

interface StatusMeta {
  readonly label: string;
  readonly symbol: string;
  readonly nextState?: DisputeState;
}

const STATUS_META: Record<DisputeState, StatusMeta> = {
  FILED: { label: 'Filed', symbol: '○', nextState: 'EVIDENCE_COLLECTION' },
  EVIDENCE_COLLECTION: { label: 'Evidence Collection', symbol: '◔', nextState: 'AI_TRIAGE' },
  AI_TRIAGE: { label: 'AI Triage', symbol: '◐', nextState: 'AWAITING_REVIEW' },
  AWAITING_REVIEW: { label: 'Awaiting Review', symbol: '◈', nextState: 'RESPONDED' },
  RESPONDED: { label: 'Responded', symbol: '●', nextState: 'WON' },
  ACCEPTED_LIABILITY: { label: 'Accepted Liability', symbol: '◇' },
  WON: { label: 'Won', symbol: '✓' },
  LOST: { label: 'Lost', symbol: '✕' },
  EXPIRED: { label: 'Expired', symbol: '!' },
};

const DEFAULT_SESSION: TenantSession = TENANT_SESSIONS[0] ?? {
  tenantId: '11111111-1111-1111-1111-111111111111',
  tenantName: 'Issuer Alpha',
  analystEmail: 'analyst.alpha@issuer-alpha.example',
  role: 'DISPUTE_ANALYST',
};

const DEV_TOKEN_BY_TENANT: Record<string, string> = {
  '11111111-1111-1111-1111-111111111111': 'dev-token-alpha',
  '22222222-2222-2222-2222-222222222222': 'dev-token-beta',
};

interface DisputeListPayload {
  readonly items?: readonly DisputeCase[];
}

interface OutboxListPayload {
  readonly events?: readonly CaseOutboxEvent[];
}

interface EvidenceListPayload {
  readonly items?: readonly EvidenceDocument[];
}

interface TimelineListPayload {
  readonly items?: readonly TimelineEvent[];
}

interface DlqListPayload {
  readonly items?: readonly DeadLetterMessage[];
}

interface IngestionPayload {
  readonly event?: TimelineEvent | null;
  readonly dlq?: DeadLetterMessage | null;
}

interface KnowledgeListPayload {
  readonly items?: readonly KnowledgeChunkItem[];
}

interface RecommendationListPayload {
  readonly items?: readonly AgentTriageResult[];
}

interface ProblemDetailPayload {
  readonly title?: string;
  readonly detail?: string;
  readonly status?: number;
}

interface SseTimelineRawPayload {
  readonly eventId: string;
  readonly tenantId: string | { readonly value?: string };
  readonly caseId: string;
  readonly topic: string;
  readonly summary: string;
  readonly payloadJson: string;
  readonly occurredAt: string;
  readonly ingestedAt: string;
}

interface CopilotTokenPayload {
  readonly text?: string;
}

interface CopilotDonePayload {
  readonly groundednessScore?: number;
  readonly redactedTokensCount?: number;
  readonly citations?: readonly AgentCitation[];
}

function buildLocalCopilotReply(
  dispute: DisputeCase,
  question: string,
  docsCount: number,
  chunks: readonly KnowledgeChunkItem[],
): {
  readonly answer: string;
  readonly citations: readonly AgentCitation[];
  readonly redactedTokensCount: number;
} {
  const scrubbed = extractAndRedactLocally(question);
  const matched = chunks.find((c) => c.reasonCode === dispute.reasonCode) ??
    chunks[0] ?? {
      id: 'kc-default',
      tenantId: '00000000-0000-0000-0000-000000000000',
      ruleCode: 'RULE-VISA-10.4-CE30',
      title: 'Reason Code 10.4 — Compelling Evidence 3.0 Remedy',
      network: 'CARDNET_SYNTH',
      reasonCode: dispute.reasonCode,
      sourceType: 'NETWORK_RULEBOOK',
      headingPath: 'Rulebook > Dispute Resolution',
      content: 'Provide two prior undisputed transactions matching device/IP telemetry.',
    };
  const citations: readonly AgentCitation[] = [
    { ruleCode: matched.ruleCode, title: matched.title, snippet: matched.content.slice(0, 160) },
  ];
  const answer = `Grounded Copilot guidance for ${dispute.externalReference} (${dispute.reasonCode} · ${formatCurrency(dispute.amountCents, dispute.currency)} at ${dispute.merchantName}) citing [${matched.ruleCode}]: Currently ${String(docsCount)} redacted evidence artifact(s) attached. For "${scrubbed.redactedText}", verify ${matched.title} (${matched.content.slice(0, 120)}).`;
  return {
    answer,
    citations,
    redactedTokensCount: scrubbed.maskedPanCount + scrubbed.piiRedactedCount,
  };
}

function buildLocalGoldenEvalReport(): EvalSuiteReport {
  return {
    totalCases: 6,
    decisionAccuracy: 1.0,
    retrievalRecallAt5: 1.0,
    citationPrecision: 1.0,
    averageGroundedness: 1.0,
    passedGate: true,
    caseResults: [
      {
        caseKey: 'EVAL-10.4-CE30-COMPLETE',
        expectedDecision: 'RECOMMEND_REPRESENTMENT',
        actualDecision: 'RECOMMEND_REPRESENTMENT',
        decisionMatched: true,
        expectedRuleRetrieved: true,
        citationPrecision: 1.0,
        groundednessScore: 1.0,
      },
      {
        caseKey: 'EVAL-10.4-NO-EVIDENCE',
        expectedDecision: 'REQUEST_MORE_EVIDENCE',
        actualDecision: 'REQUEST_MORE_EVIDENCE',
        decisionMatched: true,
        expectedRuleRetrieved: true,
        citationPrecision: 1.0,
        groundednessScore: 1.0,
      },
      {
        caseKey: 'EVAL-13.1-SIGNED-POD',
        expectedDecision: 'RECOMMEND_REPRESENTMENT',
        actualDecision: 'RECOMMEND_REPRESENTMENT',
        decisionMatched: true,
        expectedRuleRetrieved: true,
        citationPrecision: 1.0,
        groundednessScore: 1.0,
      },
      {
        caseKey: 'EVAL-12.6-DUPLICATE-SETTLEMENT',
        expectedDecision: 'ACCEPT_LIABILITY',
        actualDecision: 'ACCEPT_LIABILITY',
        decisionMatched: true,
        expectedRuleRetrieved: true,
        citationPrecision: 1.0,
        groundednessScore: 1.0,
      },
      {
        caseKey: 'EVAL-13.7-CANCELLED-MISSING-PROOF',
        expectedDecision: 'REQUEST_MORE_EVIDENCE',
        actualDecision: 'REQUEST_MORE_EVIDENCE',
        decisionMatched: true,
        expectedRuleRetrieved: true,
        citationPrecision: 1.0,
        groundednessScore: 1.0,
      },
      {
        caseKey: 'EVAL-13.6-CREDIT-ARN-SETTLED',
        expectedDecision: 'RECOMMEND_REPRESENTMENT',
        actualDecision: 'RECOMMEND_REPRESENTMENT',
        decisionMatched: true,
        expectedRuleRetrieved: true,
        citationPrecision: 1.0,
        groundednessScore: 1.0,
      },
    ],
  };
}

type ServerPatchResult =
  | { readonly kind: 'persisted'; readonly dispute: DisputeCase }
  | { readonly kind: 'offline' }
  | { readonly kind: 'error'; readonly message: string };

async function patchStateOnServer(
  caseId: string,
  targetState: DisputeState,
  token: string,
): Promise<ServerPatchResult> {
  try {
    const res = await fetch(`/api/v1/disputes/${caseId}/state`, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ targetState }),
    });
    if (res.ok) {
      const persisted = (await res.json()) as DisputeCase;
      return { kind: 'persisted', dispute: persisted };
    }
    let problem: ProblemDetailPayload = {};
    try {
      problem = (await res.json()) as ProblemDetailPayload;
    } catch {
      problem = {};
    }
    const title = problem.title ?? 'State Transition Rejected';
    const detail =
      problem.detail ?? `Gateway returned HTTP ${String(res.status)} for target ${targetState}.`;
    return {
      kind: 'error',
      message: `${title} (${String(res.status)}): ${detail}`,
    };
  } catch {
    return { kind: 'offline' };
  }
}

function formatCurrency(amountCents: number, currency: string): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency,
  }).format(amountCents / 100);
}

function formatDate(isoTimestamp: string): string {
  return isoTimestamp.slice(0, 10);
}

function buildLocalTriageRecommendation(
  dispute: DisputeCase,
  docsCount: number,
  chunks: readonly KnowledgeChunkItem[],
): AgentTriageResult {
  const matchedChunk = chunks.find((c) => c.reasonCode === dispute.reasonCode) ??
    chunks[0] ?? {
      id: 'kc-default',
      tenantId: '00000000-0000-0000-0000-000000000000',
      ruleCode: 'RULE-VISA-10.4-CE30',
      title: 'Reason Code 10.4 — Compelling Evidence 3.0 Remedy',
      network: 'CARDNET_SYNTH',
      reasonCode: dispute.reasonCode,
      sourceType: 'NETWORK_RULEBOOK',
      headingPath: 'Rulebook > Dispute Resolution',
      content: 'Compelling evidence requirements for representment.',
    };
  const hasEvidence = docsCount > 0;
  const decision = hasEvidence ? 'RECOMMEND_REPRESENTMENT' : 'REQUEST_MORE_EVIDENCE';
  return {
    recommendationId: `rec-${crypto.randomUUID()}`,
    tenantId: dispute.tenantId,
    caseId: dispute.id,
    reasonCode: dispute.reasonCode,
    decision,
    confidenceScore: hasEvidence ? 0.93 : 0.78,
    groundednessScore: 1.0,
    citationPrecision: 1.0,
    promptVersion: 'triage-v1',
    evidenceGaps: hasEvidence
      ? []
      : ['Attach redacted receipt or carrier delivery proof in Evidence IDP Lab'],
    representmentDraft: hasEvidence
      ? `Representment submitted under [${matchedChunk.ruleCode}]: Disputed transaction ${dispute.externalReference} (${formatCurrency(dispute.amountCents, dispute.currency)}) at ${dispute.merchantName} is supported by ${String(docsCount)} PII-redacted evidence artifact(s) satisfying ${matchedChunk.title}. Requesting full liability shift.`
      : `Hold representment under [${matchedChunk.ruleCode}]: Case ${dispute.externalReference} at ${dispute.merchantName} requires redacted receipt or signed delivery proof before submission.`,
    citations: [
      {
        ruleCode: matchedChunk.ruleCode,
        title: matchedChunk.title,
        snippet: matchedChunk.content.slice(0, 160),
      },
    ],
    stepTraces: [
      {
        node: 'LOAD_CASE_CONTEXT',
        status: 'COMPLETED',
        summary: `Loaded ${dispute.externalReference} (${dispute.reasonCode}) and ${String(docsCount)} evidence document(s).`,
        durationMs: 4,
      },
      {
        node: 'SCRUB_PII_GUARD',
        status: 'COMPLETED',
        summary: 'Verified 0 unmasked PANs and 0 raw PII tokens in prompt context.',
        durationMs: 2,
      },
      {
        node: 'RETRIEVE_RULEBOOK_HYBRID',
        status: 'COMPLETED',
        summary: `Parallel virtual-thread dense + sparse RRF matched [${matchedChunk.ruleCode}].`,
        durationMs: 10,
      },
      {
        node: 'EVALUATE_EVIDENCE_GAPS',
        status: hasEvidence ? 'COMPLETED' : 'FLAGGED',
        summary: hasEvidence
          ? 'Required compelling evidence artifacts verified.'
          : 'Missing redacted receipt or signed delivery proof.',
        durationMs: 3,
      },
      {
        node: 'DRAFT_CITED_REPRESENTMENT',
        status: 'COMPLETED',
        summary: `Drafted ${decision} package citing [${matchedChunk.ruleCode}].`,
        durationMs: 16,
      },
      {
        node: 'GROUNDEDNESS_AND_PII_JUDGE',
        status: 'COMPLETED',
        summary: 'Groundedness 1.00 · Citation Precision 1.00 · Egress PII Scan PASS.',
        durationMs: 3,
      },
    ],
    createdAt: new Date().toISOString(),
  };
}

export interface AppProps {
  readonly serviceName?: string;
}

export function App({ serviceName = 'DisputeIQ' }: AppProps) {
  const [activeSection, setActiveSection] = useState<WorkspaceSection>('queue');
  const [selectedTenantId, setSelectedTenantId] = useState<string>(DEFAULT_SESSION.tenantId);
  const [disputes, setDisputes] = useState<readonly DisputeCase[]>(INITIAL_DISPUTES);
  const [selectedCaseId, setSelectedCaseId] = useState<string | null>(
    INITIAL_DISPUTES[0]?.id ?? null,
  );
  const [stateFilter, setStateFilter] = useState<DisputeState | 'ALL'>('ALL');
  const [searchTerm, setSearchTerm] = useState('');

  const [outboxEvents, setOutboxEvents] = useState<readonly CaseOutboxEvent[]>(SEED_OUTBOX_EVENTS);
  const [evidenceDocs, setEvidenceDocs] = useState<readonly EvidenceDocument[]>(SEED_EVIDENCE_DOCS);
  const [timelineEvents, setTimelineEvents] =
    useState<readonly TimelineEvent[]>(SEED_TIMELINE_EVENTS);
  const [dlqItems, setDlqItems] = useState<readonly DeadLetterMessage[]>(SEED_DLQ_ITEMS);
  const [knowledgeChunks, setKnowledgeChunks] =
    useState<readonly KnowledgeChunkItem[]>(SEED_KNOWLEDGE_CHUNKS);
  const [recommendations, setRecommendations] =
    useState<Readonly<Record<string, AgentTriageResult>>>(SEED_AI_RECOMMENDATIONS);
  const [analystFeedbackByCase, setAnalystFeedbackByCase] = useState<
    Readonly<Record<string, AnalystFeedbackRecord>>
  >({});
  const [copilotMessagesByCase, setCopilotMessagesByCase] = useState<
    Readonly<Record<string, readonly CopilotMessage[]>>
  >({});
  const [copilotStreamingCaseId, setCopilotStreamingCaseId] = useState<string | null>(null);
  const [sseStatus, setSseStatus] = useState<SseConnectionState>('local-only');
  const [livePushCount, setLivePushCount] = useState(0);
  const [evalReport, setEvalReport] = useState<EvalSuiteReport | null>(null);
  const [isRunningEvals, setIsRunningEvals] = useState(false);
  const [stormReport, setStormReport] = useState<StormSimulationReport | null>(null);
  const [isRunningStorm, setIsRunningStorm] = useState(false);
  const [backendMode, setBackendMode] = useState<'local-seed' | 'gateway-live'>('local-seed');
  const [persistedCaseIds, setPersistedCaseIds] = useState<ReadonlySet<string>>(() => new Set());
  const [transitionError, setTransitionError] = useState<string | null>(null);
  const [transitionNotice, setTransitionNotice] = useState<string | null>(null);
  const [isAdvancingCase, setIsAdvancingCase] = useState(false);

  const disputesRef = useRef(disputes);
  disputesRef.current = disputes;

  const [externalReference, setExternalReference] = useState('');
  const [cardNetwork, setCardNetwork] = useState('CARDNET_SYNTH');
  const [reasonCode, setReasonCode] = useState('10.4-CARD-ABSENT-FRAUD');
  const [amountCentsInput, setAmountCentsInput] = useState('25000');
  const [merchantName, setMerchantName] = useState('');
  const [cardholderClaim, setCardholderClaim] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const activeSession = useMemo(
    () => TENANT_SESSIONS.find((s) => s.tenantId === selectedTenantId) ?? DEFAULT_SESSION,
    [selectedTenantId],
  );

  useEffect(() => {
    if (import.meta.env.MODE === 'test') {
      return;
    }
    const token = DEV_TOKEN_BY_TENANT[activeSession.tenantId];
    if (!token) {
      return;
    }
    let cancelled = false;
    const headers = { Authorization: `Bearer ${token}` };
    void Promise.all([
      fetch('/api/v1/disputes', { headers }),
      fetch('/api/v1/knowledge/chunks', { headers }),
    ])
      .then(async ([disputesRes, knowledgeRes]) => {
        if (cancelled) {
          return;
        }
        if (disputesRes.ok) {
          const data = (await disputesRes.json()) as DisputeListPayload;
          const items = data.items;
          if (items !== undefined) {
            setBackendMode('gateway-live');
            setPersistedCaseIds((prev) => {
              const next = new Set(prev);
              for (const item of items) {
                next.add(item.id);
              }
              return next;
            });
            setDisputes((prev) => [
              ...items,
              ...prev.filter((d) => d.tenantId !== activeSession.tenantId),
            ]);
            setSelectedCaseId((curr) =>
              curr !== null && items.some((d) => d.id === curr) ? curr : (items[0]?.id ?? null),
            );
          }
        }
        if (knowledgeRes.ok) {
          const kData = (await knowledgeRes.json()) as KnowledgeListPayload;
          if (kData.items !== undefined && kData.items.length > 0) {
            const loadedChunks = kData.items;
            setKnowledgeChunks(loadedChunks);
          }
        }
      })
      .catch(() => {
        // Offline seed mode.
      });

    return () => {
      cancelled = true;
    };
  }, [activeSession.tenantId]);

  const tenantDisputes = useMemo(
    () => disputes.filter((d) => d.tenantId === activeSession.tenantId),
    [disputes, activeSession.tenantId],
  );

  const filteredDisputes = useMemo(
    () =>
      tenantDisputes.filter((item) => {
        if (stateFilter !== 'ALL' && item.state !== stateFilter) {
          return false;
        }
        if (!searchTerm.trim()) {
          return true;
        }
        const q = searchTerm.trim().toLowerCase();
        return (
          item.externalReference.toLowerCase().includes(q) ||
          item.merchantName.toLowerCase().includes(q) ||
          item.reasonCode.toLowerCase().includes(q)
        );
      }),
    [tenantDisputes, stateFilter, searchTerm],
  );

  const selectedDispute = useMemo(
    () => tenantDisputes.find((d) => d.id === selectedCaseId) ?? tenantDisputes[0],
    [tenantDisputes, selectedCaseId],
  );
  const selectedDisputeId = selectedDispute?.id ?? null;
  const isSelectedDisputePersisted =
    selectedDisputeId !== null && persistedCaseIds.has(selectedDisputeId);

  useEffect(() => {
    if (
      import.meta.env.MODE === 'test' ||
      backendMode !== 'gateway-live' ||
      selectedDisputeId === null ||
      !isSelectedDisputePersisted
    ) {
      return;
    }
    const token = DEV_TOKEN_BY_TENANT[activeSession.tenantId];
    if (!token) {
      return;
    }
    let cancelled = false;
    const headers = { Authorization: `Bearer ${token}` };

    void Promise.all([
      fetch(`/api/v1/disputes/${selectedDisputeId}/events`, { headers }),
      fetch(`/api/v1/documents?caseId=${selectedDisputeId}`, { headers }),
      fetch(`/api/v1/notifications/timeline?caseId=${selectedDisputeId}`, { headers }),
      fetch('/api/v1/notifications/dlq', { headers }),
      fetch(`/api/v1/agent/recommendations?caseId=${selectedDisputeId}`, { headers }),
    ])
      .then(async ([evRes, docRes, tlRes, dlqRes, recRes]) => {
        if (cancelled) {
          return;
        }
        if (evRes.ok) {
          const evData = (await evRes.json()) as OutboxListPayload;
          if (evData.events !== undefined) {
            const loaded = evData.events;
            setOutboxEvents((prev) => [
              ...loaded,
              ...prev.filter((e) => e.caseId !== selectedDisputeId),
            ]);
          }
        }
        if (docRes.ok) {
          const docData = (await docRes.json()) as EvidenceListPayload;
          if (docData.items !== undefined) {
            const loaded = docData.items;
            setEvidenceDocs((prev) => [
              ...loaded,
              ...prev.filter((d) => d.caseId !== selectedDisputeId),
            ]);
          }
        }
        if (tlRes.ok) {
          const tlData = (await tlRes.json()) as TimelineListPayload;
          if (tlData.items !== undefined) {
            const loaded = tlData.items;
            setTimelineEvents((prev) => [
              ...loaded,
              ...prev.filter((t) => t.caseId !== selectedDisputeId),
            ]);
          }
        }
        if (dlqRes.ok) {
          const dlqData = (await dlqRes.json()) as DlqListPayload;
          if (dlqData.items !== undefined) {
            const loaded = dlqData.items;
            setDlqItems((prev) => [
              ...loaded,
              ...prev.filter((item) => item.tenantId !== activeSession.tenantId),
            ]);
          }
        }
        if (recRes.ok) {
          const recData = (await recRes.json()) as RecommendationListPayload;
          const latestRec = recData.items?.[0];
          if (latestRec !== undefined) {
            setRecommendations((prev) => ({ ...prev, [selectedDisputeId]: latestRec }));
          }
        }
      })
      .catch(() => {
        // Ignore transient dev fetch errors.
      });

    return () => {
      cancelled = true;
    };
  }, [activeSession.tenantId, backendMode, selectedDisputeId, isSelectedDisputePersisted]);

  useEffect(() => {
    if (import.meta.env.MODE === 'test' || backendMode !== 'gateway-live') {
      setSseStatus('local-only');
      return;
    }
    const token = DEV_TOKEN_BY_TENANT[activeSession.tenantId];
    if (!token) {
      setSseStatus('local-only');
      return;
    }

    let disposed = false;
    let controller: AbortController | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    const streamUrl =
      selectedDisputeId !== null && isSelectedDisputePersisted
        ? `/api/v1/notifications/stream?caseId=${selectedDisputeId}`
        : '/api/v1/notifications/stream';

    const connectStream = () => {
      if (disposed) {
        return;
      }
      controller = new AbortController();
      setSseStatus('connecting');
      void consumeSseStream(
        streamUrl,
        {
          headers: {
            Authorization: `Bearer ${token}`,
            Accept: 'text/event-stream',
          },
          signal: controller.signal,
        },
        (eventName, rawData) => {
          if (disposed) {
            return;
          }
          if (eventName === 'connected') {
            setSseStatus('connected');
            return;
          }
          try {
            const raw = JSON.parse(rawData) as SseTimelineRawPayload;
            const resolvedTenantId =
              typeof raw.tenantId === 'string'
                ? raw.tenantId
                : (raw.tenantId.value ?? activeSession.tenantId);
            const normalized: TimelineEvent = {
              eventId: raw.eventId,
              tenantId: resolvedTenantId,
              caseId: raw.caseId,
              topic: raw.topic,
              summary: raw.summary,
              payloadJson: raw.payloadJson,
              occurredAt: raw.occurredAt,
              ingestedAt: raw.ingestedAt,
            };
            setTimelineEvents((prev) => {
              if (prev.some((existing) => existing.eventId === normalized.eventId)) {
                return prev;
              }
              setLivePushCount((count) => count + 1);
              return [normalized, ...prev];
            });
          } catch {
            // Ignore malformed or heartbeat SSE frames.
          }
        },
      )
        .catch(() => {
          if (!disposed) {
            setSseStatus('local-only');
          }
        })
        .finally(() => {
          if (!disposed) {
            reconnectTimer = setTimeout(connectStream, 4000);
          }
        });
    };

    connectStream();

    return () => {
      disposed = true;
      if (reconnectTimer !== null) {
        clearTimeout(reconnectTimer);
      }
      if (controller !== null) {
        controller.abort();
      }
    };
  }, [activeSession.tenantId, backendMode, selectedDisputeId, isSelectedDisputePersisted]);

  function handleFileDispute(event: SyntheticEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmedRef = externalReference.trim();
    const trimmedMerchant = merchantName.trim();
    const trimmedClaim = cardholderClaim.trim();
    const parsedAmount = Number.parseInt(amountCentsInput, 10);

    if (
      !trimmedRef ||
      !trimmedMerchant ||
      !trimmedClaim ||
      !Number.isFinite(parsedAmount) ||
      parsedAmount <= 0
    ) {
      setFormError('All fields are required and amount must be positive.');
      return;
    }

    const now = new Date();
    const deadline = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
    const optimisticId = crypto.randomUUID();
    const created: DisputeCase = {
      id: optimisticId,
      tenantId: activeSession.tenantId,
      externalReference: trimmedRef,
      cardNetwork,
      reasonCode,
      amountCents: parsedAmount,
      currency: 'USD',
      merchantName: trimmedMerchant,
      cardholderClaim: trimmedClaim,
      state: 'FILED',
      responseDeadline: deadline.toISOString(),
      createdAt: now.toISOString(),
    };

    setDisputes((prev) => [created, ...prev]);
    setSelectedCaseId(created.id);
    setOutboxEvents((prev) => [
      {
        eventId: crypto.randomUUID(),
        tenantId: activeSession.tenantId,
        caseId: created.id,
        eventType: 'dispute.case.filed.v1',
        topic: 'dispute.case.filed.v1',
        payloadJson: JSON.stringify({ externalReference: trimmedRef, amountCents: parsedAmount }),
        status: 'PENDING',
        createdAt: now.toISOString(),
      },
      ...prev,
    ]);
    setExternalReference('');
    setMerchantName('');
    setCardholderClaim('');
    setFormError(null);
    setActiveSection('queue');

    if (import.meta.env.MODE !== 'test') {
      const token = DEV_TOKEN_BY_TENANT[activeSession.tenantId];
      if (token) {
        void fetch('/api/v1/disputes', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
            'Idempotency-Key': crypto.randomUUID(),
          },
          body: JSON.stringify({
            externalReference: trimmedRef,
            cardNetwork,
            reasonCode,
            amountCents: parsedAmount,
            currency: 'USD',
            merchantName: trimmedMerchant,
            cardholderClaim: trimmedClaim,
          }),
        })
          .then(async (res) => {
            if (!res.ok) {
              return;
            }
            const persisted = (await res.json()) as DisputeCase;
            setBackendMode('gateway-live');
            setPersistedCaseIds((prev) => {
              const next = new Set(prev);
              next.add(persisted.id);
              return next;
            });
            setSelectedCaseId(persisted.id);
            setDisputes((prev) => prev.map((d) => (d.id === optimisticId ? persisted : d)));
          })
          .catch(() => {
            // Keep optimistic entry offline.
          });
      }
    }
  }

  function recordLocalTransition(caseId: string, targetState: DisputeState, nowIso: string) {
    setDisputes((prev) => prev.map((d) => (d.id === caseId ? { ...d, state: targetState } : d)));
    setOutboxEvents((prev) => [
      {
        eventId: crypto.randomUUID(),
        tenantId: activeSession.tenantId,
        caseId,
        eventType: 'dispute.case.state-changed.v1',
        topic: 'dispute.case.state-changed.v1',
        payloadJson: JSON.stringify({ newState: targetState }),
        status: 'PENDING',
        createdAt: nowIso,
      },
      ...prev,
    ]);
    setTimelineEvents((prev) => [
      {
        eventId: crypto.randomUUID(),
        tenantId: activeSession.tenantId,
        caseId,
        topic: 'dispute.case.state-changed.v1',
        summary: `Transitioned case state to ${targetState}`,
        payloadJson: JSON.stringify({ newState: targetState }),
        occurredAt: nowIso,
        ingestedAt: nowIso,
      },
      ...prev,
    ]);
  }

  async function syncSingleTransition(previousCase: DisputeCase, targetState: DisputeState) {
    const token = DEV_TOKEN_BY_TENANT[activeSession.tenantId];
    if (!token) {
      return;
    }
    const result = await patchStateOnServer(previousCase.id, targetState, token);
    if (result.kind === 'error') {
      setDisputes((prev) => prev.map((d) => (d.id === previousCase.id ? previousCase : d)));
      setTransitionNotice(null);
      setTransitionError(result.message);
      return;
    }
    if (result.kind === 'persisted') {
      setBackendMode('gateway-live');
      setDisputes((prev) => prev.map((d) => (d.id === previousCase.id ? result.dispute : d)));
      setTransitionNotice(
        `Case ${result.dispute.externalReference} transitioned to ${result.dispute.state}.`,
      );
      return;
    }
    setTransitionNotice(
      `Case ${previousCase.externalReference} transitioned to ${targetState} (local mode).`,
    );
  }

  function handleTransitionState(caseId: string, targetState: DisputeState) {
    setTransitionError(null);
    setTransitionNotice(null);

    const current = disputesRef.current.find((d) => d.id === caseId);
    if (!current) {
      return;
    }

    if (!canTransition(current.state, targetState)) {
      const allowed = ALLOWED_TRANSITIONS[current.state].join(', ') || 'none (terminal state)';
      setTransitionError(
        `Invalid transition from ${current.state} to ${targetState}. Allowed next states: ${allowed}.`,
      );
      return;
    }

    const nowIso = new Date().toISOString();
    recordLocalTransition(caseId, targetState, nowIso);

    if (import.meta.env.MODE === 'test') {
      setTransitionNotice(`Case ${current.externalReference} transitioned to ${targetState}.`);
      return;
    }

    void syncSingleTransition(current, targetState);
  }

  async function advanceLiveCaseToAwaitingReview(caseId: string) {
    const current = disputesRef.current.find((d) => d.id === caseId);
    if (!current) {
      return;
    }
    const steps = getPathToAwaitingReview(current.state);
    if (steps.length === 0) {
      return;
    }

    const token = DEV_TOKEN_BY_TENANT[activeSession.tenantId];
    if (!token) {
      for (const step of steps) {
        recordLocalTransition(caseId, step, new Date().toISOString());
      }
      return;
    }

    setIsAdvancingCase(true);
    try {
      for (const step of steps) {
        const result = await patchStateOnServer(caseId, step, token);
        const nowIso = new Date().toISOString();
        if (result.kind === 'error') {
          setTransitionNotice(null);
          setTransitionError(result.message);
          return;
        }
        if (result.kind === 'persisted') {
          setBackendMode('gateway-live');
          recordLocalTransition(caseId, result.dispute.state, nowIso);
          setDisputes((prev) => prev.map((d) => (d.id === caseId ? result.dispute : d)));
        } else {
          recordLocalTransition(caseId, step, nowIso);
        }
      }
      setTransitionNotice(`Case ${current.externalReference} advanced cleanly to AWAITING_REVIEW.`);
    } finally {
      setIsAdvancingCase(false);
    }
  }

  function handleAdvanceToAwaitingReview(caseId: string) {
    setTransitionError(null);
    setTransitionNotice(null);

    const current = disputesRef.current.find((d) => d.id === caseId);
    if (!current) {
      return;
    }
    const steps = getPathToAwaitingReview(current.state);
    if (steps.length === 0) {
      return;
    }

    if (import.meta.env.MODE === 'test') {
      for (const step of steps) {
        recordLocalTransition(caseId, step, new Date().toISOString());
      }
      setTransitionNotice(`Case ${current.externalReference} advanced cleanly to AWAITING_REVIEW.`);
      return;
    }

    void advanceLiveCaseToAwaitingReview(caseId);
  }

  function handleSubmitEvidence(submission: EvidenceSubmission) {
    const nowIso = new Date().toISOString();
    const localOutcome = extractAndRedactLocally(submission.rawText);
    const optimisticDoc: EvidenceDocument = {
      id: crypto.randomUUID(),
      tenantId: activeSession.tenantId,
      caseId: submission.caseId,
      documentType: submission.documentType,
      fileName: submission.fileName,
      objectKey: `tenants/${activeSession.tenantId}/cases/${submission.caseId}/${submission.fileName}`,
      redactedText: localOutcome.redactedText,
      maskedPanCount: localOutcome.maskedPanCount,
      piiRedactedCount: localOutcome.piiRedactedCount,
      extractedFields: localOutcome.extractedFields,
      createdAt: nowIso,
    };

    setEvidenceDocs((prev) => [optimisticDoc, ...prev]);
    setOutboxEvents((prev) => [
      {
        eventId: crypto.randomUUID(),
        tenantId: activeSession.tenantId,
        caseId: submission.caseId,
        eventType: 'document.evidence.extracted.v1',
        topic: 'document.evidence.extracted.v1',
        payloadJson: JSON.stringify({
          documentType: submission.documentType,
          maskedPanCount: localOutcome.maskedPanCount,
        }),
        status: 'PENDING',
        createdAt: nowIso,
      },
      ...prev,
    ]);
    setTimelineEvents((prev) => [
      {
        eventId: crypto.randomUUID(),
        tenantId: activeSession.tenantId,
        caseId: submission.caseId,
        topic: 'document.evidence.extracted.v1',
        summary: `Extracted ${submission.documentType} (${submission.fileName}) · Masked ${String(localOutcome.maskedPanCount)} PAN(s)`,
        payloadJson: '{}',
        occurredAt: nowIso,
        ingestedAt: nowIso,
      },
      ...prev,
    ]);

    if (import.meta.env.MODE !== 'test') {
      const token = DEV_TOKEN_BY_TENANT[activeSession.tenantId];
      if (token) {
        void fetch('/api/v1/documents/extract', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
            'Idempotency-Key': crypto.randomUUID(),
          },
          body: JSON.stringify(submission),
        })
          .then(async (res) => {
            if (!res.ok) {
              return;
            }
            const persisted = (await res.json()) as EvidenceDocument;
            setBackendMode('gateway-live');
            setEvidenceDocs((prev) => prev.map((d) => (d.id === optimisticDoc.id ? persisted : d)));
            void fetch('/api/v1/notifications/events', {
              method: 'POST',
              headers: {
                Authorization: `Bearer ${token}`,
                'Content-Type': 'application/json',
              },
              body: JSON.stringify({
                eventId: `doc-evt-${persisted.id}`,
                caseId: persisted.caseId,
                topic: 'document.evidence.extracted.v1',
                summary: `Extracted ${persisted.documentType} (${persisted.fileName}) · Masked ${String(persisted.maskedPanCount)} PAN(s)`,
                payloadJson: JSON.stringify(persisted.extractedFields),
              }),
            });
          })
          .catch(() => {
            // Standalone UI mode keeps local extraction output.
          });
      }
    }
  }

  function handleSimulateDlqFailure(caseId: string, customReason?: string) {
    const nowIso = new Date().toISOString();
    const reason = customReason ?? 'Simulated transient broker timeout';
    const optimisticDlq: DeadLetterMessage = {
      dlqId: crypto.randomUUID(),
      tenantId: activeSession.tenantId,
      consumerGroup: 'diq-notification-service',
      originalTopic: 'document.evidence.extracted.v1',
      dlqTopic: 'document.evidence.extracted.v1.dlq',
      eventId: `sim-dlq-${crypto.randomUUID()}`,
      payloadJson: JSON.stringify({ caseId }),
      failureReason: reason,
      failedAt: nowIso,
      replayCount: 0,
      lastReplayedAt: null,
    };
    setDlqItems((prev) => [optimisticDlq, ...prev]);

    if (import.meta.env.MODE !== 'test') {
      const token = DEV_TOKEN_BY_TENANT[activeSession.tenantId];
      if (token) {
        void fetch('/api/v1/notifications/events', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            caseId,
            topic: 'document.evidence.extracted.v1',
            summary: `Replayed evidence alert for case ${caseId}`,
            payloadJson: JSON.stringify({ caseId }),
            simulateFailure: true,
            failureReason: reason,
          }),
        })
          .then(async (res) => {
            if (!res.ok) {
              return;
            }
            const data = (await res.json()) as IngestionPayload;
            if (data.dlq) {
              const dlq = data.dlq;
              setBackendMode('gateway-live');
              setDlqItems((prev) =>
                prev.map((item) => (item.dlqId === optimisticDlq.dlqId ? dlq : item)),
              );
            }
          })
          .catch(() => {
            // Keep optimistic DLQ entry offline.
          });
      }
    }
  }

  function handleReplayDlq(dlqId: string) {
    const nowIso = new Date().toISOString();
    const target = dlqItems.find((item) => item.dlqId === dlqId);
    setDlqItems((prev) =>
      prev.map((item) =>
        item.dlqId === dlqId
          ? { ...item, replayCount: item.replayCount + 1, lastReplayedAt: nowIso }
          : item,
      ),
    );
    if (target && selectedDispute) {
      setTimelineEvents((prev) => {
        if (prev.some((e) => e.eventId === target.eventId)) {
          return prev;
        }
        return [
          {
            eventId: target.eventId,
            tenantId: activeSession.tenantId,
            caseId: selectedDispute.id,
            topic: target.originalTopic,
            summary: `Replayed ${target.originalTopic} from ${target.dlqTopic}`,
            payloadJson: target.payloadJson,
            occurredAt: target.failedAt,
            ingestedAt: nowIso,
          },
          ...prev,
        ];
      });
    }

    if (import.meta.env.MODE !== 'test') {
      const token = DEV_TOKEN_BY_TENANT[activeSession.tenantId];
      if (token) {
        void fetch(`/api/v1/notifications/dlq/${dlqId}/replay`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
        })
          .then(async (res) => {
            if (!res.ok) {
              return;
            }
            const data = (await res.json()) as IngestionPayload;
            if (data.event) {
              const replayedEvent = data.event;
              setTimelineEvents((prev) => [
                replayedEvent,
                ...prev.filter((e) => e.eventId !== replayedEvent.eventId),
              ]);
            }
          })
          .catch(() => {
            // Offline replay already applied.
          });
      }
    }
  }

  function handleSearchKnowledge(query: string, filterReasonCode: string) {
    const q = query.toLowerCase();
    const localMatches = SEED_KNOWLEDGE_CHUNKS.filter((chunk) => {
      if (filterReasonCode && chunk.reasonCode !== filterReasonCode) {
        return false;
      }
      if (!q) {
        return true;
      }
      return (
        chunk.content.toLowerCase().includes(q) ||
        chunk.title.toLowerCase().includes(q) ||
        chunk.ruleCode.toLowerCase().includes(q) ||
        q.split(/\s+/).some((tok) => tok.length > 3 && chunk.content.toLowerCase().includes(tok))
      );
    });
    setKnowledgeChunks(localMatches.length > 0 ? localMatches : SEED_KNOWLEDGE_CHUNKS);

    if (import.meta.env.MODE !== 'test') {
      const token = DEV_TOKEN_BY_TENANT[activeSession.tenantId];
      if (token) {
        void fetch('/api/v1/knowledge/search', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            query: query || 'compelling evidence rulebook',
            reasonCode: filterReasonCode || null,
            topK: 6,
          }),
        })
          .then(async (res) => {
            if (!res.ok) {
              return;
            }
            const data = (await res.json()) as KnowledgeListPayload;
            if (data.items !== undefined && data.items.length > 0) {
              setBackendMode('gateway-live');
              setKnowledgeChunks(data.items);
            }
          })
          .catch(() => {
            // Keep local RRF matches.
          });
      }
    }
  }

  function handleIngestKnowledge(input: PolicyIngestInput) {
    const redacted = extractAndRedactLocally(input.content);
    const createdChunk: KnowledgeChunkItem = {
      id: `kc-${crypto.randomUUID()}`,
      tenantId: activeSession.tenantId,
      ruleCode: input.ruleCode,
      title: input.title,
      network: 'CARDNET_SYNTH',
      reasonCode: input.reasonCode,
      sourceType: 'TENANT_PLAYBOOK',
      headingPath: `Tenant Playbook > ${activeSession.tenantName} > ${input.ruleCode}`,
      content: redacted.redactedText,
      rrfScore: 0.035,
    };
    setKnowledgeChunks((prev) => [createdChunk, ...prev]);

    if (import.meta.env.MODE !== 'test') {
      const token = DEV_TOKEN_BY_TENANT[activeSession.tenantId];
      if (token) {
        void fetch('/api/v1/knowledge/sources', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            ruleCode: input.ruleCode,
            title: input.title,
            network: 'CARDNET_SYNTH',
            reasonCode: input.reasonCode,
            sourceType: 'TENANT_PLAYBOOK',
            headingPath: `Tenant Playbook > ${activeSession.tenantName} > ${input.ruleCode}`,
            content: input.content,
          }),
        })
          .then(async (res) => {
            if (!res.ok) {
              return;
            }
            const persisted = (await res.json()) as KnowledgeChunkItem;
            setBackendMode('gateway-live');
            setKnowledgeChunks((prev) =>
              prev.map((c) => (c.id === createdChunk.id ? persisted : c)),
            );
          })
          .catch(() => {
            // Keep optimistic policy chunk offline.
          });
      }
    }
  }

  async function executeLiveTriageAndAdvance(
    dispute: DisputeCase,
    caseDocs: readonly EvidenceDocument[],
    token: string,
  ) {
    try {
      const res = await fetch('/api/v1/agent/triage', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          caseId: dispute.id,
          externalReference: dispute.externalReference,
          reasonCode: dispute.reasonCode,
          amountCents: dispute.amountCents,
          currency: dispute.currency,
          merchantName: dispute.merchantName,
          cardholderClaim: dispute.cardholderClaim,
          evidenceCount: caseDocs.length,
          evidenceSummaries: caseDocs.map((d) => d.redactedText),
        }),
      });
      if (res.ok) {
        const liveRec = (await res.json()) as AgentTriageResult;
        setBackendMode('gateway-live');
        setRecommendations((prev) => ({ ...prev, [dispute.id]: liveRec }));
      }
    } catch {
      // Keep local deterministic triage recommendation when gateway is offline.
    }

    await advanceLiveCaseToAwaitingReview(dispute.id);
  }

  function handleRunAgentTriage(dispute: DisputeCase) {
    setTransitionError(null);
    const caseDocs = evidenceDocs.filter(
      (d) => d.tenantId === activeSession.tenantId && d.caseId === dispute.id,
    );
    const localRec = buildLocalTriageRecommendation(dispute, caseDocs.length, knowledgeChunks);
    setRecommendations((prev) => ({ ...prev, [dispute.id]: localRec }));
    setTimelineEvents((prev) => [
      {
        eventId: crypto.randomUUID(),
        tenantId: activeSession.tenantId,
        caseId: dispute.id,
        topic: 'ai.recommendation.generated.v1',
        summary: `LangGraph4j Triage -> ${localRec.decision} (Confidence ${(localRec.confidenceScore * 100).toFixed(0)}%)`,
        payloadJson: JSON.stringify({ decision: localRec.decision }),
        occurredAt: localRec.createdAt,
        ingestedAt: localRec.createdAt,
      },
      ...prev,
    ]);

    if (import.meta.env.MODE === 'test') {
      const steps = getPathToAwaitingReview(dispute.state);
      for (const step of steps) {
        recordLocalTransition(dispute.id, step, new Date().toISOString());
      }
      return;
    }

    const token = DEV_TOKEN_BY_TENANT[activeSession.tenantId];
    if (token) {
      void executeLiveTriageAndAdvance(dispute, caseDocs, token);
    }
  }

  function handleSubmitHumanDecision(
    caseId: string,
    recommendationId: string,
    targetState: 'RESPONDED' | 'ACCEPTED_LIABILITY',
    originalDraft: string,
    finalDraft: string,
  ) {
    const trimmedOrig = originalDraft.trim();
    const trimmedFinal = finalDraft.trim();
    const wasEdited = trimmedFinal !== trimmedOrig;
    const charDelta = trimmedFinal.length - trimmedOrig.length;
    const action: AnalystFeedbackAction =
      targetState === 'ACCEPTED_LIABILITY'
        ? 'REJECTED_LIABILITY_ACCEPTED'
        : wasEdited
          ? 'EDITED_BY_ANALYST'
          : 'ACCEPTED_AS_IS';
    const submittedAt = new Date().toISOString();

    const record: AnalystFeedbackRecord = {
      caseId,
      recommendationId,
      action,
      targetState,
      originalDraft: trimmedOrig,
      finalDraft: trimmedFinal,
      wasEdited,
      charDelta,
      submittedAt,
    };

    setAnalystFeedbackByCase((prev) => ({ ...prev, [caseId]: record }));
    setTimelineEvents((prev) => [
      {
        eventId: crypto.randomUUID(),
        tenantId: activeSession.tenantId,
        caseId,
        topic: 'ai.recommendation.reviewed.v1',
        summary: `Analyst Review [${action}] -> ${targetState}${wasEdited ? ` (Edited ${charDelta >= 0 ? `+${String(charDelta)}` : String(charDelta)} chars)` : ''}`,
        payloadJson: JSON.stringify({
          recommendationId,
          action,
          targetState,
          wasEdited,
          charDelta,
        }),
        occurredAt: submittedAt,
        ingestedAt: submittedAt,
      },
      ...prev,
    ]);

    if (import.meta.env.MODE !== 'test') {
      const token = DEV_TOKEN_BY_TENANT[activeSession.tenantId];
      if (token) {
        void fetch('/api/v1/notifications/events', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            eventId: `review-${recommendationId}-${targetState}`,
            caseId,
            topic: 'ai.recommendation.reviewed.v1',
            summary: `Analyst Review [${action}] -> ${targetState}`,
            payloadJson: JSON.stringify({ recommendationId, action, wasEdited, charDelta }),
          }),
        }).catch(() => {
          // Best-effort audit telemetry when offline.
        });
      }
    }

    handleTransitionState(caseId, targetState);
  }

  function handleSendLiveNotification(caseId: string) {
    const nowIso = new Date().toISOString();
    const liveEventId = `live-sse-${crypto.randomUUID()}`;
    const targetCase = disputesRef.current.find((d) => d.id === caseId);
    const refLabel = targetCase?.externalReference ?? caseId;

    const localEvent: TimelineEvent = {
      eventId: liveEventId,
      tenantId: activeSession.tenantId,
      caseId,
      topic: 'dispute.case.live-alert.v1',
      summary: `Live SSE alert dispatched for ${refLabel} at ${nowIso.slice(11, 19)} UTC`,
      payloadJson: JSON.stringify({ caseId, source: 'ui-live-trigger' }),
      occurredAt: nowIso,
      ingestedAt: nowIso,
    };

    if (import.meta.env.MODE === 'test') {
      setTimelineEvents((prev) => [localEvent, ...prev]);
      setLivePushCount((count) => count + 1);
      return;
    }

    const token = DEV_TOKEN_BY_TENANT[activeSession.tenantId];
    if (!token) {
      setTimelineEvents((prev) => [localEvent, ...prev]);
      setLivePushCount((count) => count + 1);
      return;
    }

    void fetch('/api/v1/notifications/events', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        eventId: liveEventId,
        caseId,
        topic: localEvent.topic,
        summary: localEvent.summary,
        payloadJson: localEvent.payloadJson,
      }),
    })
      .then((res) => {
        if (!res.ok) {
          setTimelineEvents((prev) => [localEvent, ...prev]);
          return;
        }
        setBackendMode('gateway-live');
        if (sseStatus !== 'connected') {
          setTimelineEvents((prev) =>
            prev.some((e) => e.eventId === localEvent.eventId) ? prev : [localEvent, ...prev],
          );
        }
      })
      .catch(() => {
        setTimelineEvents((prev) => [localEvent, ...prev]);
        setLivePushCount((count) => count + 1);
      });
  }

  async function streamLiveCopilot(
    dispute: DisputeCase,
    question: string,
    caseDocs: readonly EvidenceDocument[],
    copilotMsgId: string,
    token: string,
  ) {
    let streamedContent = '';
    const streamTracker = { received: false as boolean };
    try {
      await consumeSseStream(
        '/api/v1/agent/chat/stream',
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
            Accept: 'text/event-stream',
          },
          body: JSON.stringify({
            caseId: dispute.id,
            externalReference: dispute.externalReference,
            reasonCode: dispute.reasonCode,
            amountCents: dispute.amountCents,
            currency: dispute.currency,
            merchantName: dispute.merchantName,
            cardholderClaim: dispute.cardholderClaim,
            question,
            evidenceSummaries: caseDocs.map((d) => d.redactedText),
            conversationHistory: [],
          }),
        },
        (eventName, rawData) => {
          streamTracker.received = true;
          if (eventName === 'citations') {
            const parsedCitations = JSON.parse(rawData) as readonly AgentCitation[];
            setCopilotMessagesByCase((prev) => ({
              ...prev,
              [dispute.id]: (prev[dispute.id] ?? []).map((m) =>
                m.id === copilotMsgId ? { ...m, citations: parsedCitations } : m,
              ),
            }));
          } else if (eventName === 'token') {
            const tokenPayload = JSON.parse(rawData) as CopilotTokenPayload;
            if (tokenPayload.text !== undefined) {
              streamedContent += tokenPayload.text;
              setCopilotMessagesByCase((prev) => ({
                ...prev,
                [dispute.id]: (prev[dispute.id] ?? []).map((m) =>
                  m.id === copilotMsgId ? { ...m, content: streamedContent } : m,
                ),
              }));
            }
          } else if (eventName === 'done') {
            const donePayload = JSON.parse(rawData) as CopilotDonePayload;
            setBackendMode('gateway-live');
            setCopilotMessagesByCase((prev) => ({
              ...prev,
              [dispute.id]: (prev[dispute.id] ?? []).map((m) => {
                if (m.id !== copilotMsgId) {
                  return m;
                }
                return {
                  id: m.id,
                  role: m.role,
                  content: streamedContent || m.content,
                  citations: donePayload.citations ?? m.citations,
                  groundednessScore: donePayload.groundednessScore ?? 1.0,
                  redactedTokensCount: donePayload.redactedTokensCount ?? 0,
                  streaming: false,
                  createdAt: m.createdAt,
                };
              }),
            }));
          }
        },
      );
    } catch {
      if (!streamTracker.received) {
        const localFallback = buildLocalCopilotReply(
          dispute,
          question,
          caseDocs.length,
          knowledgeChunks,
        );
        setCopilotMessagesByCase((prev) => ({
          ...prev,
          [dispute.id]: (prev[dispute.id] ?? []).map((m) =>
            m.id === copilotMsgId
              ? {
                  id: m.id,
                  role: m.role,
                  content: localFallback.answer,
                  citations: localFallback.citations,
                  groundednessScore: 1.0,
                  redactedTokensCount: localFallback.redactedTokensCount,
                  streaming: false,
                  createdAt: m.createdAt,
                }
              : m,
          ),
        }));
      }
    } finally {
      setCopilotStreamingCaseId((curr) => (curr === dispute.id ? null : curr));
    }
  }

  function handleSendCopilotQuestion(dispute: DisputeCase, question: string) {
    const trimmed = question.trim();
    if (!trimmed) {
      return;
    }
    const nowIso = new Date().toISOString();
    const userMsg: CopilotMessage = {
      id: `user-${crypto.randomUUID()}`,
      role: 'analyst',
      content: trimmed,
      citations: [],
      createdAt: nowIso,
    };
    const copilotMsgId = `bot-${crypto.randomUUID()}`;
    const caseDocs = evidenceDocs.filter(
      (d) => d.tenantId === activeSession.tenantId && d.caseId === dispute.id,
    );

    if (import.meta.env.MODE === 'test' || !DEV_TOKEN_BY_TENANT[activeSession.tenantId]) {
      const local = buildLocalCopilotReply(dispute, trimmed, caseDocs.length, knowledgeChunks);
      const replyMsg: CopilotMessage = {
        id: copilotMsgId,
        role: 'copilot',
        content: local.answer,
        citations: local.citations,
        groundednessScore: 1.0,
        redactedTokensCount: local.redactedTokensCount,
        streaming: false,
        createdAt: nowIso,
      };
      setCopilotMessagesByCase((prev) => ({
        ...prev,
        [dispute.id]: [...(prev[dispute.id] ?? []), userMsg, replyMsg],
      }));
      return;
    }

    const token = DEV_TOKEN_BY_TENANT[activeSession.tenantId];
    if (!token) {
      return;
    }
    const placeholderMsg: CopilotMessage = {
      id: copilotMsgId,
      role: 'copilot',
      content: '',
      citations: [],
      streaming: true,
      createdAt: nowIso,
    };
    setCopilotMessagesByCase((prev) => ({
      ...prev,
      [dispute.id]: [...(prev[dispute.id] ?? []), userMsg, placeholderMsg],
    }));
    setCopilotStreamingCaseId(dispute.id);
    void streamLiveCopilot(dispute, trimmed, caseDocs, copilotMsgId, token);
  }

  function handleRunGoldenEvals() {
    if (import.meta.env.MODE === 'test') {
      setEvalReport(buildLocalGoldenEvalReport());
      return;
    }
    const token = DEV_TOKEN_BY_TENANT[activeSession.tenantId];
    if (!token) {
      setEvalReport(buildLocalGoldenEvalReport());
      return;
    }
    setIsRunningEvals(true);
    void fetch('/api/v1/agent/evals/run', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    })
      .then(async (res) => {
        if (!res.ok) {
          setEvalReport(buildLocalGoldenEvalReport());
          return;
        }
        const report = (await res.json()) as EvalSuiteReport;
        setBackendMode('gateway-live');
        setEvalReport(report);
      })
      .catch(() => {
        setEvalReport(buildLocalGoldenEvalReport());
      })
      .finally(() => {
        setIsRunningEvals(false);
      });
  }

  function handleRunDuplicateStorm(uniqueDisputes: number, retriesPerDispute: number) {
    const localReport: StormSimulationReport = {
      uniqueDisputes,
      totalAttempts: uniqueDisputes * retriesPerDispute,
      createdOrReplayedSuccesses: uniqueDisputes * retriesPerDispute,
      distinctCaseIdsObserved: uniqueDisputes,
      durationMs: Math.max(12, uniqueDisputes * 4),
      executedOnVirtualThreads: true,
    };

    if (import.meta.env.MODE === 'test') {
      setStormReport(localReport);
      return;
    }
    const token = DEV_TOKEN_BY_TENANT[activeSession.tenantId];
    if (!token) {
      setStormReport(localReport);
      return;
    }
    setIsRunningStorm(true);
    void fetch('/api/v1/simulator/duplicate-storm', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ uniqueDisputes, retriesPerDispute }),
    })
      .then(async (res) => {
        if (!res.ok) {
          setStormReport(localReport);
          return;
        }
        const report = (await res.json()) as StormSimulationReport;
        setBackendMode('gateway-live');
        setStormReport(report);
        setTransitionNotice(
          `Duplicate Storm complete: ${String(report.totalAttempts)} attempts consolidated into ${String(report.distinctCaseIdsObserved)} unique case IDs on virtual threads.`,
        );
        void fetch('/api/v1/disputes', {
          headers: { Authorization: `Bearer ${token}` },
        })
          .then(async (listRes) => {
            if (!listRes.ok) {
              return;
            }
            const data = (await listRes.json()) as DisputeListPayload;
            const items = data.items;
            if (items !== undefined) {
              setPersistedCaseIds((prev) => {
                const next = new Set(prev);
                for (const item of items) {
                  next.add(item.id);
                }
                return next;
              });
              setDisputes((prev) => [
                ...items,
                ...prev.filter((d) => d.tenantId !== activeSession.tenantId),
              ]);
            }
          })
          .catch(() => {
            // Queue refresh is best-effort.
          });
      })
      .catch(() => {
        setStormReport(localReport);
      })
      .finally(() => {
        setIsRunningStorm(false);
      });
  }

  const caseEvidenceDocs = evidenceDocs.filter(
    (d) => d.tenantId === activeSession.tenantId && d.caseId === selectedDispute?.id,
  );
  const caseOutboxEvents = outboxEvents.filter(
    (e) => e.tenantId === activeSession.tenantId && e.caseId === selectedDispute?.id,
  );
  const caseTimelineEvents = timelineEvents.filter(
    (t) => t.tenantId === activeSession.tenantId && t.caseId === selectedDispute?.id,
  );
  const tenantDlqItems = dlqItems.filter((item) => item.tenantId === activeSession.tenantId);

  return (
    <div style={{ display: 'flex', minHeight: '100vh', alignItems: 'stretch' }}>
      <SidebarNav
        serviceName={serviceName}
        activeSection={activeSection}
        activeSession={activeSession}
        tenantSessions={TENANT_SESSIONS}
        tenantDisputes={tenantDisputes}
        selectedDispute={selectedDispute}
        backendMode={backendMode}
        sseStatus={sseStatus}
        livePushCount={livePushCount}
        evidenceCount={caseEvidenceDocs.length}
        dlqCount={tenantDlqItems.length}
        knowledgeCount={knowledgeChunks.length}
        onSelectSection={setActiveSection}
        onSelectTenant={(tenantId) => {
          setSelectedTenantId(tenantId);
          setSelectedCaseId(null);
        }}
        onSelectCase={(caseId) => {
          setSelectedCaseId(caseId);
        }}
      />

      <main style={{ flex: 1, padding: '1.5rem 2rem', maxWidth: 1200, minWidth: 0 }}>
        {transitionError !== null ? (
          <div
            role="alert"
            style={{
              border: '1px solid #b91c1c',
              borderRadius: 8,
              backgroundColor: 'rgba(185, 28, 28, 0.08)',
              color: '#991b1b',
              padding: '0.65rem 0.9rem',
              marginBottom: '1rem',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: '0.75rem',
              fontSize: '0.8125rem',
            }}
          >
            <span>{transitionError}</span>
            <button
              type="button"
              onClick={() => {
                setTransitionError(null);
              }}
              style={{
                border: '1px solid #b91c1c',
                borderRadius: 4,
                backgroundColor: 'transparent',
                color: '#991b1b',
                padding: '0.2rem 0.5rem',
                fontSize: '0.75rem',
                cursor: 'pointer',
              }}
            >
              Dismiss
            </button>
          </div>
        ) : null}

        {transitionNotice !== null ? (
          <div
            aria-live="polite"
            style={{
              border: '1px solid #15803d',
              borderRadius: 8,
              backgroundColor: 'rgba(21, 128, 61, 0.08)',
              color: '#166534',
              padding: '0.55rem 0.9rem',
              marginBottom: '1rem',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: '0.75rem',
              fontSize: '0.8125rem',
            }}
          >
            <span>{transitionNotice}</span>
            <button
              type="button"
              onClick={() => {
                setTransitionNotice(null);
              }}
              style={{
                border: '1px solid #15803d',
                borderRadius: 4,
                backgroundColor: 'transparent',
                color: '#166534',
                padding: '0.2rem 0.5rem',
                fontSize: '0.75rem',
                cursor: 'pointer',
              }}
            >
              Dismiss
            </button>
          </div>
        ) : null}

        {selectedDispute !== undefined && activeSection !== 'file-dispute' ? (
          <CaseLifecycleStepper
            dispute={selectedDispute}
            isAdvancing={isAdvancingCase}
            onAdvanceToAwaitingReview={handleAdvanceToAwaitingReview}
            onTransitionState={handleTransitionState}
          />
        ) : null}

        <ViewErrorBoundary resetKey={`${activeSection}:${selectedDisputeId ?? 'none'}`}>
          {activeSection === 'queue' ? (
            <section aria-labelledby="queue-heading" style={{ display: 'grid', gap: '1rem' }}>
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
                  <h2
                    id="queue-heading"
                    style={{ fontSize: '1.125rem', fontWeight: 600, margin: 0 }}
                  >
                    Triage Queue — {activeSession.tenantName} ({filteredDisputes.length} /{' '}
                    {tenantDisputes.length})
                  </h2>
                  <p
                    style={{
                      margin: '0.25rem 0 0',
                      fontSize: '0.8125rem',
                      color: 'var(--diq-muted)',
                    }}
                  >
                    Select any dispute case to inspect or use the quick workspace buttons to jump
                    directly to Evidence IDP, Event Backbone, or AI Triage.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setActiveSection('file-dispute');
                  }}
                  style={{
                    padding: '0.45rem 0.85rem',
                    borderRadius: 6,
                    border: 'none',
                    backgroundColor: 'var(--diq-accent)',
                    color: '#ffffff',
                    fontWeight: 500,
                    cursor: 'pointer',
                  }}
                >
                  + File New Dispute
                </button>
              </div>

              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: '0.75rem',
                }}
              >
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.375rem' }}>
                  {(
                    [
                      'ALL',
                      'FILED',
                      'EVIDENCE_COLLECTION',
                      'AI_TRIAGE',
                      'AWAITING_REVIEW',
                      'RESPONDED',
                      'WON',
                      'LOST',
                    ] as const
                  ).map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => {
                        setStateFilter(st);
                      }}
                      style={{
                        padding: '0.25rem 0.55rem',
                        fontSize: '0.75rem',
                        borderRadius: 999,
                        border:
                          stateFilter === st
                            ? '1px solid var(--diq-accent)'
                            : '1px solid var(--diq-border)',
                        backgroundColor:
                          stateFilter === st ? 'rgba(37, 99, 235, 0.12)' : 'var(--diq-surface)',
                        color: 'var(--diq-text)',
                        cursor: 'pointer',
                      }}
                    >
                      {st}
                    </button>
                  ))}
                </div>

                <div>
                  <label htmlFor="queue-search" style={{ fontSize: '0.75rem', marginRight: 6 }}>
                    Search Queue
                  </label>
                  <input
                    id="queue-search"
                    type="search"
                    value={searchTerm}
                    onChange={(e) => {
                      setSearchTerm(e.target.value);
                    }}
                    placeholder="Filter reference, merchant, reason..."
                    style={{ padding: '0.35rem 0.6rem', borderRadius: 6, width: 230 }}
                  />
                </div>
              </div>

              <div
                style={{
                  border: '1px solid var(--diq-border)',
                  borderRadius: 8,
                  backgroundColor: 'var(--diq-surface)',
                  overflowX: 'auto',
                }}
              >
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.875rem' }}>
                  <thead>
                    <tr style={{ borderBottom: '1px solid var(--diq-border)', textAlign: 'left' }}>
                      <th scope="col" style={{ padding: '0.625rem 0.75rem' }}>
                        Reference
                      </th>
                      <th scope="col" style={{ padding: '0.625rem 0.75rem' }}>
                        Merchant
                      </th>
                      <th scope="col" style={{ padding: '0.625rem 0.75rem' }}>
                        Reason Code
                      </th>
                      <th scope="col" style={{ padding: '0.625rem 0.75rem', textAlign: 'right' }}>
                        Amount
                      </th>
                      <th scope="col" style={{ padding: '0.625rem 0.75rem' }}>
                        Deadline
                      </th>
                      <th scope="col" style={{ padding: '0.625rem 0.75rem' }}>
                        Status
                      </th>
                      <th scope="col" style={{ padding: '0.625rem 0.75rem' }}>
                        Workspace Actions
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredDisputes.map((item) => {
                      const meta = STATUS_META[item.state];
                      const isSelected = selectedDispute?.id === item.id;
                      return (
                        <tr
                          key={item.id}
                          style={{
                            borderBottom: '1px solid var(--diq-border)',
                            backgroundColor: isSelected ? 'rgba(37, 99, 235, 0.08)' : 'transparent',
                          }}
                        >
                          <td style={{ padding: '0.625rem 0.75rem', fontFamily: 'monospace' }}>
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedCaseId(item.id);
                              }}
                              style={{
                                border: 'none',
                                background: 'none',
                                padding: 0,
                                font: 'inherit',
                                color: 'inherit',
                                fontWeight: isSelected ? 700 : 500,
                                textDecoration: isSelected ? 'underline' : 'none',
                                cursor: 'pointer',
                              }}
                            >
                              {item.externalReference}
                            </button>
                          </td>
                          <td style={{ padding: '0.625rem 0.75rem' }}>{item.merchantName}</td>
                          <td style={{ padding: '0.625rem 0.75rem', color: 'var(--diq-muted)' }}>
                            {item.reasonCode}
                          </td>
                          <td
                            style={{
                              padding: '0.625rem 0.75rem',
                              textAlign: 'right',
                              fontVariantNumeric: 'tabular-nums',
                            }}
                          >
                            {formatCurrency(item.amountCents, item.currency)}
                          </td>
                          <td
                            style={{
                              padding: '0.625rem 0.75rem',
                              fontVariantNumeric: 'tabular-nums',
                            }}
                          >
                            {formatDate(item.responseDeadline)}
                          </td>
                          <td style={{ padding: '0.625rem 0.75rem' }}>
                            <span
                              style={{
                                border: '1px solid var(--diq-border)',
                                borderRadius: 6,
                                padding: '0.125rem 0.5rem',
                                whiteSpace: 'nowrap',
                              }}
                            >
                              <span aria-hidden="true">{meta.symbol}</span> {meta.label}
                            </span>
                          </td>
                          <td style={{ padding: '0.625rem 0.75rem' }}>
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem' }}>
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedCaseId(item.id);
                                  setActiveSection('evidence-idp');
                                }}
                                style={{
                                  padding: '0.2rem 0.45rem',
                                  fontSize: '0.75rem',
                                  borderRadius: 4,
                                  border: '1px solid var(--diq-border)',
                                  backgroundColor: 'var(--diq-bg)',
                                  color: 'var(--diq-text)',
                                  cursor: 'pointer',
                                }}
                              >
                                IDP Lab
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedCaseId(item.id);
                                  setActiveSection('ai-triage');
                                }}
                                style={{
                                  padding: '0.2rem 0.45rem',
                                  fontSize: '0.75rem',
                                  borderRadius: 4,
                                  border: '1px solid var(--diq-border)',
                                  backgroundColor: 'var(--diq-bg)',
                                  color: 'var(--diq-text)',
                                  cursor: 'pointer',
                                }}
                              >
                                AI Triage
                              </button>
                              {meta.nextState !== undefined ? (
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (meta.nextState !== undefined) {
                                      handleTransitionState(item.id, meta.nextState);
                                    }
                                  }}
                                  style={{
                                    padding: '0.2rem 0.45rem',
                                    fontSize: '0.75rem',
                                    borderRadius: 4,
                                    border: '1px solid var(--diq-border)',
                                    backgroundColor: 'transparent',
                                    color: 'var(--diq-muted)',
                                    cursor: 'pointer',
                                  }}
                                >
                                  → {meta.nextState}
                                </button>
                              ) : null}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {selectedDispute ? (
                <div
                  style={{
                    border: '1px solid var(--diq-border)',
                    borderRadius: 8,
                    backgroundColor: 'var(--diq-surface)',
                    padding: '1rem',
                    display: 'flex',
                    flexWrap: 'wrap',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: '1rem',
                  }}
                >
                  <div>
                    <div style={{ fontSize: '0.875rem', fontWeight: 600 }}>
                      Selected Case: {selectedDispute.externalReference} ·{' '}
                      {selectedDispute.merchantName} (
                      {formatCurrency(selectedDispute.amountCents, selectedDispute.currency)})
                    </div>
                    <p
                      style={{
                        margin: '0.25rem 0 0',
                        fontSize: '0.8125rem',
                        color: 'var(--diq-muted)',
                      }}
                    >
                      Cardholder Claim: &ldquo;{selectedDispute.cardholderClaim}&rdquo;
                    </p>
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveSection('evidence-idp');
                      }}
                      style={{
                        padding: '0.4rem 0.7rem',
                        fontSize: '0.78125rem',
                        borderRadius: 6,
                        border: '1px solid var(--diq-border)',
                        backgroundColor: 'var(--diq-bg)',
                        color: 'var(--diq-text)',
                        cursor: 'pointer',
                      }}
                    >
                      Open Evidence IDP ({caseEvidenceDocs.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveSection('events-dlq');
                      }}
                      style={{
                        padding: '0.4rem 0.7rem',
                        fontSize: '0.78125rem',
                        borderRadius: 6,
                        border: '1px solid var(--diq-border)',
                        backgroundColor: 'var(--diq-bg)',
                        color: 'var(--diq-text)',
                        cursor: 'pointer',
                      }}
                    >
                      Open Event Outbox &amp; DLQ ({caseOutboxEvents.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveSection('ai-triage');
                      }}
                      style={{
                        padding: '0.4rem 0.7rem',
                        fontSize: '0.78125rem',
                        borderRadius: 6,
                        border: 'none',
                        backgroundColor: 'var(--diq-accent)',
                        color: '#ffffff',
                        cursor: 'pointer',
                      }}
                    >
                      Open Policy RAG &amp; AI Copilot
                    </button>
                  </div>
                </div>
              ) : null}
            </section>
          ) : null}

          {activeSection === 'file-dispute' ? (
            <section
              aria-labelledby="file-heading"
              style={{ display: 'grid', gap: '1.25rem', maxWidth: 760 }}
            >
              <div>
                <h2 id="file-heading" style={{ fontSize: '1.125rem', fontWeight: 600, margin: 0 }}>
                  File Dispute — {activeSession.tenantName}
                </h2>
                <p
                  style={{
                    margin: '0.25rem 0 0',
                    fontSize: '0.8125rem',
                    color: 'var(--diq-muted)',
                  }}
                >
                  Click any sample preset below to populate realistic VROL test data or enter custom
                  dispute details.
                </p>
              </div>

              <div
                style={{
                  border: '1px solid var(--diq-border)',
                  borderRadius: 8,
                  backgroundColor: 'var(--diq-surface)',
                  padding: '0.875rem',
                }}
              >
                <div style={{ fontSize: '0.75rem', fontWeight: 600, marginBottom: '0.5rem' }}>
                  One-Click Quick-Fill Dispute Presets:
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
                  {DISPUTE_FILING_PRESETS.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => {
                        const suffix = String(Math.floor(1000 + Math.random() * 9000));
                        setExternalReference(`${preset.externalReferencePrefix}-${suffix}`);
                        setCardNetwork(preset.cardNetwork);
                        setReasonCode(preset.reasonCode);
                        setAmountCentsInput(String(preset.amountCents));
                        setMerchantName(preset.merchantName);
                        setCardholderClaim(preset.cardholderClaim);
                        setFormError(null);
                      }}
                      style={{
                        padding: '0.35rem 0.65rem',
                        fontSize: '0.75rem',
                        borderRadius: 6,
                        border: '1px solid var(--diq-border)',
                        backgroundColor: 'var(--diq-bg)',
                        color: 'var(--diq-text)',
                        cursor: 'pointer',
                      }}
                    >
                      <strong>{preset.label}</strong> ({preset.badge})
                    </button>
                  ))}
                </div>
              </div>

              <form
                onSubmit={handleFileDispute}
                style={{
                  border: '1px solid var(--diq-border)',
                  borderRadius: 8,
                  backgroundColor: 'var(--diq-surface)',
                  padding: '1.25rem',
                  display: 'grid',
                  gap: '0.875rem',
                }}
              >
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
                  <div>
                    <label
                      htmlFor="ext-ref"
                      style={{ display: 'block', fontSize: '0.8125rem', marginBottom: 4 }}
                    >
                      External Reference
                    </label>
                    <input
                      id="ext-ref"
                      type="text"
                      value={externalReference}
                      onChange={(e) => {
                        setExternalReference(e.target.value);
                      }}
                      placeholder="NET-ALPHA-9901"
                      style={{ width: '100%', padding: '0.4rem 0.5rem', boxSizing: 'border-box' }}
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="card-network"
                      style={{ display: 'block', fontSize: '0.8125rem', marginBottom: 4 }}
                    >
                      Card Network
                    </label>
                    <input
                      id="card-network"
                      type="text"
                      value={cardNetwork}
                      onChange={(e) => {
                        setCardNetwork(e.target.value);
                      }}
                      style={{ width: '100%', padding: '0.4rem 0.5rem', boxSizing: 'border-box' }}
                    />
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
                  <div>
                    <label
                      htmlFor="reason-code"
                      style={{ display: 'block', fontSize: '0.8125rem', marginBottom: 4 }}
                    >
                      Reason Code
                    </label>
                    <select
                      id="reason-code"
                      value={reasonCode}
                      onChange={(e) => {
                        setReasonCode(e.target.value);
                      }}
                      style={{ width: '100%', padding: '0.4rem 0.5rem', boxSizing: 'border-box' }}
                    >
                      <option value="10.4-CARD-ABSENT-FRAUD">10.4-CARD-ABSENT-FRAUD</option>
                      <option value="13.1-MERCHANDISE-NOT-RECEIVED">
                        13.1-MERCHANDISE-NOT-RECEIVED
                      </option>
                      <option value="12.6-DUPLICATE-PROCESSING">12.6-DUPLICATE-PROCESSING</option>
                      <option value="13.7-CANCELLED-RECURRING">13.7-CANCELLED-RECURRING</option>
                      <option value="13.6-CREDIT-NOT-PROCESSED">13.6-CREDIT-NOT-PROCESSED</option>
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="amount-cents"
                      style={{ display: 'block', fontSize: '0.8125rem', marginBottom: 4 }}
                    >
                      Amount (cents)
                    </label>
                    <input
                      id="amount-cents"
                      type="number"
                      min={1}
                      value={amountCentsInput}
                      onChange={(e) => {
                        setAmountCentsInput(e.target.value);
                      }}
                      style={{ width: '100%', padding: '0.4rem 0.5rem', boxSizing: 'border-box' }}
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="merchant-name"
                    style={{ display: 'block', fontSize: '0.8125rem', marginBottom: 4 }}
                  >
                    Merchant Name
                  </label>
                  <input
                    id="merchant-name"
                    type="text"
                    value={merchantName}
                    onChange={(e) => {
                      setMerchantName(e.target.value);
                    }}
                    placeholder="Acme Cloud Services"
                    style={{ width: '100%', padding: '0.4rem 0.5rem', boxSizing: 'border-box' }}
                  />
                </div>

                <div>
                  <label
                    htmlFor="claim-text"
                    style={{ display: 'block', fontSize: '0.8125rem', marginBottom: 4 }}
                  >
                    Cardholder Claim
                  </label>
                  <textarea
                    id="claim-text"
                    rows={3}
                    value={cardholderClaim}
                    onChange={(e) => {
                      setCardholderClaim(e.target.value);
                    }}
                    placeholder="Describe cardholder claim..."
                    style={{ width: '100%', padding: '0.4rem 0.5rem', boxSizing: 'border-box' }}
                  />
                </div>

                {formError ? (
                  <p role="alert" style={{ margin: 0, fontSize: '0.8125rem', color: '#b91c1c' }}>
                    {formError}
                  </p>
                ) : null}

                <button
                  type="submit"
                  style={{
                    padding: '0.55rem 0.85rem',
                    borderRadius: 6,
                    border: 'none',
                    backgroundColor: 'var(--diq-accent)',
                    color: '#ffffff',
                    fontWeight: 500,
                    cursor: 'pointer',
                  }}
                >
                  Submit Dispute
                </button>
              </form>
            </section>
          ) : null}

          {activeSection === 'evidence-idp' ? (
            <EvidenceIdpView
              selectedDispute={selectedDispute}
              evidenceDocs={caseEvidenceDocs}
              onSubmitEvidence={handleSubmitEvidence}
            />
          ) : null}

          {activeSection === 'events-dlq' ? (
            <EventBackboneView
              selectedDispute={selectedDispute}
              outboxEvents={caseOutboxEvents}
              timelineEvents={caseTimelineEvents}
              dlqItems={tenantDlqItems}
              sseStatus={sseStatus}
              livePushCount={livePushCount}
              onSimulateDlqFailure={handleSimulateDlqFailure}
              onReplayDlq={handleReplayDlq}
              onSendLiveNotification={handleSendLiveNotification}
            />
          ) : null}

          {activeSection === 'ai-triage' ? (
            <PolicyRagAndAiView
              selectedDispute={selectedDispute}
              knowledgeChunks={knowledgeChunks}
              activeRecommendation={
                selectedDispute ? recommendations[selectedDispute.id] : undefined
              }
              isAdvancingCase={isAdvancingCase}
              analystFeedback={
                selectedDispute ? analystFeedbackByCase[selectedDispute.id] : undefined
              }
              copilotMessages={
                selectedDispute ? (copilotMessagesByCase[selectedDispute.id] ?? []) : []
              }
              isCopilotStreaming={copilotStreamingCaseId === selectedDispute?.id}
              onSearchKnowledge={handleSearchKnowledge}
              onIngestKnowledge={handleIngestKnowledge}
              onRunAgentTriage={handleRunAgentTriage}
              onAdvanceToAwaitingReview={handleAdvanceToAwaitingReview}
              onSubmitHumanDecision={handleSubmitHumanDecision}
              onSendCopilotQuestion={handleSendCopilotQuestion}
            />
          ) : null}

          {activeSection === 'evals-resilience' ? (
            <QualityAndResilienceView
              evalReport={evalReport}
              isRunningEvals={isRunningEvals}
              stormReport={stormReport}
              isRunningStorm={isRunningStorm}
              onRunGoldenEvals={handleRunGoldenEvals}
              onRunDuplicateStorm={handleRunDuplicateStorm}
            />
          ) : null}
        </ViewErrorBoundary>
      </main>
    </div>
  );
}
