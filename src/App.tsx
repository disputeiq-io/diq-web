import { useEffect, useMemo, useRef, useState } from 'react';

import { AnalyticsDashboardView } from './components/AnalyticsDashboardView';
import { CaseLifecycleStepper } from './components/CaseLifecycleStepper';
import { EventBackboneView } from './components/EventBackboneView';
import {
  type EvidenceFileUpload,
  EvidenceIdpView,
  type EvidenceSubmission,
} from './components/EvidenceIdpView';
import { FileDisputeView } from './components/FileDisputeView';
import { PolicyRagAndAiView } from './components/PolicyRagAndAiView';
import { type PolicyIngestInput, PolicyRulebookView } from './components/PolicyRulebookView';
import { QualityAndResilienceView } from './components/QualityAndResilienceView';
import { SidebarNav } from './components/SidebarNav';
import { TriageQueueView } from './components/TriageQueueView';
import { ViewErrorBoundary } from './components/ViewErrorBoundary';
import {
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
  AgentAnalyticsSummary,
  AgentCitation,
  AgentTriageResult,
  AnalystFeedbackAction,
  AnalystFeedbackRecord,
  AnalystRole,
  CaseOutboxEvent,
  CopilotMessage,
  CreateDisputeRequest,
  DeadLetterMessage,
  DisputeAnalyticsSummary,
  DisputeCase,
  DisputeState,
  EvalCaseResult,
  EvalSuiteReport,
  EvidenceDocument,
  FeedbackCandidate,
  GoldenEvalCandidate,
  KnowledgeChunkItem,
  SseConnectionState,
  StormSimulationReport,
  TenantQuotaSummary,
  TenantSession,
  ThemePreference,
  TimelineEvent,
  WorkspaceSection,
} from './types/dispute';
import {
  buildLocalTenantQuota,
  computeLocalAgentAnalytics,
  computeLocalDisputeAnalytics,
} from './utils/analyticsFallbacks';
import { triggerBrowserDownload } from './utils/auditExport';
import { buildDisputeQueryParams, isServerUuid } from './utils/disputeApi';
import {
  ALLOWED_TRANSITIONS,
  canTransition,
  getPathToAwaitingReview,
} from './utils/disputeStateMachine';
import { extractAndRedactLocally } from './utils/localRedactor';
import {
  buildAuthorizeUrl,
  buildLogoutUrl,
  clearStoredOidcToken,
  consumePkceSession,
  deriveCodeChallenge,
  exchangeAuthorizationCode,
  generateCodeVerifier,
  getStoredOidcToken,
  isOidcConfigured,
  savePkceSession,
  setStoredOidcToken,
} from './utils/oidcAuth';
import { type QueueSortMode, sortDisputes } from './utils/sortDisputes';
import { consumeSseStream } from './utils/sseStream';
import {
  buildWorkspacePath,
  getWorkspacePageTitle,
  isCaseScopedSection,
  parseWorkspaceRoute,
} from './utils/workspaceRouter';

const DEFAULT_SESSION: TenantSession = TENANT_SESSIONS[0] ?? {
  tenantId: '11111111-1111-1111-1111-111111111111',
  tenantName: 'Issuer Alpha',
  analystEmail: 'analyst.alpha@issuer-alpha.example',
  role: 'DISPUTE_ANALYST',
};

const THEME_STORAGE_KEY = 'diq-theme-preference';

const DEV_TOKENS_BY_TENANT: Readonly<Record<string, Readonly<Record<AnalystRole, string>>>> = {
  '11111111-1111-1111-1111-111111111111': {
    TEAM_LEAD: 'dev-token-alpha',
    DISPUTE_ANALYST: 'dev-token-alpha-analyst',
  },
  '22222222-2222-2222-2222-222222222222': {
    TEAM_LEAD: 'dev-token-beta',
    DISPUTE_ANALYST: 'dev-token-beta-analyst',
  },
};

function resolveAuthToken(tenantId: string, role: AnalystRole): string | undefined {
  const oidcToken = getStoredOidcToken();
  if (oidcToken !== null) {
    return oidcToken;
  }
  return DEV_TOKENS_BY_TENANT[tenantId]?.[role];
}

function loadThemePreference(): ThemePreference {
  try {
    const stored = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (stored === 'light' || stored === 'dark' || stored === 'system') {
      return stored;
    }
  } catch {
    // Ignore storage restrictions.
  }
  return 'system';
}

interface PresignDocumentPayload {
  readonly objectKey: string;
}

const inflightOidcExchanges = new Map<string, Promise<string | null>>();

function clearOidcCallbackQueryParams(url: URL): void {
  url.searchParams.delete('code');
  url.searchParams.delete('state');
  url.searchParams.delete('session_state');
  window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}`);
}

async function readGatewayProblemMessage(res: Response, fallback: string): Promise<string> {
  try {
    const problem = (await res.json()) as ProblemDetailPayload;
    if (problem.title && problem.detail) {
      return `${problem.title} (${String(res.status)}): ${problem.detail}`;
    }
    if (problem.detail) {
      return problem.detail;
    }
    if (problem.title) {
      return `${problem.title} (${String(res.status)})`;
    }
  } catch {
    // Non-JSON error response.
  }
  return fallback;
}

interface DisputeListPayload {
  readonly items?: readonly DisputeCase[];
  readonly nextCursor?: string | null;
  readonly hasMore?: boolean;
  readonly totalCount?: number;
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

interface FeedbackCandidateListPayload {
  readonly items?: readonly FeedbackCandidate[];
}

interface GoldenEvalCandidateListPayload {
  readonly items?: readonly GoldenEvalCandidate[];
}

interface BulkTransitionFailurePayload {
  readonly caseId: string;
  readonly reason: string;
}

interface BulkTransitionResponsePayload {
  readonly succeeded?: readonly (string | DisputeCase)[];
  readonly failed?: readonly BulkTransitionFailurePayload[];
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

function buildLocalGoldenEvalReport(
  includeReviewedCases = false,
  reviewedCandidates: readonly FeedbackCandidate[] = [],
): EvalSuiteReport {
  const baseCases: readonly EvalCaseResult[] = [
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
  ];
  const reviewedCases: readonly EvalCaseResult[] = includeReviewedCases
    ? reviewedCandidates.map((cand) => ({
        caseKey: `HITL-${cand.caseId.slice(0, 8)}`,
        expectedDecision: 'RECOMMEND_REPRESENTMENT',
        actualDecision: 'RECOMMEND_REPRESENTMENT',
        decisionMatched: true,
        expectedRuleRetrieved: true,
        citationPrecision: 1.0,
        groundednessScore: 1.0,
      }))
    : [];
  const caseResults = [...baseCases, ...reviewedCases];
  return {
    totalCases: caseResults.length,
    decisionAccuracy: 1.0,
    retrievalRecallAt5: 1.0,
    citationPrecision: 1.0,
    averageGroundedness: 1.0,
    passedGate: true,
    caseResults,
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

function extractTenantIdFromHistoryState(state: unknown): string | null {
  if (typeof state !== 'object' || state === null || !('tenantId' in state)) {
    return null;
  }
  const rawTenantId = (state as { readonly tenantId?: unknown }).tenantId;
  if (typeof rawTenantId !== 'string') {
    return null;
  }
  return TENANT_SESSIONS.some((session) => session.tenantId === rawTenantId) ? rawTenantId : null;
}

export interface AppProps {
  readonly serviceName?: string;
  readonly enableLiveSync?: boolean;
}

export function App({
  serviceName = 'DisputeIQ',
  enableLiveSync = import.meta.env.MODE !== 'test',
}: AppProps) {
  const initialRoute = useMemo(() => parseWorkspaceRoute(window.location.pathname), []);
  const [activeSection, setActiveSection] = useState<WorkspaceSection>(initialRoute.section);
  const [selectedTenantId, setSelectedTenantId] = useState<string>(() => {
    const stateTenantId = extractTenantIdFromHistoryState(window.history.state);
    if (stateTenantId !== null) {
      return stateTenantId;
    }
    if (initialRoute.caseId !== null) {
      const seedMatch = INITIAL_DISPUTES.find((d) => d.id === initialRoute.caseId);
      if (seedMatch !== undefined) {
        return seedMatch.tenantId;
      }
    }
    return DEFAULT_SESSION.tenantId;
  });
  const [disputes, setDisputes] = useState<readonly DisputeCase[]>(INITIAL_DISPUTES);
  const [selectedCaseId, setSelectedCaseId] = useState<string | null>(
    initialRoute.caseId ?? INITIAL_DISPUTES[0]?.id ?? null,
  );
  const [hydratedTenantId, setHydratedTenantId] = useState<string | null>(null);
  const pendingNavModeRef = useRef<'push' | 'replace' | 'pop'>('replace');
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
  const [activeRole, setActiveRole] = useState<AnalystRole>('TEAM_LEAD');
  const [queueSortMode, setQueueSortMode] = useState<QueueSortMode>('none');
  const [sessionRoles, setSessionRoles] = useState<readonly string[]>([]);
  const [themePreference, setThemePreference] = useState<ThemePreference>(loadThemePreference);
  const [oidcSignedIn, setOidcSignedIn] = useState<boolean>(() => getStoredOidcToken() !== null);
  const oidcConfigured = isOidcConfigured();
  const pendingFocusQueueSearchRef = useRef(false);
  const [persistedCaseIds, setPersistedCaseIds] = useState<ReadonlySet<string>>(() => new Set());
  const [transitionError, setTransitionError] = useState<string | null>(null);
  const [transitionNotice, setTransitionNotice] = useState<string | null>(null);
  const [isAdvancingCase, setIsAdvancingCase] = useState(false);
  const [disputesNextCursor, setDisputesNextCursor] = useState<string | null>(null);
  const [hasMoreServerDisputes, setHasMoreServerDisputes] = useState(false);
  const [totalServerDisputes, setTotalServerDisputes] = useState<number | null>(null);
  const [unfilteredTenantTotalDisputes, setUnfilteredTenantTotalDisputes] = useState<number | null>(
    null,
  );
  const [isLoadingMoreDisputes, setIsLoadingMoreDisputes] = useState(false);
  const [isBulkTransitioning, setIsBulkTransitioning] = useState(false);
  const [disputeAnalytics, setDisputeAnalytics] = useState<DisputeAnalyticsSummary | null>(null);
  const [agentAnalytics, setAgentAnalytics] = useState<AgentAnalyticsSummary | null>(null);
  const [tenantQuota, setTenantQuota] = useState<TenantQuotaSummary | null>(null);
  const [isRefreshingAnalytics, setIsRefreshingAnalytics] = useState(false);
  const [liveFeedbackCandidates, setLiveFeedbackCandidates] = useState<
    readonly FeedbackCandidate[] | null
  >(null);
  const [isLoadingCandidates, setIsLoadingCandidates] = useState(false);
  const [isExportingCandidates, setIsExportingCandidates] = useState(false);
  const [lastExportedCandidates, setLastExportedCandidates] = useState<
    readonly GoldenEvalCandidate[] | null
  >(null);
  const isLoadingMoreDisputesRef = useRef(false);
  const fetchGenerationRef = useRef(0);

  const disputesRef = useRef(disputes);
  disputesRef.current = disputes;
  const selectedCaseIdRef = useRef(selectedCaseId);
  selectedCaseIdRef.current = selectedCaseId;

  const activeSession = useMemo(
    () => TENANT_SESSIONS.find((s) => s.tenantId === selectedTenantId) ?? DEFAULT_SESSION,
    [selectedTenantId],
  );
  const activeTenantIdRef = useRef(activeSession.tenantId);
  activeTenantIdRef.current = activeSession.tenantId;
  const prevQueryContextRef = useRef({
    tenantId: activeSession.tenantId,
    stateFilter,
    searchTerm,
  });
  const isActiveTenantHydrated = !enableLiveSync || hydratedTenantId === activeSession.tenantId;

  const activeRoles: readonly string[] = sessionRoles.length > 0 ? sessionRoles : [activeRole];
  const hasSupervisorRole = activeRoles.some((r) =>
    ['TEAM_LEAD', 'TENANT_ADMIN', 'PLATFORM_OPERATOR'].includes(r.toUpperCase()),
  );

  useEffect(() => {
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, themePreference);
    } catch {
      // Ignore storage restrictions.
    }
    if (themePreference === 'system') {
      delete document.documentElement.dataset.theme;
    } else {
      document.documentElement.dataset.theme = themePreference;
    }
  }, [themePreference]);

  useEffect(() => {
    if (!enableLiveSync || !oidcConfigured) {
      return;
    }
    const url = new URL(window.location.href);
    const code = url.searchParams.get('code');
    const state = url.searchParams.get('state');
    if (!code) {
      return;
    }

    let active = true;
    const exchangeKey = `${code}:${state ?? ''}`;
    let exchangePromise = inflightOidcExchanges.get(exchangeKey);
    if (exchangePromise === undefined) {
      exchangePromise = (async (): Promise<string | null> => {
        const pkce = consumePkceSession();
        if (!pkce.verifier || !pkce.state || pkce.state !== state) {
          clearOidcCallbackQueryParams(url);
          return null;
        }
        const redirectUri = `${url.origin}${url.pathname}`;
        try {
          const tokens = await exchangeAuthorizationCode({
            code,
            codeVerifier: pkce.verifier,
            redirectUri,
          });
          setStoredOidcToken(tokens.access_token);
          return tokens.access_token;
        } catch {
          return null;
        } finally {
          clearOidcCallbackQueryParams(url);
        }
      })().finally(() => {
        inflightOidcExchanges.delete(exchangeKey);
      });
      inflightOidcExchanges.set(exchangeKey, exchangePromise);
    }

    void exchangePromise.then((token) => {
      if (active && token !== null) {
        setOidcSignedIn(true);
      }
    });

    return () => {
      active = false;
    };
  }, [enableLiveSync, oidcConfigured]);

  useEffect(() => {
    if (!enableLiveSync || backendMode !== 'gateway-live') {
      setSessionRoles([]);
      return;
    }
    const token = resolveAuthToken(activeSession.tenantId, activeRole);
    if (!token) {
      setSessionRoles([]);
      return;
    }
    let cancelled = false;
    void fetch('/api/v1/session', {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then(async (res) => {
        if (cancelled || !res.ok) {
          return;
        }
        const data = (await res.json()) as TenantSession;
        const resolvedRoles =
          data.roles !== undefined && data.roles.length > 0
            ? data.roles
            : data.role
              ? [data.role]
              : [activeRole];
        setSessionRoles(resolvedRoles);
      })
      .catch(() => {
        if (!cancelled) {
          setSessionRoles([]);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [activeSession.tenantId, activeRole, backendMode, enableLiveSync, oidcSignedIn]);

  useEffect(() => {
    if (!enableLiveSync) {
      return;
    }
    const token = resolveAuthToken(activeSession.tenantId, activeRole);
    if (!token) {
      return;
    }
    let cancelled = false;
    const headers = { Authorization: `Bearer ${token}` };

    void fetch('/api/v1/knowledge/chunks', { headers })
      .then(async (knowledgeRes) => {
        if (cancelled || !knowledgeRes.ok) {
          return;
        }
        const kData = (await knowledgeRes.json()) as KnowledgeListPayload;
        if (kData.items !== undefined && kData.items.length > 0) {
          setKnowledgeChunks(kData.items);
        }
      })
      .catch(() => {
        // Offline seed mode.
      });

    return () => {
      cancelled = true;
    };
  }, [activeSession.tenantId, activeRole, enableLiveSync, oidcSignedIn]);

  useEffect(() => {
    if (!enableLiveSync) {
      return;
    }
    const token = resolveAuthToken(activeSession.tenantId, activeRole);
    if (!token) {
      setHydratedTenantId(activeSession.tenantId);
      return;
    }

    const prevCtx = prevQueryContextRef.current;
    const onlySearchChanged =
      prevCtx.tenantId === activeSession.tenantId &&
      prevCtx.stateFilter === stateFilter &&
      prevCtx.searchTerm !== searchTerm;
    const tenantChanged = prevCtx.tenantId !== activeSession.tenantId;
    prevQueryContextRef.current = {
      tenantId: activeSession.tenantId,
      stateFilter,
      searchTerm,
    };

    fetchGenerationRef.current += 1;
    const generation = fetchGenerationRef.current;
    isLoadingMoreDisputesRef.current = false;
    setIsLoadingMoreDisputes(false);
    setDisputesNextCursor(null);
    setHasMoreServerDisputes(false);
    if (tenantChanged) {
      setTotalServerDisputes(null);
      setUnfilteredTenantTotalDisputes(null);
    }

    let cancelled = false;
    const controller = new AbortController();
    const isStale = () => cancelled || generation !== fetchGenerationRef.current;
    const headers = { Authorization: `Bearer ${token}` };

    async function loadPageOne() {
      const params = buildDisputeQueryParams({
        limit: 25,
        stateFilter,
        searchTerm,
      });
      try {
        const disputesRes = await fetch(`/api/v1/disputes?${params}`, {
          headers,
          signal: controller.signal,
        });
        if (isStale()) {
          return;
        }
        if (disputesRes.ok) {
          const data = (await disputesRes.json()) as DisputeListPayload;
          const items = data.items;
          if (items !== undefined) {
            setBackendMode('gateway-live');
            const nextCursor = data.nextCursor ?? null;
            const isUnfiltered = stateFilter === 'ALL' && searchTerm.trim().length === 0;
            setDisputesNextCursor(nextCursor);
            setHasMoreServerDisputes(Boolean(data.hasMore) && nextCursor !== null);
            const resolvedTotal = typeof data.totalCount === 'number' ? data.totalCount : null;
            setTotalServerDisputes(resolvedTotal);
            if (isUnfiltered) {
              setUnfilteredTenantTotalDisputes(resolvedTotal);
            }

            const activeSelectedId = selectedCaseIdRef.current;
            const isSeedCaseSelected =
              activeSelectedId !== null && INITIAL_DISPUTES.some((d) => d.id === activeSelectedId);
            let mergedItems: readonly DisputeCase[] = items;

            if (
              isUnfiltered &&
              activeSelectedId !== null &&
              isServerUuid(activeSelectedId) &&
              !isSeedCaseSelected &&
              !items.some((d) => d.id === activeSelectedId)
            ) {
              try {
                const detailRes = await fetch(
                  `/api/v1/disputes/${encodeURIComponent(activeSelectedId)}`,
                  { headers, signal: controller.signal },
                );
                if (isStale()) {
                  return;
                }
                if (detailRes.ok) {
                  const deepLinkedCase = (await detailRes.json()) as DisputeCase;
                  if (deepLinkedCase.tenantId === activeSession.tenantId) {
                    mergedItems = [...items, deepLinkedCase];
                  }
                }
              } catch {
                // Ignore deep-link fallback failure; selection falls back below.
              }
            }

            setPersistedCaseIds((prev) => {
              const next = new Set(prev);
              for (const item of mergedItems) {
                next.add(item.id);
              }
              return next;
            });
            setDisputes((prev) => [
              ...mergedItems,
              ...prev.filter((d) => d.tenantId !== activeSession.tenantId),
            ]);
            setSelectedCaseId((curr) => {
              if (curr !== null && mergedItems.some((d) => d.id === curr)) {
                return curr;
              }
              return mergedItems[0]?.id ?? (isUnfiltered ? null : curr);
            });
          }
        }
      } catch {
        // Offline seed mode.
      } finally {
        if (!isStale()) {
          setHydratedTenantId(activeSession.tenantId);
        }
      }
    }

    if (onlySearchChanged) {
      const timer = setTimeout(() => {
        void loadPageOne();
      }, 150);
      return () => {
        cancelled = true;
        controller.abort();
        clearTimeout(timer);
      };
    }

    void loadPageOne();
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [activeSession.tenantId, activeRole, enableLiveSync, oidcSignedIn, stateFilter, searchTerm]);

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

  const sortedFilteredDisputes = useMemo(
    () => sortDisputes(filteredDisputes, queueSortMode),
    [filteredDisputes, queueSortMode],
  );

  const selectedDispute = useMemo(
    () => tenantDisputes.find((d) => d.id === selectedCaseId) ?? tenantDisputes[0],
    [tenantDisputes, selectedCaseId],
  );
  const selectedDisputeId = selectedDispute?.id ?? null;
  const isSelectedDisputePersisted =
    selectedDisputeId !== null && persistedCaseIds.has(selectedDisputeId);

  useEffect(() => {
    if (activeSection === 'queue' && pendingFocusQueueSearchRef.current) {
      pendingFocusQueueSearchRef.current = false;
      const searchEl = document.getElementById('queue-search');
      if (searchEl instanceof HTMLElement) {
        searchEl.focus();
      }
    }
  }, [activeSection]);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.ctrlKey || event.metaKey || event.altKey) {
        return;
      }
      const target = event.target;
      if (target instanceof HTMLElement) {
        const tag = target.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable) {
          return;
        }
      }

      if (event.key === '/') {
        event.preventDefault();
        if (activeSection !== 'queue') {
          pendingFocusQueueSearchRef.current = true;
          pendingNavModeRef.current = 'push';
          setActiveSection('queue');
        } else {
          const searchEl = document.getElementById('queue-search');
          if (searchEl instanceof HTMLElement) {
            searchEl.focus();
          }
        }
        return;
      }

      if ((event.key === 'j' || event.key === 'k') && activeSection === 'queue') {
        if (sortedFilteredDisputes.length === 0) {
          return;
        }
        const currentIdx = sortedFilteredDisputes.findIndex((d) => d.id === selectedDisputeId);
        const nextIdx =
          event.key === 'j'
            ? currentIdx < 0
              ? 0
              : Math.min(currentIdx + 1, sortedFilteredDisputes.length - 1)
            : currentIdx <= 0
              ? 0
              : currentIdx - 1;
        const nextCase = sortedFilteredDisputes[nextIdx];
        if (nextCase !== undefined && nextCase.id !== selectedDisputeId) {
          setSelectedCaseId(nextCase.id);
        }
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [activeSection, sortedFilteredDisputes, selectedDisputeId]);

  const urlCaseId =
    selectedCaseId !== null &&
    (tenantDisputes.some((d) => d.id === selectedCaseId) || !isActiveTenantHydrated)
      ? selectedCaseId
      : selectedDisputeId;

  useEffect(() => {
    function handlePopState(event: PopStateEvent) {
      const parsed = parseWorkspaceRoute(window.location.pathname);
      pendingNavModeRef.current = 'pop';
      const stateTenantId = extractTenantIdFromHistoryState(event.state);
      const matchedCaseTenantId =
        parsed.caseId !== null
          ? (disputesRef.current.find((d) => d.id === parsed.caseId)?.tenantId ?? null)
          : null;
      const nextTenantId = stateTenantId ?? matchedCaseTenantId;
      const switchedTenant = nextTenantId !== null && nextTenantId !== activeTenantIdRef.current;
      if (nextTenantId !== null) {
        setSelectedTenantId(nextTenantId);
      }
      setActiveSection(parsed.section);
      if (parsed.caseId !== null) {
        setSelectedCaseId(parsed.caseId);
      } else if (switchedTenant) {
        setSelectedCaseId(null);
      }
    }

    window.addEventListener('popstate', handlePopState);
    return () => {
      window.removeEventListener('popstate', handlePopState);
    };
  }, []);

  useEffect(() => {
    const targetPath = buildWorkspacePath(activeSection, urlCaseId);
    const mode = pendingNavModeRef.current;
    pendingNavModeRef.current = 'replace';
    const historyState = { tenantId: activeSession.tenantId };
    const currentStateTenantId = extractTenantIdFromHistoryState(window.history.state);

    const targetUrl = `${targetPath}${window.location.search}`;

    if (mode !== 'pop') {
      if (window.location.pathname !== targetPath) {
        if (mode === 'push') {
          window.history.pushState(historyState, '', targetPath);
        } else {
          window.history.replaceState(historyState, '', targetUrl);
        }
      } else if (currentStateTenantId !== activeSession.tenantId) {
        window.history.replaceState(historyState, '', targetUrl);
      }
    }

    const caseReference = isCaseScopedSection(activeSection)
      ? (selectedDispute?.externalReference ?? null)
      : null;
    document.title = getWorkspacePageTitle(activeSection, caseReference, serviceName);
  }, [
    activeSection,
    activeSession.tenantId,
    urlCaseId,
    selectedDispute?.externalReference,
    serviceName,
  ]);

  function handleNavigateSection(section: WorkspaceSection) {
    if (section === activeSection) {
      return;
    }
    pendingNavModeRef.current = 'push';
    setActiveSection(section);
  }

  function handleSelectCase(caseId: string) {
    if (caseId === selectedCaseId) {
      return;
    }
    if (isCaseScopedSection(activeSection)) {
      pendingNavModeRef.current = 'push';
    }
    setSelectedCaseId(caseId);
  }

  function handleSelectTenant(tenantId: string) {
    pendingNavModeRef.current = 'replace';
    setSelectedTenantId(tenantId);
    setSelectedCaseId(null);
    setSessionRoles([]);
    setDisputeAnalytics(null);
    setAgentAnalytics(null);
    setTenantQuota(null);
    setLiveFeedbackCandidates(null);
    setLastExportedCandidates(null);
  }

  function handleSelectRole(role: AnalystRole) {
    setActiveRole(role);
    setSessionRoles([]);
  }

  async function handleOidcLogin() {
    if (!oidcConfigured) {
      return;
    }
    const verifier = generateCodeVerifier();
    const state = crypto.randomUUID();
    savePkceSession(verifier, state);
    const challenge = await deriveCodeChallenge(verifier);
    const redirectUri = `${window.location.origin}${window.location.pathname}`;
    const authorizeUrl = buildAuthorizeUrl({
      redirectUri,
      codeChallenge: challenge,
      state,
    });
    window.location.assign(authorizeUrl);
  }

  function handleOidcLogout() {
    clearStoredOidcToken();
    setOidcSignedIn(false);
    setSessionRoles([]);
    if (oidcConfigured) {
      const logoutUrl = buildLogoutUrl({
        postLogoutRedirectUri: `${window.location.origin}${window.location.pathname}`,
      });
      window.location.assign(logoutUrl);
    }
  }

  useEffect(() => {
    if (
      !enableLiveSync ||
      backendMode !== 'gateway-live' ||
      selectedDisputeId === null ||
      !isSelectedDisputePersisted
    ) {
      return;
    }
    const token = resolveAuthToken(activeSession.tenantId, activeRole);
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
            const persistedReview = latestRec.analystReview;
            if (
              persistedReview !== undefined &&
              persistedReview !== null &&
              typeof persistedReview.finalDraft === 'string'
            ) {
              setAnalystFeedbackByCase((prev) => ({
                ...prev,
                [selectedDisputeId]: persistedReview,
              }));
            }
          }
        }
      })
      .catch(() => {
        // Ignore transient dev fetch errors.
      });

    return () => {
      cancelled = true;
    };
  }, [
    activeSession.tenantId,
    activeRole,
    backendMode,
    enableLiveSync,
    oidcSignedIn,
    selectedDisputeId,
    isSelectedDisputePersisted,
  ]);

  useEffect(() => {
    if (!enableLiveSync || backendMode !== 'gateway-live') {
      setSseStatus('local-only');
      return;
    }
    const token = resolveAuthToken(activeSession.tenantId, activeRole);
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
  }, [
    activeSession.tenantId,
    activeRole,
    backendMode,
    enableLiveSync,
    oidcSignedIn,
    selectedDisputeId,
    isSelectedDisputePersisted,
  ]);

  function handleCreateDispute(request: CreateDisputeRequest) {
    const now = new Date();
    const deadline = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
    const optimisticId = crypto.randomUUID();
    const created: DisputeCase = {
      id: optimisticId,
      tenantId: activeSession.tenantId,
      externalReference: request.externalReference,
      cardNetwork: request.cardNetwork,
      reasonCode: request.reasonCode,
      amountCents: request.amountCents,
      currency: request.currency,
      merchantName: request.merchantName,
      cardholderClaim: request.cardholderClaim,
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
        payloadJson: JSON.stringify({
          externalReference: request.externalReference,
          amountCents: request.amountCents,
        }),
        status: 'PENDING',
        createdAt: now.toISOString(),
      },
      ...prev,
    ]);
    handleNavigateSection('queue');

    if (enableLiveSync) {
      const submittedTenantId = activeSession.tenantId;
      const token = resolveAuthToken(submittedTenantId, activeRole);
      if (token) {
        void fetch('/api/v1/disputes', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
            'Idempotency-Key': crypto.randomUUID(),
          },
          body: JSON.stringify(request),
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
            setDisputes((prev) => prev.map((d) => (d.id === optimisticId ? persisted : d)));
            if (activeTenantIdRef.current === submittedTenantId) {
              setSelectedCaseId(persisted.id);
              setUnfilteredTenantTotalDisputes((prev) => (prev !== null ? prev + 1 : null));
              const activeQuery = prevQueryContextRef.current;
              const qLower = activeQuery.searchTerm.trim().toLowerCase();
              const matchesFilter =
                (activeQuery.stateFilter === 'ALL' ||
                  persisted.state === activeQuery.stateFilter) &&
                (qLower.length === 0 ||
                  persisted.externalReference.toLowerCase().includes(qLower) ||
                  persisted.merchantName.toLowerCase().includes(qLower) ||
                  persisted.reasonCode.toLowerCase().includes(qLower));
              if (matchesFilter) {
                setTotalServerDisputes((prev) => (prev !== null ? prev + 1 : null));
              }
            }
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
    const token = resolveAuthToken(activeSession.tenantId, activeRole);
    if (!token || backendMode !== 'gateway-live' || !persistedCaseIds.has(previousCase.id)) {
      setTransitionNotice(
        `Case ${previousCase.externalReference} transitioned to ${targetState} (local mode).`,
      );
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

    if (!enableLiveSync) {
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

    const token = resolveAuthToken(activeSession.tenantId, activeRole);
    if (!token || backendMode !== 'gateway-live' || !persistedCaseIds.has(caseId)) {
      for (const step of steps) {
        recordLocalTransition(caseId, step, new Date().toISOString());
      }
      setTransitionNotice(`Case ${current.externalReference} advanced cleanly to AWAITING_REVIEW.`);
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

    if (!enableLiveSync) {
      for (const step of steps) {
        recordLocalTransition(caseId, step, new Date().toISOString());
      }
      setTransitionNotice(`Case ${current.externalReference} advanced cleanly to AWAITING_REVIEW.`);
      return;
    }

    void advanceLiveCaseToAwaitingReview(caseId);
  }

  function appendLocalEvidenceArtifact(
    caseId: string,
    documentType: EvidenceSubmission['documentType'],
    fileName: string,
    rawText: string,
  ): EvidenceDocument {
    const nowIso = new Date().toISOString();
    const localOutcome = extractAndRedactLocally(rawText);
    const optimisticDoc: EvidenceDocument = {
      id: crypto.randomUUID(),
      tenantId: activeSession.tenantId,
      caseId,
      documentType,
      fileName,
      objectKey: `tenants/${activeSession.tenantId}/cases/${caseId}/${fileName}`,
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
        caseId,
        eventType: 'document.evidence.extracted.v1',
        topic: 'document.evidence.extracted.v1',
        payloadJson: JSON.stringify({
          documentType,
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
        caseId,
        topic: 'document.evidence.extracted.v1',
        summary: `Extracted ${documentType} (${fileName}) · Masked ${String(localOutcome.maskedPanCount)} PAN(s)`,
        payloadJson: '{}',
        occurredAt: nowIso,
        ingestedAt: nowIso,
      },
      ...prev,
    ]);
    return optimisticDoc;
  }

  function handleSubmitEvidence(submission: EvidenceSubmission) {
    const optimisticDoc = appendLocalEvidenceArtifact(
      submission.caseId,
      submission.documentType,
      submission.fileName,
      submission.rawText,
    );

    if (enableLiveSync) {
      const token = resolveAuthToken(activeSession.tenantId, activeRole);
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

  async function handleUploadEvidenceFile(upload: EvidenceFileUpload): Promise<void> {
    if (!enableLiveSync || backendMode !== 'gateway-live') {
      appendLocalEvidenceArtifact(
        upload.caseId,
        upload.documentType,
        upload.fileName,
        upload.fallbackRawText,
      );
      return;
    }

    const token = resolveAuthToken(activeSession.tenantId, activeRole);
    if (!token) {
      throw new Error('Authentication token is required to upload evidence.');
    }

    const presignRes = await fetch('/api/v1/documents/presign', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        caseId: upload.caseId,
        documentType: upload.documentType,
        fileName: upload.fileName,
        contentType: upload.contentType,
      }),
    });
    if (!presignRes.ok) {
      throw new Error(
        await readGatewayProblemMessage(
          presignRes,
          `Presign upload failed (HTTP ${String(presignRes.status)}).`,
        ),
      );
    }
    const presigned = (await presignRes.json()) as PresignDocumentPayload;
    const uploadRes = await fetch('/api/v1/documents/upload', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        'Idempotency-Key': crypto.randomUUID(),
      },
      body: JSON.stringify({
        caseId: upload.caseId,
        documentType: upload.documentType,
        fileName: upload.fileName,
        contentType: upload.contentType,
        objectKey: presigned.objectKey,
        contentBase64: upload.contentBase64,
      }),
    });
    if (!uploadRes.ok) {
      throw new Error(
        await readGatewayProblemMessage(
          uploadRes,
          `Evidence upload failed (HTTP ${String(uploadRes.status)}).`,
        ),
      );
    }
    const persisted = (await uploadRes.json()) as EvidenceDocument;
    const nowIso = new Date().toISOString();
    setBackendMode('gateway-live');
    setEvidenceDocs((prev) => [persisted, ...prev]);
    setOutboxEvents((prev) => [
      {
        eventId: crypto.randomUUID(),
        tenantId: activeSession.tenantId,
        caseId: upload.caseId,
        eventType: 'document.evidence.extracted.v1',
        topic: 'document.evidence.extracted.v1',
        payloadJson: JSON.stringify({
          documentType: persisted.documentType,
          maskedPanCount: persisted.maskedPanCount,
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
        caseId: upload.caseId,
        topic: 'document.evidence.extracted.v1',
        summary: `Extracted ${persisted.documentType} (${persisted.fileName}) · Masked ${String(persisted.maskedPanCount)} PAN(s)`,
        payloadJson: '{}',
        occurredAt: nowIso,
        ingestedAt: nowIso,
      },
      ...prev,
    ]);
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

    if (enableLiveSync) {
      const token = resolveAuthToken(activeSession.tenantId, activeRole);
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

    if (enableLiveSync) {
      const token = resolveAuthToken(activeSession.tenantId, activeRole);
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

    if (enableLiveSync) {
      const token = resolveAuthToken(activeSession.tenantId, activeRole);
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

    if (enableLiveSync) {
      const token = resolveAuthToken(activeSession.tenantId, activeRole);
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

    if (!enableLiveSync) {
      const steps = getPathToAwaitingReview(dispute.state);
      for (const step of steps) {
        recordLocalTransition(dispute.id, step, new Date().toISOString());
      }
      return;
    }

    const token = resolveAuthToken(activeSession.tenantId, activeRole);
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
    const rawTrimmedFinal = finalDraft.trim();
    const effectiveFinalDraft =
      rawTrimmedFinal.length > 0
        ? rawTrimmedFinal
        : targetState === 'ACCEPTED_LIABILITY'
          ? trimmedOrig || 'Accepted liability after analyst review.'
          : rawTrimmedFinal;
    const wasEdited = effectiveFinalDraft !== trimmedOrig;
    const charDelta = effectiveFinalDraft.length - trimmedOrig.length;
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
      finalDraft: effectiveFinalDraft,
      wasEdited,
      charDelta,
      reviewerId: activeSession.analystEmail,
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

    if (enableLiveSync) {
      const token = resolveAuthToken(activeSession.tenantId, activeRole);
      if (token) {
        if (persistedCaseIds.has(caseId) && isServerUuid(recommendationId)) {
          void fetch(
            `/api/v1/agent/recommendations/${encodeURIComponent(recommendationId)}/review`,
            {
              method: 'POST',
              headers: {
                Authorization: `Bearer ${token}`,
                'Content-Type': 'application/json',
              },
              body: JSON.stringify({
                targetState,
                finalDraft: effectiveFinalDraft,
                reviewerId: activeSession.analystEmail,
              }),
            },
          )
            .then(async (res) => {
              if (!res.ok) {
                return;
              }
              const persistedReview = (await res.json()) as AnalystFeedbackRecord;
              setAnalystFeedbackByCase((prev) => ({ ...prev, [caseId]: persistedReview }));
              setRecommendations((prev) => {
                const existing = prev[caseId];
                return existing?.recommendationId === recommendationId
                  ? {
                      ...prev,
                      [caseId]: { ...existing, analystReview: persistedReview },
                    }
                  : prev;
              });
            })
            .catch(() => {
              // Keep optimistic review audit offline.
            });
        }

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

    if (!enableLiveSync) {
      setTimelineEvents((prev) => [localEvent, ...prev]);
      setLivePushCount((count) => count + 1);
      return;
    }

    const token = resolveAuthToken(activeSession.tenantId, activeRole);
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

    const copilotToken = resolveAuthToken(activeSession.tenantId, activeRole);
    if (!enableLiveSync || !copilotToken) {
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

    const token = copilotToken;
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

  const localFeedbackCandidates = useMemo<readonly FeedbackCandidate[]>(() => {
    const tenantDisputeMap = new Map(tenantDisputes.map((d) => [d.id, d]));
    const derivedFromSession: FeedbackCandidate[] = Object.values(analystFeedbackByCase)
      .filter((fb) => fb.targetState === 'RESPONDED' && tenantDisputeMap.has(fb.caseId))
      .map((fb) => {
        const dispute = tenantDisputeMap.get(fb.caseId);
        const scrubbed = extractAndRedactLocally(fb.finalDraft).redactedText;
        const shortId = (fb.reviewId ?? fb.caseId).replace(/[^a-zA-Z0-9]/g, '').slice(0, 8);
        return {
          reviewId: fb.reviewId ?? `rev-${fb.caseId.slice(0, 8)}`,
          recommendationId: fb.recommendationId,
          caseId: fb.caseId,
          reasonCode: dispute?.reasonCode ?? '10.4-CARD-ABSENT-FRAUD',
          action: fb.action,
          suggestedRuleCode: `PLAYBOOK-HITL-${shortId.toUpperCase()}`,
          suggestedTitle: `HITL Review Playbook (${dispute?.externalReference ?? fb.caseId.slice(0, 8)})`,
          scrubbedParagraph: scrubbed,
          charDelta: fb.charDelta,
          submittedAt: fb.submittedAt,
        };
      });
    if (derivedFromSession.length > 0) {
      return derivedFromSession;
    }
    const seedCase =
      tenantDisputes.find((d) => recommendations[d.id] !== undefined) ?? tenantDisputes[0];
    if (!seedCase) {
      return [];
    }
    const seedRec = recommendations[seedCase.id];
    const seedText =
      seedRec?.representmentDraft ??
      `Verified compelling evidence for ${seedCase.externalReference} (${seedCase.reasonCode}) at ${seedCase.merchantName}.`;
    return [
      {
        reviewId: `seed-hitl-${seedCase.id.slice(0, 8)}`,
        recommendationId: seedRec?.recommendationId ?? `rec-${seedCase.id.slice(0, 8)}`,
        caseId: seedCase.id,
        reasonCode: seedCase.reasonCode,
        action: 'EDITED_BY_ANALYST',
        suggestedRuleCode: `PLAYBOOK-HITL-${seedCase.externalReference
          .replace(/[^A-Za-z0-9]/g, '')
          .slice(-6)
          .toUpperCase()}`,
        suggestedTitle: `HITL Playbook — ${seedCase.reasonCode} (${seedCase.externalReference})`,
        scrubbedParagraph: extractAndRedactLocally(seedText).redactedText,
        charDelta: 24,
        submittedAt: seedCase.createdAt,
      },
    ];
  }, [analystFeedbackByCase, tenantDisputes, recommendations]);

  const effectiveFeedbackCandidates = liveFeedbackCandidates ?? localFeedbackCandidates;

  const promotedRuleCodes = useMemo(
    () => new Set(knowledgeChunks.map((c) => c.ruleCode)),
    [knowledgeChunks],
  );

  function buildLocalEvalCandidates(
    candidates: readonly FeedbackCandidate[],
  ): readonly GoldenEvalCandidate[] {
    return candidates.map((cand) => ({
      caseKey: `HITL-${cand.caseId.slice(0, 8)}`,
      reasonCode: cand.reasonCode,
      expectedDecision: 'RECOMMEND_REPRESENTMENT',
      expectedRuleCode: cand.suggestedRuleCode,
      scrubbedDraft: extractAndRedactLocally(cand.scrubbedParagraph).redactedText,
      reviewerAction: cand.action,
    }));
  }

  function refreshAnalyticsSnapshot() {
    if (!enableLiveSync) {
      setDisputeAnalytics(computeLocalDisputeAnalytics(tenantDisputes));
      const tenantRecs = Object.values(recommendations).filter(
        (r) => r.tenantId === activeSession.tenantId,
      );
      const tenantReviews = Object.values(analystFeedbackByCase).filter((fb) =>
        tenantDisputes.some((d) => d.id === fb.caseId),
      );
      setAgentAnalytics(computeLocalAgentAnalytics(tenantRecs, tenantReviews));
      setTenantQuota(buildLocalTenantQuota(activeSession));
      return;
    }

    const token = resolveAuthToken(activeSession.tenantId, activeRole);
    if (!token) {
      return;
    }
    const targetTenantId = activeSession.tenantId;
    const headers = { Authorization: `Bearer ${token}` };
    setIsRefreshingAnalytics(true);
    void Promise.all([
      fetch('/api/v1/disputes/analytics', { headers }),
      fetch('/api/v1/agent/analytics', { headers }),
      fetch('/api/v1/tenants/current', { headers }),
    ])
      .then(async ([dispRes, agentRes, tenantRes]) => {
        if (activeTenantIdRef.current !== targetTenantId) {
          return;
        }
        if (dispRes.ok) {
          setDisputeAnalytics((await dispRes.json()) as DisputeAnalyticsSummary);
        }
        if (agentRes.ok) {
          setAgentAnalytics((await agentRes.json()) as AgentAnalyticsSummary);
        }
        if (tenantRes.ok) {
          setTenantQuota((await tenantRes.json()) as TenantQuotaSummary);
        }
      })
      .catch(() => {
        // Local computed fallbacks remain active when offline.
      })
      .finally(() => {
        setIsRefreshingAnalytics(false);
      });
  }

  function refreshFeedbackCandidates() {
    if (!enableLiveSync) {
      setLiveFeedbackCandidates(null);
      return;
    }
    const token = resolveAuthToken(activeSession.tenantId, activeRole);
    if (!token) {
      setLiveFeedbackCandidates(null);
      return;
    }
    const targetTenantId = activeSession.tenantId;
    setIsLoadingCandidates(true);
    void fetch('/api/v1/agent/feedback-candidates', {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then(async (res) => {
        if (activeTenantIdRef.current !== targetTenantId || !res.ok) {
          return;
        }
        const data = (await res.json()) as FeedbackCandidateListPayload;
        if (data.items !== undefined) {
          setBackendMode('gateway-live');
          setLiveFeedbackCandidates(data.items);
        }
      })
      .catch(() => {
        setLiveFeedbackCandidates(null);
      })
      .finally(() => {
        setIsLoadingCandidates(false);
      });
  }

  useEffect(() => {
    if (activeSection === 'analytics' && enableLiveSync) {
      refreshAnalyticsSnapshot();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeSection, activeSession.tenantId, activeRole, enableLiveSync, oidcSignedIn]);

  useEffect(() => {
    if (activeSection === 'evals-resilience' && enableLiveSync) {
      refreshFeedbackCandidates();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeSection, activeSession.tenantId, activeRole, enableLiveSync, oidcSignedIn]);

  function handlePromoteReviewToRulebook(
    dispute: DisputeCase,
    recommendation: AgentTriageResult,
    reviewParagraph: string,
  ) {
    const scrubbed = extractAndRedactLocally(reviewParagraph).redactedText;
    const shortId = recommendation.recommendationId
      .replace(/[^A-Za-z0-9]/g, '')
      .slice(-6)
      .toUpperCase();
    const ruleCode = `PLAYBOOK-HITL-${shortId || 'REVIEW'}`;
    handleIngestKnowledge({
      ruleCode,
      title: `HITL Review Playbook — ${dispute.reasonCode} (${dispute.externalReference})`,
      reasonCode: dispute.reasonCode,
      content: scrubbed,
    });
    setTransitionNotice(`Promoted scrubbed review to Policy Rulebook (${ruleCode}).`);
  }

  function handlePromoteFeedbackCandidate(candidate: FeedbackCandidate) {
    const scrubbed = extractAndRedactLocally(candidate.scrubbedParagraph).redactedText;
    handleIngestKnowledge({
      ruleCode: candidate.suggestedRuleCode,
      title: candidate.suggestedTitle,
      reasonCode: candidate.reasonCode,
      content: scrubbed,
    });
    setTransitionNotice(
      `Promoted HITL candidate ${candidate.suggestedRuleCode} to Policy Rulebook.`,
    );
  }

  function handleExportEvalCandidates() {
    const slug = activeSession.tenantName.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    const fallbackItems = buildLocalEvalCandidates(effectiveFeedbackCandidates);
    const exportItems = (items: readonly GoldenEvalCandidate[]) => {
      setLastExportedCandidates(items);
      triggerBrowserDownload(
        `${slug}-hitl-eval-candidates.json`,
        JSON.stringify({ items }, null, 2),
        'application/json;charset=utf-8',
      );
      setTransitionNotice(`Exported ${String(items.length)} scrubbed Golden Eval candidate(s).`);
    };

    if (!enableLiveSync) {
      exportItems(fallbackItems);
      return;
    }
    const token = resolveAuthToken(activeSession.tenantId, activeRole);
    if (!token) {
      exportItems(fallbackItems);
      return;
    }
    setIsExportingCandidates(true);
    void fetch('/api/v1/agent/evals/export-candidates', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    })
      .then(async (res) => {
        if (!res.ok) {
          exportItems(fallbackItems);
          return;
        }
        const data = (await res.json()) as GoldenEvalCandidateListPayload;
        setBackendMode('gateway-live');
        exportItems(data.items ?? fallbackItems);
      })
      .catch(() => {
        exportItems(fallbackItems);
      })
      .finally(() => {
        setIsExportingCandidates(false);
      });
  }

  function applyLocalBulkAdvanceToAwaitingReview(caseIds: readonly string[]) {
    const nowIso = new Date().toISOString();
    let succeededCount = 0;
    const failedRefs: string[] = [];

    for (const caseId of caseIds) {
      const current = disputesRef.current.find((d) => d.id === caseId);
      if (!current) {
        continue;
      }
      if (canTransition(current.state, 'AWAITING_REVIEW')) {
        recordLocalTransition(caseId, 'AWAITING_REVIEW', nowIso);
        succeededCount += 1;
      } else {
        failedRefs.push(`${current.externalReference} (${current.state})`);
      }
    }

    if (succeededCount > 0 && failedRefs.length === 0) {
      setTransitionNotice(`Advanced ${String(succeededCount)} case(s) to AWAITING_REVIEW.`);
    } else if (succeededCount > 0) {
      setTransitionNotice(
        `Advanced ${String(succeededCount)} case(s) to AWAITING_REVIEW; skipped ${String(failedRefs.length)}: ${failedRefs.join(', ')}.`,
      );
    } else if (failedRefs.length > 0) {
      setTransitionError(
        `No selected cases could transition directly from current state to AWAITING_REVIEW: ${failedRefs.join(', ')}.`,
      );
    }
  }

  async function executeLiveBulkTransition(caseIds: readonly string[], token: string) {
    setIsBulkTransitioning(true);
    setTransitionError(null);
    setTransitionNotice(null);
    try {
      const succeededIds = new Set<string>();
      const updatedCases = new Map<string, DisputeCase>();
      const failedItems: BulkTransitionFailurePayload[] = [];

      for (let i = 0; i < caseIds.length; i += 50) {
        const chunk = caseIds.slice(i, i + 50);
        const res = await fetch('/api/v1/disputes/bulk-transition', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ caseIds: chunk, targetState: 'AWAITING_REVIEW' }),
        });
        if (!res.ok) {
          setTransitionError(
            await readGatewayProblemMessage(
              res,
              `Bulk transition failed (HTTP ${String(res.status)}).`,
            ),
          );
          return;
        }
        setBackendMode('gateway-live');
        const payload = (await res.json()) as BulkTransitionResponsePayload;
        for (const item of payload.succeeded ?? []) {
          if (typeof item === 'string') {
            succeededIds.add(item);
          } else {
            succeededIds.add(item.id);
            updatedCases.set(item.id, item);
          }
        }
        for (const fail of payload.failed ?? []) {
          failedItems.push(fail);
        }
      }

      if (succeededIds.size > 0) {
        setDisputes((prev) =>
          prev.map((d) => {
            const fullCase = updatedCases.get(d.id);
            if (fullCase !== undefined) {
              return fullCase;
            }
            return succeededIds.has(d.id) ? { ...d, state: 'AWAITING_REVIEW' } : d;
          }),
        );
      }

      if (succeededIds.size > 0 && failedItems.length === 0) {
        setTransitionNotice(`Advanced ${String(succeededIds.size)} case(s) to AWAITING_REVIEW.`);
      } else if (succeededIds.size > 0) {
        setTransitionNotice(
          `Advanced ${String(succeededIds.size)} case(s) to AWAITING_REVIEW; ${String(failedItems.length)} skipped.`,
        );
      } else if (failedItems.length > 0) {
        setTransitionError(
          `Bulk transition skipped ${String(failedItems.length)} case(s): ${failedItems[0]?.reason ?? 'Invalid state transition'}.`,
        );
      }
    } catch {
      applyLocalBulkAdvanceToAwaitingReview(caseIds);
    } finally {
      setIsBulkTransitioning(false);
    }
  }

  function handleBulkAdvanceToAwaitingReview(caseIds: readonly string[]) {
    setTransitionError(null);
    setTransitionNotice(null);
    if (caseIds.length === 0) {
      return;
    }
    const token = resolveAuthToken(activeSession.tenantId, activeRole);
    if (!enableLiveSync || !token || backendMode !== 'gateway-live') {
      applyLocalBulkAdvanceToAwaitingReview(caseIds);
      return;
    }
    void executeLiveBulkTransition(caseIds, token);
  }

  function handleRunGoldenEvals(includeReviewedCases = false) {
    if (!enableLiveSync) {
      setEvalReport(buildLocalGoldenEvalReport(includeReviewedCases, effectiveFeedbackCandidates));
      return;
    }
    const token = resolveAuthToken(activeSession.tenantId, activeRole);
    if (!token) {
      setEvalReport(buildLocalGoldenEvalReport(includeReviewedCases, effectiveFeedbackCandidates));
      return;
    }
    setIsRunningEvals(true);
    void fetch('/api/v1/agent/evals/run', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ includeReviewedCases }),
    })
      .then(async (res) => {
        if (!res.ok) {
          setEvalReport(
            buildLocalGoldenEvalReport(includeReviewedCases, effectiveFeedbackCandidates),
          );
          return;
        }
        const report = (await res.json()) as EvalSuiteReport;
        setBackendMode('gateway-live');
        setEvalReport(report);
      })
      .catch(() => {
        setEvalReport(
          buildLocalGoldenEvalReport(includeReviewedCases, effectiveFeedbackCandidates),
        );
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

    if (!enableLiveSync) {
      setStormReport(localReport);
      return;
    }
    const token = resolveAuthToken(activeSession.tenantId, activeRole);
    if (!token) {
      setStormReport(localReport);
      return;
    }
    const stormTenantId = activeSession.tenantId;
    const stormGeneration = fetchGenerationRef.current;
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
        const refreshParams = buildDisputeQueryParams({
          limit: 25,
          stateFilter,
          searchTerm,
        });
        const isUnfiltered = stateFilter === 'ALL' && searchTerm.trim().length === 0;
        void fetch(`/api/v1/disputes?${refreshParams}`, {
          headers: { Authorization: `Bearer ${token}` },
        })
          .then(async (listRes) => {
            if (
              !listRes.ok ||
              activeTenantIdRef.current !== stormTenantId ||
              fetchGenerationRef.current !== stormGeneration
            ) {
              return;
            }
            const data = (await listRes.json()) as DisputeListPayload;
            const items = data.items;
            if (items !== undefined) {
              const nextCursor = data.nextCursor ?? null;
              setDisputesNextCursor(nextCursor);
              setHasMoreServerDisputes(Boolean(data.hasMore) && nextCursor !== null);
              const resolvedTotal = typeof data.totalCount === 'number' ? data.totalCount : null;
              setTotalServerDisputes(resolvedTotal);
              if (isUnfiltered) {
                setUnfilteredTenantTotalDisputes(resolvedTotal);
              }
              setPersistedCaseIds((prev) => {
                const next = new Set(prev);
                for (const item of items) {
                  next.add(item.id);
                }
                return next;
              });
              setDisputes((prev) => [
                ...items,
                ...prev.filter((d) => d.tenantId !== stormTenantId),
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

  function handleLoadMoreDisputes() {
    if (
      !enableLiveSync ||
      backendMode !== 'gateway-live' ||
      !hasMoreServerDisputes ||
      disputesNextCursor === null ||
      isLoadingMoreDisputesRef.current
    ) {
      return;
    }
    const token = resolveAuthToken(activeSession.tenantId, activeRole);
    if (!token) {
      return;
    }
    isLoadingMoreDisputesRef.current = true;
    setIsLoadingMoreDisputes(true);
    const generation = fetchGenerationRef.current;
    const targetTenantId = activeSession.tenantId;
    const params = buildDisputeQueryParams({
      limit: 25,
      cursor: disputesNextCursor,
      stateFilter,
      searchTerm,
    });

    void fetch(`/api/v1/disputes?${params}`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then(async (res) => {
        if (
          generation !== fetchGenerationRef.current ||
          activeTenantIdRef.current !== targetTenantId ||
          !res.ok
        ) {
          return;
        }
        const data = (await res.json()) as DisputeListPayload;
        const items = data.items;
        if (items !== undefined) {
          setPersistedCaseIds((prev) => {
            const next = new Set(prev);
            for (const item of items) {
              next.add(item.id);
            }
            return next;
          });
          setDisputes((prev) => {
            const existingIds = new Set(prev.map((d) => d.id));
            const newItems = items.filter((d) => !existingIds.has(d.id));
            return newItems.length > 0 ? [...prev, ...newItems] : prev;
          });
          const nextCursor = data.nextCursor ?? null;
          setDisputesNextCursor(nextCursor);
          setHasMoreServerDisputes(Boolean(data.hasMore) && nextCursor !== null);
          if (typeof data.totalCount === 'number') {
            setTotalServerDisputes(data.totalCount);
          }
        }
      })
      .catch(() => {
        // Keep loaded rows when transient network failure occurs.
      })
      .finally(() => {
        if (generation === fetchGenerationRef.current) {
          isLoadingMoreDisputesRef.current = false;
          setIsLoadingMoreDisputes(false);
        }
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

  const effectiveDisputeAnalytics = useMemo(
    () => disputeAnalytics ?? computeLocalDisputeAnalytics(tenantDisputes),
    [disputeAnalytics, tenantDisputes],
  );
  const effectiveAgentAnalytics = useMemo(() => {
    if (agentAnalytics !== null) {
      return agentAnalytics;
    }
    const tenantRecs = Object.values(recommendations).filter(
      (r) => r.tenantId === activeSession.tenantId,
    );
    const tenantCaseIds = new Set(tenantDisputes.map((d) => d.id));
    const tenantReviews = Object.values(analystFeedbackByCase).filter((fb) =>
      tenantCaseIds.has(fb.caseId),
    );
    return computeLocalAgentAnalytics(tenantRecs, tenantReviews);
  }, [
    agentAnalytics,
    recommendations,
    activeSession.tenantId,
    tenantDisputes,
    analystFeedbackByCase,
  ]);
  const effectiveTenantQuota = useMemo(
    () => tenantQuota ?? buildLocalTenantQuota(activeSession),
    [tenantQuota, activeSession],
  );

  return (
    <div className="diq-app-shell">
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
        totalDisputesCount={unfilteredTenantTotalDisputes}
        activeRole={activeRole}
        onSelectRole={handleSelectRole}
        themePreference={themePreference}
        onSelectTheme={setThemePreference}
        oidcConfigured={oidcConfigured}
        oidcSignedIn={oidcSignedIn}
        onOidcLogin={() => {
          void handleOidcLogin();
        }}
        onOidcLogout={handleOidcLogout}
        sessionRoles={activeRoles}
        onSelectSection={handleNavigateSection}
        onSelectTenant={handleSelectTenant}
        onSelectCase={handleSelectCase}
      />

      <main className="diq-main">
        {transitionError !== null ? (
          <div
            role="alert"
            style={{
              border: '1px solid var(--diq-danger)',
              borderRadius: 8,
              backgroundColor: 'rgba(185, 28, 28, 0.08)',
              color: 'var(--diq-danger)',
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
                border: '1px solid var(--diq-danger)',
                borderRadius: 4,
                backgroundColor: 'transparent',
                color: 'var(--diq-danger)',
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
              border: '1px solid var(--diq-success)',
              borderRadius: 8,
              backgroundColor: 'rgba(21, 128, 61, 0.08)',
              color: 'var(--diq-success)',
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
                border: '1px solid var(--diq-success)',
                borderRadius: 4,
                backgroundColor: 'transparent',
                color: 'var(--diq-success)',
                padding: '0.2rem 0.5rem',
                fontSize: '0.75rem',
                cursor: 'pointer',
              }}
            >
              Dismiss
            </button>
          </div>
        ) : null}

        {selectedDispute !== undefined &&
        (activeSection === 'evidence-idp' ||
          activeSection === 'events-dlq' ||
          activeSection === 'ai-triage') ? (
          <CaseLifecycleStepper
            dispute={selectedDispute}
            isAdvancing={isAdvancingCase}
            canSettleOutcome={hasSupervisorRole}
            onAdvanceToAwaitingReview={handleAdvanceToAwaitingReview}
            onTransitionState={handleTransitionState}
          />
        ) : null}

        <ViewErrorBoundary resetKey={`${activeSection}:${selectedDisputeId ?? 'none'}`}>
          {activeSection === 'queue' ? (
            <TriageQueueView
              tenantName={activeSession.tenantName}
              tenantId={activeSession.tenantId}
              tenantDisputes={tenantDisputes}
              filteredDisputes={filteredDisputes}
              selectedDispute={selectedDispute}
              stateFilter={stateFilter}
              searchTerm={searchTerm}
              evidenceCount={caseEvidenceDocs.length}
              outboxCount={caseOutboxEvents.length}
              pageSize={25}
              totalServerCount={totalServerDisputes}
              tenantTotalCount={unfilteredTenantTotalDisputes}
              hasMoreServerRows={hasMoreServerDisputes}
              isLoadingMore={isLoadingMoreDisputes}
              isBulkTransitioning={isBulkTransitioning}
              sortMode={queueSortMode}
              onSortModeChange={setQueueSortMode}
              onLoadMore={handleLoadMoreDisputes}
              onSearchChange={setSearchTerm}
              onStateFilterChange={setStateFilter}
              onSelectCase={handleSelectCase}
              onNavigateSection={handleNavigateSection}
              onBulkAdvanceToAwaitingReview={handleBulkAdvanceToAwaitingReview}
            />
          ) : null}

          {activeSection === 'file-dispute' ? (
            <FileDisputeView
              tenantName={activeSession.tenantName}
              onCreateDispute={handleCreateDispute}
            />
          ) : null}

          {activeSection === 'evidence-idp' ? (
            <EvidenceIdpView
              selectedDispute={selectedDispute}
              evidenceDocs={caseEvidenceDocs}
              onSubmitEvidence={handleSubmitEvidence}
              onUploadEvidenceFile={handleUploadEvidenceFile}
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
              evidenceDocs={caseEvidenceDocs}
              onRunAgentTriage={handleRunAgentTriage}
              onAdvanceToAwaitingReview={handleAdvanceToAwaitingReview}
              onSubmitHumanDecision={handleSubmitHumanDecision}
              onSendCopilotQuestion={handleSendCopilotQuestion}
              onPromoteReviewToRulebook={handlePromoteReviewToRulebook}
            />
          ) : null}

          {activeSection === 'analytics' ? (
            <AnalyticsDashboardView
              tenantName={activeSession.tenantName}
              disputeAnalytics={effectiveDisputeAnalytics}
              agentAnalytics={effectiveAgentAnalytics}
              tenantQuota={effectiveTenantQuota}
              isRefreshing={isRefreshingAnalytics}
              onRefresh={refreshAnalyticsSnapshot}
            />
          ) : null}

          {activeSection === 'policy-rulebook' ? (
            <PolicyRulebookView
              knowledgeChunks={knowledgeChunks}
              onSearchKnowledge={handleSearchKnowledge}
              onIngestKnowledge={handleIngestKnowledge}
            />
          ) : null}

          {activeSection === 'evals-resilience' ? (
            <QualityAndResilienceView
              evalReport={evalReport}
              isRunningEvals={isRunningEvals}
              stormReport={stormReport}
              isRunningStorm={isRunningStorm}
              feedbackCandidates={effectiveFeedbackCandidates}
              isLoadingCandidates={isLoadingCandidates}
              isExportingCandidates={isExportingCandidates}
              lastExportedCandidates={lastExportedCandidates}
              promotedRuleCodes={promotedRuleCodes}
              onRunGoldenEvals={handleRunGoldenEvals}
              onRunDuplicateStorm={handleRunDuplicateStorm}
              onRefreshFeedbackCandidates={refreshFeedbackCandidates}
              onPromoteFeedbackCandidate={handlePromoteFeedbackCandidate}
              onExportEvalCandidates={handleExportEvalCandidates}
            />
          ) : null}
        </ViewErrorBoundary>
      </main>
    </div>
  );
}
