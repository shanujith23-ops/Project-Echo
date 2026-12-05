export type UserRole = 'Admin' | 'Manager' | 'Member' | 'Viewer';

export interface SessionUser {
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  isDemoJudge: boolean;
  workspaceId: string;
}

export interface Workspace {
  id: string;
  name: string;
  description: string;
  isDemo: boolean;
  createdAt: string;
}

export interface Citation {
  chunkId: string;
  docId: string;
  docTitle: string;
  filename: string;
  project: string;
  pageNumber?: number;
  snippet: string;
  similarityScore?: number;
}

export interface EchoDocument {
  id: string;
  workspaceId: string;
  title: string;
  filename: string;
  fileType: 'pdf' | 'docx' | 'txt' | 'manual';
  project: string;
  department: string;
  category: string;
  version: number;
  supersedesDocId?: string;
  restricted: boolean;
  isSimulatedDemo: boolean;
  rawText: string;
  pageCount: number;
  chunkCount: number;
  status: 'processing' | 'indexed' | 'error';
  errorMessage?: string;
  retrievalCount: number;
  uploadedBy: string;
  createdAt: string;
}

export interface DocumentChunk {
  id: string;
  workspaceId: string;
  docId: string;
  docTitle: string;
  filename: string;
  project: string;
  department: string;
  pageNumber?: number;
  chunkIndex: number;
  text: string;
  tokenEstimate: number;
  embedding: number[];
  embeddingModel?: string;
  restricted: boolean;
  isSimulatedDemo: boolean;
  createdAt: string;
}

export type ExtractedEntityType =
  | 'project'
  | 'person'
  | 'decision'
  | 'problem'
  | 'solution'
  | 'proposal'
  | 'commitment'
  | 'event'
  | 'outcome'
  | 'relationship';

export interface ExtractedEntity {
  id: string;
  workspaceId: string;
  type: ExtractedEntityType;
  name: string;
  summary: string;
  project: string;
  department: string;
  dateRecorded: string;
  status: string;
  ownerOrRole: string;
  confidence: 'High' | 'Medium' | 'Low';
  sourceDocId: string;
  sourceDocTitle: string;
  sourceChunkIds: string[];
  version: number;
  supersedesEntityId?: string;
  conflictsWithEntityId?: string;
  relatedTargetName?: string;
  relationLabel?: string;
  isSimulatedDemo: boolean;
  createdAt: string;
}

export interface MemoryConflict {
  id: string;
  workspaceId: string;
  title: string;
  description: string;
  conflictType: 'contradiction' | 'outdated_info' | 'timeline_shift' | 'budget_change';
  docAId: string;
  docATitle: string;
  docAExcerpt: string;
  docBId: string;
  docBTitle: string;
  docBExcerpt: string;
  status: 'Open' | 'Verified' | 'Dismissed';
  label: string;
  isSimulatedDemo: boolean;
  createdAt: string;
}

export interface UnmadeDecision {
  id: string;
  workspaceId: string;
  title: string;
  project: string;
  department: string;
  originalDiscussionDate: string;
  sourceDocId: string;
  sourceDocTitle: string;
  sourceChunkIds: string[];
  whyUnresolved: string;
  explicitPeopleOrTeams: string[];
  suggestedNextAction: string;
  status: 'Pending' | 'Under Review' | 'Resolved' | 'Dismissed';
  assignedTo?: string;
  resolutionNote?: string;
  isSimulatedDemo: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ResurrectionItem {
  id: string;
  workspaceId: string;
  originalIdea: string;
  project: string;
  department: string;
  originalDate: string;
  rejectionReason: string;
  constraintsAtTime: string[];
  sourceDocId: string;
  sourceDocTitle: string;
  sourceChunkIds: string[];
  whatChanged?: string;
  whyItMattersNow?: string;
  triggerDocId?: string;
  triggerDocTitle?: string;
  evidenceNote: string;
  uncertaintyNote: string;
  status: 'Dormant' | 'Flagged' | 'Reconsidered' | 'Not Relevant';
  isSimulatedDemo: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface RegretAssessment {
  id: string;
  workspaceId: string;
  proposalTitle: string;
  proposalText: string;
  project: string;
  relatedHistoricalDecision: string;
  relatedOutcomeSummary: string;
  potentialRisk: string;
  severity: 'Low' | 'Medium' | 'High';
  severityExplanation: string;
  evidenceStrength: 'Weak' | 'Moderate' | 'Strong';
  suggestedMitigation: string;
  citations: Citation[];
  status: 'Pending Review' | 'Accepted Warning' | 'Dismissed';
  userAssessmentNote?: string;
  isSimulatedDemo: boolean;
  createdAt: string;
}

export type ConsequenceStage =
  | 'Proposed'
  | 'Reviewed'
  | 'Accepted'
  | 'Rejected'
  | 'Modified'
  | 'Implemented'
  | 'Outcome Recorded'
  | 'Lesson Preserved';

export interface ConsequenceOutcome {
  result: 'Success' | 'Mixed' | 'Failure' | 'Unknown';
  measurableResults: string;
  advantages: string;
  disadvantages: string;
  unexpectedConsequences: string;
  lessonsLearned: string;
  evidenceType: 'correlation observed' | 'causation believed' | 'unknown';
  supportingDocIds: string[];
  confirmedBy: string;
  confirmedAt: string;
}

export interface ConsequenceRecord {
  id: string;
  workspaceId: string;
  title: string;
  project: string;
  department: string;
  description: string;
  lifecycleStage: ConsequenceStage;
  decisionType: 'AI-Extracted' | 'Manual' | 'Module Recommendation';
  sourceModule?: string;
  ownerRole: string;
  proposedDate: string;
  sourceDocId?: string;
  sourceDocTitle?: string;
  sourceChunkIds?: string[];
  outcome?: ConsequenceOutcome;
  embedding?: number[];
  embeddingModel?: string;
  isSimulatedDemo: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface UnifiedInsightReport {
  id: string;
  workspaceId: string;
  triggerType: 'document' | 'proposal' | 'issue';
  triggerTitle: string;
  project: string;
  sourceDocId?: string;
  sourceDocTitle?: string;
  currentSituation: string;
  historicalConnections: string[];
  unresolvedDecisions: string[];
  recoveredOpportunities: string[];
  potentialRisks: string[];
  previousOutcomes: string[];
  recommendedNextSteps: string[];
  citations: Citation[];
  confidence: 'High' | 'Medium' | 'Low';
  isSimulatedDemo: boolean;
  createdAt: string;
}

export interface ProactiveMatch {
  title: string;
  historicalProject: string;
  relevanceReason: string;
  whatWasDoneThen: string;
  outcomeIfRecorded: string;
  citations: Citation[];
}

export interface ProactiveDiscoveryResult {
  id: string;
  workspaceId: string;
  queryIssue: string;
  currentProject: string;
  matches: ProactiveMatch[];
  createdAt: string;
}

export interface AssistantStructuredAnswer {
  answer: string;
  extractedFacts: string[];
  aiInterpretation: string;
  recommendation: string;
  userConfirmedOutcomes: string[];
  citations: Citation[];
  evidenceLevel: 'strong' | 'partial' | 'none';
}

export interface ChatMessage {
  id: string;
  workspaceId: string;
  role: 'user' | 'assistant';
  content: string;
  structured?: AssistantStructuredAnswer;
  feedback?: 'up' | 'down';
  createdAt: string;
}

export interface EvalQuestionResult {
  id: string;
  question: string;
  category: 'in_scope' | 'out_of_scope';
  expectedDocTitle?: string;
  retrievalHit: boolean;
  citationValidityRate: number;
  groundednessRate: number;
  refusalAccurate: boolean;
  evidenceLevel: 'strong' | 'partial' | 'none';
  answerSnippet: string;
  claimsChecked: Array<{ claim: string; supported: boolean }>;
}

export interface EvalRun {
  id: string;
  workspaceId: string;
  runAt: string;
  model: string;
  embedModel: string;
  totalQuestions: number;
  retrievalHitRate: number;
  citationValidityRate: number;
  groundednessRate: number;
  refusalAccuracyRate: number;
  strategyVersion?: number;
  strategyLabel?: string;
  results: EvalQuestionResult[];
}

export interface AdaptationStrategyConfig {
  version: number;
  updatedAt: string;
  similarityThreshold: number;
  retrievalTopK: number;
  outcomeTopK: number;
  lexicalBoostWeight: number;
  queryExpansionEnabled: boolean;
  strictGroundingMode: boolean;
  responseDirectives: string[];
}

export interface AdaptationWeakness {
  category:
    | 'retrieval_miss'
    | 'unsupported_claim'
    | 'citation_error'
    | 'refusal_error'
    | 'user_feedback';
  severity: 'High' | 'Medium' | 'Low';
  summary: string;
  evidenceCount: number;
  affectedQuestions: string[];
}

export interface AdaptationStrategyChange {
  parameter: string;
  before: string;
  after: string;
  reason: string;
}

export interface AdaptationMetricsSnapshot {
  evalRunId?: string;
  evaluatedAt: string;
  retrievalHitRate: number;
  citationValidityRate: number;
  groundednessRate: number;
  refusalAccuracyRate: number;
  feedbackUp: number;
  feedbackDown: number;
}

export interface AdaptationHistoryEntry {
  id: string;
  workspaceId: string;
  createdAt: string;
  triggerType: 'feedback_adaptation' | 'reset_baseline';
  sourceEvalRunId?: string;
  weaknessesIdentified: AdaptationWeakness[];
  improvementStrategies: string[];
  changesApplied: AdaptationStrategyChange[];
  rationaleSummary: string;
  beforeStrategy: AdaptationStrategyConfig;
  afterStrategy: AdaptationStrategyConfig;
  baselineMetrics: AdaptationMetricsSnapshot | null;
  postAdaptationMetrics?: AdaptationMetricsSnapshot | null;
}

export interface SystemStatus {
  geminiConfigured: boolean;
  geminiModel: string;
  geminiEmbedModel: string;
  adaptionConfigured: boolean;
  firebaseConfigured: boolean;
  storageMode: string;
  appUrl: string;
}

export interface NotificationItem {
  id: string;
  title: string;
  detail: string;
  module: string;
  createdAt: string;
  read: boolean;
}

export type AdaptionSourceCategory =
  | 'qa'
  | 'consequences'
  | 'unmade_decisions'
  | 'resurrections'
  | 'discoveries';

export interface AdaptionDatasetRow {
  id: string;
  prompt: string;
  completion: string;
  context: string;
  category: AdaptionSourceCategory;
  project: string;
  sourceDocId?: string;
  sourceDocTitle?: string;
  redactionCount: number;
  included: boolean;
}

export interface AdaptionEvaluationQuality {
  grade_before?: string | null;
  grade_after?: string | null;
  score_before?: number | null;
  score_after?: number | null;
  percentile_after?: number | null;
  improvement_percent?: number | null;
}

export interface AdaptionDatasetProgress {
  percent?: number | null;
  processed_rows?: number | null;
  total_rows?: number | null;
}

export interface AdaptionDatasetRecord {
  id: string;
  workspaceId: string;
  name: string;
  description: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  sourceCategories: AdaptionSourceCategory[];
  excludedRestrictedCount: number;
  totalRedactions: number;
  rows: AdaptionDatasetRow[];
  localState: 'draft' | 'uploading' | 'submitted' | 'adapting' | 'augmenting' | 'succeeded' | 'failed';
  adaptionDatasetId?: string;
  adaptionAugmentedDatasetId?: string;
  adaptionStatus?: string;
  adaptionRunId?: string;
  adaptionKind?: string;
  remoteRowCount?: number | null;
  progress?: AdaptionDatasetProgress | null;
  evaluationStatus?: string | null;
  evaluationQuality?: AdaptionEvaluationQuality | null;
  lastEstimate?: {
    estimatedMinutes: number;
    estimatedCreditsConsumed: number;
    multimodalPricingApplied: boolean;
  };
  lastAugmentEstimate?: {
    domain_rows: number;
    general_rows: number;
    estimated_credits_consumed: number;
  };
  exportedSampleRows?: Array<Record<string, unknown>>;
  lastError?: string;
}
