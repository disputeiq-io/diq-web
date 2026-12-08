export type DisputeState =
  | 'FILED'
  | 'EVIDENCE_COLLECTION'
  | 'AI_TRIAGE'
  | 'AWAITING_REVIEW'
  | 'RESPONDED'
  | 'ACCEPTED_LIABILITY'
  | 'WON'
  | 'LOST'
  | 'EXPIRED';

export type DocumentType =
  'RECEIPT' | 'TRACKING' | 'TERMS_OF_SERVICE' | 'MERCHANT_REBUTTAL' | 'CARDHOLDER_STATEMENT';

export type WorkspaceSection =
  | 'queue'
  | 'file-dispute'
  | 'evidence-idp'
  | 'events-dlq'
  | 'ai-triage'
  | 'policy-rulebook'
  | 'evals-resilience'
  | 'analytics';

export type SseConnectionState = 'connecting' | 'connected' | 'local-only';

export interface DisputeCase {
  readonly id: string;
  readonly tenantId: string;
  readonly externalReference: string;
  readonly cardNetwork: string;
  readonly reasonCode: string;
  readonly amountCents: number;
  readonly currency: string;
  readonly merchantName: string;
  readonly cardholderClaim: string;
  readonly state: DisputeState;
  readonly responseDeadline: string;
  readonly createdAt: string;
}

export interface CreateDisputeRequest {
  readonly externalReference: string;
  readonly cardNetwork: string;
  readonly reasonCode: string;
  readonly amountCents: number;
  readonly currency: string;
  readonly merchantName: string;
  readonly cardholderClaim: string;
}

export interface DisputePreset {
  readonly id: string;
  readonly label: string;
  readonly badge: string;
  readonly externalReferencePrefix: string;
  readonly cardNetwork: string;
  readonly reasonCode: string;
  readonly amountCents: number;
  readonly merchantName: string;
  readonly cardholderClaim: string;
}

export interface EvidencePreset {
  readonly id: string;
  readonly label: string;
  readonly documentType: DocumentType;
  readonly fileName: string;
  readonly rawText: string;
}

export type AnalystRole = 'TEAM_LEAD' | 'DISPUTE_ANALYST';

export type ThemePreference = 'system' | 'light' | 'dark';

export interface TenantSession {
  readonly tenantId: string;
  readonly tenantName: string;
  readonly analystEmail: string;
  readonly role: string;
  readonly roles?: readonly string[];
}

export interface CaseOutboxEvent {
  readonly eventId: string;
  readonly tenantId: string;
  readonly caseId: string;
  readonly eventType: string;
  readonly topic: string;
  readonly payloadJson: string;
  readonly status: string;
  readonly createdAt: string;
}

export interface EvidenceDocument {
  readonly id: string;
  readonly tenantId: string;
  readonly caseId: string;
  readonly documentType: DocumentType;
  readonly fileName: string;
  readonly objectKey: string;
  readonly redactedText: string;
  readonly maskedPanCount: number;
  readonly piiRedactedCount: number;
  readonly extractedFields: Readonly<Record<string, string>>;
  readonly createdAt: string;
}

export interface TimelineEvent {
  readonly eventId: string;
  readonly tenantId: string;
  readonly caseId: string;
  readonly topic: string;
  readonly summary: string;
  readonly payloadJson: string;
  readonly occurredAt: string;
  readonly ingestedAt: string;
}

export interface DeadLetterMessage {
  readonly dlqId: string;
  readonly tenantId: string;
  readonly consumerGroup: string;
  readonly originalTopic: string;
  readonly dlqTopic: string;
  readonly eventId: string;
  readonly payloadJson: string;
  readonly failureReason: string;
  readonly failedAt: string;
  readonly replayCount: number;
  readonly lastReplayedAt: string | null;
}

export interface KnowledgeChunkItem {
  readonly id: string;
  readonly tenantId: string;
  readonly ruleCode: string;
  readonly title: string;
  readonly network: string;
  readonly reasonCode: string;
  readonly sourceType: string;
  readonly headingPath: string;
  readonly content: string;
  readonly rrfScore?: number | null;
  readonly cosineScore?: number | null;
  readonly lexicalScore?: number | null;
}

export interface AgentStepTrace {
  readonly node: string;
  readonly status: 'COMPLETED' | 'FLAGGED';
  readonly summary: string;
  readonly durationMs: number;
}

export interface AgentCitation {
  readonly ruleCode: string;
  readonly title: string;
  readonly snippet: string;
}

export interface AgentTriageResult {
  readonly recommendationId: string;
  readonly tenantId: string;
  readonly caseId: string;
  readonly reasonCode: string;
  readonly decision: 'RECOMMEND_REPRESENTMENT' | 'REQUEST_MORE_EVIDENCE' | 'ACCEPT_LIABILITY';
  readonly confidenceScore: number;
  readonly groundednessScore: number;
  readonly citationPrecision: number;
  readonly promptVersion: string;
  readonly evidenceGaps: readonly string[];
  readonly representmentDraft: string;
  readonly citations: readonly AgentCitation[];
  readonly stepTraces: readonly AgentStepTrace[];
  readonly createdAt: string;
  readonly analystReview?: AnalystFeedbackRecord | null;
}

export type AnalystFeedbackAction =
  'ACCEPTED_AS_IS' | 'EDITED_BY_ANALYST' | 'REJECTED_LIABILITY_ACCEPTED';

export interface AnalystFeedbackRecord {
  readonly reviewId?: string;
  readonly caseId: string;
  readonly recommendationId: string;
  readonly action: AnalystFeedbackAction;
  readonly targetState: 'RESPONDED' | 'ACCEPTED_LIABILITY';
  readonly originalDraft: string;
  readonly finalDraft: string;
  readonly wasEdited: boolean;
  readonly charDelta: number;
  readonly reviewerId?: string;
  readonly submittedAt: string;
}

export interface CopilotMessage {
  readonly id: string;
  readonly role: 'analyst' | 'copilot';
  readonly content: string;
  readonly citations: readonly AgentCitation[];
  readonly groundednessScore?: number;
  readonly redactedTokensCount?: number;
  readonly streaming?: boolean;
  readonly createdAt: string;
}

export interface EvalCaseResult {
  readonly caseKey: string;
  readonly expectedDecision: string;
  readonly actualDecision: string;
  readonly decisionMatched: boolean;
  readonly expectedRuleRetrieved: boolean;
  readonly citationPrecision: number;
  readonly groundednessScore: number;
}

export interface EvalSuiteReport {
  readonly totalCases: number;
  readonly decisionAccuracy: number;
  readonly retrievalRecallAt5: number;
  readonly citationPrecision: number;
  readonly averageGroundedness: number;
  readonly passedGate: boolean;
  readonly caseResults: readonly EvalCaseResult[];
}

export interface StormSimulationReport {
  readonly uniqueDisputes: number;
  readonly totalAttempts: number;
  readonly createdOrReplayedSuccesses: number;
  readonly distinctCaseIdsObserved: number;
  readonly durationMs: number;
  readonly executedOnVirtualThreads: boolean;
}

export interface FeedbackCandidate {
  readonly reviewId: string;
  readonly recommendationId: string;
  readonly caseId: string;
  readonly reasonCode: string;
  readonly action: AnalystFeedbackAction;
  readonly suggestedRuleCode: string;
  readonly suggestedTitle: string;
  readonly scrubbedParagraph: string;
  readonly charDelta: number;
  readonly submittedAt: string;
}

export interface GoldenEvalCandidate {
  readonly caseKey: string;
  readonly reasonCode: string;
  readonly expectedDecision: string;
  readonly expectedRuleCode: string;
  readonly scrubbedDraft: string;
  readonly reviewerAction: AnalystFeedbackAction;
}

export interface DisputeAnalyticsSummary {
  readonly totalCases: number;
  readonly openCases: number;
  readonly wonCases: number;
  readonly lostCases: number;
  readonly respondedCases: number;
  readonly acceptedLiabilityCases: number;
  readonly expiredCases: number;
  readonly recoveryRate: number;
  readonly recoveredAmountCents: number;
  readonly openExposureAmountCents: number;
  readonly totalAmountCents: number;
  readonly overdueOpenCases: number;
  readonly dueWithin24hCases: number;
  readonly stateCounts: Readonly<Record<string, number>>;
}

export interface AgentAnalyticsSummary {
  readonly totalRecommendations: number;
  readonly totalReviews: number;
  readonly acceptedAsIsCount: number;
  readonly editedByAnalystCount: number;
  readonly rejectedLiabilityCount: number;
  readonly analystEditRate: number;
  readonly averageGroundedness: number;
  readonly averageCitationPrecision: number;
  readonly averageConfidence: number;
  readonly estimatedTokensConsumed: number;
}

export interface TenantQuotaSummary {
  readonly id: string;
  readonly slug: string;
  readonly displayName: string;
  readonly plan: string;
  readonly requestsPerMinute: number;
  readonly monthlyTokenBudget: number;
  readonly active: boolean;
  readonly createdAt: string;
}
