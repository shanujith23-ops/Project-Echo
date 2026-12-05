import crypto from 'node:crypto';
import { CONFIG, isGeminiConfigured } from './config.ts';
import type { EchoDatabase } from './store.ts';
import type {
  AdaptationMetricsSnapshot,
  AdaptationStrategyChange,
  AdaptationStrategyConfig,
  AdaptionDatasetProgress,
  AdaptionDatasetRow,
  AdaptionEvaluationQuality,
  AdaptionSourceCategory,
  EvalRun,
} from '../src/types.ts';

export class AdaptionApiError extends Error {
  public readonly statusCode: number;
  public readonly code?: string;

  constructor(message: string, statusCode = 500, code?: string) {
    super(message);
    this.name = 'AdaptionApiError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

export function buildMetricsSnapshot(
  evalRun: EvalRun | null,
  feedbackUp: number,
  feedbackDown: number
): AdaptationMetricsSnapshot | null {
  if (!evalRun) return null;
  return {
    evalRunId: evalRun.id,
    evaluatedAt: evalRun.runAt,
    retrievalHitRate: evalRun.retrievalHitRate,
    citationValidityRate: evalRun.citationValidityRate,
    groundednessRate: evalRun.groundednessRate,
    refusalAccuracyRate: evalRun.refusalAccuracyRate,
    feedbackUp,
    feedbackDown,
  };
}

export function computeStrategyChanges(
  before: AdaptationStrategyConfig,
  after: AdaptationStrategyConfig,
  reasons: Record<string, string>
): AdaptationStrategyChange[] {
  const changes: AdaptationStrategyChange[] = [];

  if (before.similarityThreshold !== after.similarityThreshold) {
    changes.push({
      parameter: 'Similarity Threshold',
      before: before.similarityThreshold.toFixed(2),
      after: after.similarityThreshold.toFixed(2),
      reason:
        reasons.similarityThreshold ||
        'Calibrated semantic score cutoff based on retrieval hit and refusal balance.',
    });
  }
  if (before.retrievalTopK !== after.retrievalTopK) {
    changes.push({
      parameter: 'Chunk Retrieval Top-K',
      before: String(before.retrievalTopK),
      after: String(after.retrievalTopK),
      reason:
        reasons.retrievalTopK ||
        'Adjusted candidate chunk count to improve recall without flooding context.',
    });
  }
  if (before.outcomeTopK !== after.outcomeTopK) {
    changes.push({
      parameter: 'Consequence Outcome Top-K',
      before: String(before.outcomeTopK),
      after: String(after.outcomeTopK),
      reason:
        reasons.outcomeTopK ||
        'Adjusted confirmed Consequence Memory outcomes included in RAG context.',
    });
  }
  if (before.lexicalBoostWeight !== after.lexicalBoostWeight) {
    changes.push({
      parameter: 'Hybrid Lexical Boost',
      before: before.lexicalBoostWeight.toFixed(2),
      after: after.lexicalBoostWeight.toFixed(2),
      reason:
        reasons.lexicalBoostWeight ||
        'Tuned keyword/title overlap weight to boost exact project and entity recall.',
    });
  }
  if (before.queryExpansionEnabled !== after.queryExpansionEnabled) {
    changes.push({
      parameter: 'Query Expansion',
      before: before.queryExpansionEnabled ? 'Enabled' : 'Disabled',
      after: after.queryExpansionEnabled ? 'Enabled' : 'Disabled',
      reason:
        reasons.queryExpansionEnabled ||
        'Toggled semantic query expansion for paraphrased organizational queries.',
    });
  }
  if (before.strictGroundingMode !== after.strictGroundingMode) {
    changes.push({
      parameter: 'Strict Grounding Mode',
      before: before.strictGroundingMode ? 'Enabled' : 'Disabled',
      after: after.strictGroundingMode ? 'Enabled' : 'Disabled',
      reason:
        reasons.strictGroundingMode ||
        'Enforced strict factual claim verification against retrieved snippets.',
    });
  }

  const beforeDirs = Array.isArray(before.responseDirectives) ? before.responseDirectives : [];
  const afterDirs = Array.isArray(after.responseDirectives) ? after.responseDirectives : [];
  if (JSON.stringify(beforeDirs) !== JSON.stringify(afterDirs)) {
    changes.push({
      parameter: 'Response Generation Directives',
      before: beforeDirs.length ? `${beforeDirs.length} directive(s)` : 'None (Default)',
      after: afterDirs.length ? `${afterDirs.length} directive(s)` : 'None',
      reason:
        reasons.responseDirectives ||
        'Updated system grounding instructions to address observed response weaknesses.',
    });
  }

  return changes;
}

/**
 * Scrubs emails, credentials, bearer tokens, API keys, phone numbers, and SSN-like patterns
 * before any Project Echo record is staged for dataset export.
 */
export function sanitizeSensitiveText(input: string): { text: string; redactions: number } {
  let redactions = 0;
  let text = input || '';

  const patterns: Array<[RegExp, string]> = [
    [/\b(?:sk-[A-Za-z0-9_-]{16,}|AIza[0-9A-Za-z_-]{20,}|ghp_[A-Za-z0-9]{20,}|xox[baprs]-[A-Za-z0-9-]{12,}|adp_[A-Za-z0-9_-]{12,})\b/g, '[REDACTED_KEY]'],
    [/\bBearer\s+[A-Za-z0-9._~+/-]{16,}=*/gi, 'Bearer [REDACTED_TOKEN]'],
    [/\b(password|passwd|secret|api_key|apikey|access_token|private_key)\s*[:=]\s*["']?[^\s"',;]{6,}["']?/gi, '$1=[REDACTED]'],
    [/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g, '[REDACTED_EMAIL]'],
    [/\b\d{3}-\d{2}-\d{4}\b/g, '[REDACTED_ID]'],
    [/(?:\+?\d{1,3}[\s.-]?)?\(?\d{3}\)?[\s.-]\d{3}[\s.-]\d{4}\b/g, '[REDACTED_PHONE]'],
  ];

  for (const [regex, replacement] of patterns) {
    text = text.replace(regex, (match, ...args) => {
      redactions += 1;
      if (replacement.includes('$1') && typeof args[0] === 'string') {
        return replacement.replace('$1', args[0]);
      }
      return replacement;
    });
  }

  return { text: text.trim(), redactions };
}

export interface BuildDraftInput {
  db: EchoDatabase;
  workspaceId: string;
  categories: AdaptionSourceCategory[];
  maxRows: number;
}

export interface BuildDraftOutput {
  rows: AdaptionDatasetRow[];
  excludedRestrictedCount: number;
  totalRedactions: number;
}

export function buildEchoDatasetDraft(input: BuildDraftInput): BuildDraftOutput {
  const { db, workspaceId, categories, maxRows } = input;
  const catSet = new Set<AdaptionSourceCategory>(categories);
  const docs = db.documents.filter((d) => d.workspaceId === workspaceId);
  const restrictedDocIds = new Set(docs.filter((d) => d.restricted).map((d) => d.id));
  const restrictedChunkIds = new Set(
    db.chunks.filter((c) => c.workspaceId === workspaceId && c.restricted).map((c) => c.id)
  );

  let excludedRestrictedCount = restrictedDocIds.size;
  let totalRedactions = 0;
  const rows: AdaptionDatasetRow[] = [];
  const seenPrompts = new Set<string>();

  const pushRow = (candidate: {
    prompt: string;
    completion: string;
    context: string;
    category: AdaptionSourceCategory;
    project: string;
    sourceDocId?: string;
    sourceDocTitle?: string;
  }) => {
    if (rows.length >= maxRows) return;
    if (candidate.sourceDocId && restrictedDocIds.has(candidate.sourceDocId)) {
      excludedRestrictedCount += 1;
      return;
    }

    const p = sanitizeSensitiveText(candidate.prompt);
    const c = sanitizeSensitiveText(candidate.completion);
    const ctx = sanitizeSensitiveText(candidate.context);
    if (p.text.length < 10 || c.text.length < 10) return;

    const dedupeKey = `${candidate.category}:${p.text.toLowerCase()}`;
    if (seenPrompts.has(dedupeKey)) return;
    seenPrompts.add(dedupeKey);

    const rowRedactions = p.redactions + c.redactions + ctx.redactions;
    totalRedactions += rowRedactions;

    rows.push({
      id: `row-${rows.length + 1}-${crypto.randomBytes(3).toString('hex')}`,
      prompt: p.text,
      completion: c.text,
      context: ctx.text,
      category: candidate.category,
      project: candidate.project || 'General',
      sourceDocId: candidate.sourceDocId,
      sourceDocTitle: candidate.sourceDocTitle,
      redactionCount: rowRedactions,
      included: true,
    });
  };

  if (catSet.has('consequences')) {
    const consequences = db.consequences.filter((c) => c.workspaceId === workspaceId);
    for (const item of consequences) {
      if (item.sourceDocId && restrictedDocIds.has(item.sourceDocId)) {
        excludedRestrictedCount += 1;
        continue;
      }
      if (item.outcome) {
        pushRow({
          prompt: `For ${item.project} (${item.department}), what were the measurable consequences and lessons learned from: "${item.title}"?`,
          completion: `Outcome: ${item.outcome.result} (${item.outcome.evidenceType}). Measurable results: ${item.outcome.measurableResults}. Advantages: ${item.outcome.advantages || 'None recorded'}. Disadvantages: ${item.outcome.disadvantages || 'None recorded'}. Unexpected consequences: ${item.outcome.unexpectedConsequences || 'None recorded'}. Lessons learned: ${item.outcome.lessonsLearned}`,
          context: `Project: ${item.project} | Department: ${item.department} | Stage: ${item.lifecycleStage} | Decision Context: ${item.description}`,
          category: 'consequences',
          project: item.project,
          sourceDocId: item.sourceDocId,
          sourceDocTitle: item.sourceDocTitle,
        });
      }
    }
  }

  if (catSet.has('qa')) {
    const msgs = db.chatMessages.filter((m) => m.workspaceId === workspaceId);
    for (let i = 0; i < msgs.length; i++) {
      const m = msgs[i];
      if (m.role !== 'assistant' || m.feedback === 'down' || !m.structured) continue;
      if (m.structured.evidenceLevel === 'none') continue;

      const citations = m.structured.citations || [];
      if (
        citations.some(
          (cit) => restrictedDocIds.has(cit.docId) || restrictedChunkIds.has(cit.chunkId)
        )
      ) {
        excludedRestrictedCount += 1;
        continue;
      }

      const prevUser = i > 0 && msgs[i - 1].role === 'user' ? msgs[i - 1] : null;
      if (!prevUser) continue;

      const primaryCit = citations[0];
      const contextStr = citations.length
        ? citations.map((cit) => `[${cit.docTitle}] ${cit.snippet}`).join('\n')
        : m.structured.extractedFacts.join(' ');

      pushRow({
        prompt: prevUser.content,
        completion: [
          m.structured.answer,
          m.structured.recommendation ? `Recommendation: ${m.structured.recommendation}` : '',
        ]
          .filter(Boolean)
          .join('\n\n'),
        context: contextStr || 'Grounded organizational memory retrieval',
        category: 'qa',
        project: primaryCit?.project || 'Organization-Wide',
        sourceDocId: primaryCit?.docId,
        sourceDocTitle: primaryCit?.docTitle,
      });
    }
  }

  if (catSet.has('unmade_decisions')) {
    const unmade = db.unmadeDecisions.filter((u) => u.workspaceId === workspaceId);
    for (const u of unmade) {
      if (restrictedDocIds.has(u.sourceDocId)) {
        excludedRestrictedCount += 1;
        continue;
      }
      pushRow({
        prompt: `An unresolved discussion was detected in ${u.project}: "${u.title}". Why is it unresolved and what next step should be taken?`,
        completion: `Status: ${u.status}. Reason unresolved: ${u.whyUnresolved}. Suggested next action: ${u.suggestedNextAction}${u.resolutionNote ? ` Resolution note: ${u.resolutionNote}` : ''}`,
        context: `Project: ${u.project} | Department: ${u.department} | Source: ${u.sourceDocTitle} | Teams/Owners: ${u.explicitPeopleOrTeams.join(', ') || 'Unassigned'}`,
        category: 'unmade_decisions',
        project: u.project,
        sourceDocId: u.sourceDocId,
        sourceDocTitle: u.sourceDocTitle,
      });
    }
  }

  if (catSet.has('resurrections')) {
    const resItems = db.resurrectionItems.filter((r) => r.workspaceId === workspaceId);
    for (const r of resItems) {
      if (restrictedDocIds.has(r.sourceDocId) || (r.triggerDocId && restrictedDocIds.has(r.triggerDocId))) {
        excludedRestrictedCount += 1;
        continue;
      }
      pushRow({
        prompt: `Should ${r.project} reconsider the previously rejected proposal "${r.originalIdea}"?`,
        completion: `Originally rejected due to: ${r.rejectionReason}. What changed: ${r.whatChanged || 'No new trigger recorded yet.'} Why it matters now: ${r.whyItMattersNow || r.evidenceNote}. Uncertainty note: ${r.uncertaintyNote}`,
        context: `Project: ${r.project} | Constraints at time: ${r.constraintsAtTime.join('; ')} | Evidence: ${r.evidenceNote}`,
        category: 'resurrections',
        project: r.project,
        sourceDocId: r.sourceDocId,
        sourceDocTitle: r.sourceDocTitle,
      });
    }
  }

  if (catSet.has('discoveries')) {
    const discoveries = db.discoveries.filter((d) => d.workspaceId === workspaceId);
    for (const d of discoveries) {
      for (const match of d.matches) {
        const cit = match.citations?.[0];
        if (cit && (restrictedDocIds.has(cit.docId) || restrictedChunkIds.has(cit.chunkId))) {
          excludedRestrictedCount += 1;
          continue;
        }
        pushRow({
          prompt: `In ${d.currentProject}, our team faces: ${d.queryIssue} What historical precedent applies?`,
          completion: `Historical precedent from ${match.historicalProject} (${match.title}): ${match.whatWasDoneThen} Recorded outcome: ${match.outcomeIfRecorded}`,
          context: `Relevance: ${match.relevanceReason}${cit ? ` | Source: ${cit.docTitle} (${cit.snippet})` : ''}`,
          category: 'discoveries',
          project: match.historicalProject || d.currentProject,
          sourceDocId: cit?.docId,
          sourceDocTitle: cit?.docTitle,
        });
      }
    }
  }

  return { rows, excludedRestrictedCount, totalRedactions };
}

export function rowsToJsonlBuffer(rows: AdaptionDatasetRow[]): Buffer {
  const lines = rows
    .filter((r) => r.included)
    .map((r) =>
      JSON.stringify({
        prompt: r.prompt,
        completion: r.completion,
        context: r.context,
        category: r.category,
        project: r.project,
        source_doc_id: r.sourceDocId || '',
        source_doc_title: r.sourceDocTitle || '',
      })
    );
  return Buffer.from(lines.join('\n'), 'utf8');
}

function assertConfigured(): string {
  if (!isGeminiConfigured()) {
    throw new AdaptionApiError(
      'GEMINI_API_KEY is not configured on the server.',
      503,
      'GEMINI_NOT_CONFIGURED'
    );
  }
  return CONFIG.adaptionApiKey.trim() || CONFIG.geminiApiKey.trim();
}

function sanitizeErrorMessage(raw: string): string {
  // Never echo back anything that looks like a key or Bearer token
  return sanitizeSensitiveText(raw).text.slice(0, 400);
}

async function adaptionRequest<T>(
  path: string,
  init: RequestInit & { timeoutMs?: number; expectBinary?: boolean } = {}
): Promise<T> {
  const apiKey = assertConfigured();
  const url = `${CONFIG.adaptionBaseUrl}/api/v1${path.startsWith('/') ? path : `/${path}`}`;
  const headers = new Headers(init.headers || {});
  headers.set('Authorization', `Bearer ${apiKey}`);
  if (!init.expectBinary && init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  let response: Response;
  try {
    response = await fetch(url, {
      ...init,
      headers,
      signal: AbortSignal.timeout(init.timeoutMs ?? 30_000),
    });
  } catch (error) {
    if (error instanceof Error && error.name === 'TimeoutError') {
      throw new AdaptionApiError('Adaption API request timed out.', 504, 'TIMEOUT');
    }
    throw new AdaptionApiError(
      'Unable to reach Adaption AI API. Check network connectivity and ADAPTION_BASE_URL.',
      502,
      'NETWORK_ERROR'
    );
  }

  if (!response.ok) {
    const retryAfter = response.headers.get('retry-after');
    let parsedMessage = `Adaption API returned HTTP ${response.status}`;
    let code: string | undefined;

    try {
      const text = await response.text();
      if (text) {
        const json = JSON.parse(text) as {
          error?: { message?: string; code?: string } | string;
          detail?: string | Array<{ msg?: string }>;
          message?: string;
        };
        if (typeof json.error === 'string') {
          parsedMessage = json.error;
        } else if (json.error && typeof json.error === 'object') {
          parsedMessage = json.error.message || parsedMessage;
          code = json.error.code;
        } else if (typeof json.detail === 'string') {
          parsedMessage = json.detail;
        } else if (Array.isArray(json.detail) && json.detail[0]?.msg) {
          parsedMessage = json.detail.map((d) => d.msg).filter(Boolean).join('; ');
        } else if (typeof json.message === 'string') {
          parsedMessage = json.message;
        }
      }
    } catch {
      // keep fallback HTTP status message
    }

    if (response.status === 429) {
      const waitNote = retryAfter ? ` Retry after ${retryAfter}s.` : '';
      throw new AdaptionApiError(
        `Adaption API rate limit reached.${waitNote} ${sanitizeErrorMessage(parsedMessage)}`,
        429,
        code || 'RATE_LIMITED'
      );
    }

    throw new AdaptionApiError(sanitizeErrorMessage(parsedMessage), response.status, code);
  }

  if (init.expectBinary) {
    const text = await response.text();
    return text as unknown as T;
  }

  const text = await response.text();
  if (!text) return {} as T;
  return JSON.parse(text) as T;
}

export interface RemoteDatasetListItem {
  dataset_id: string;
  name?: string | null;
  status: string;
  created_at: string;
  updated_at: string;
  row_count?: number | null;
  description?: string | null;
}

export async function listRemoteDatasets(limit = 20): Promise<{
  datasets: RemoteDatasetListItem[];
  next_cursor?: string | null;
}> {
  const safeLimit = Math.max(1, Math.min(50, Math.floor(limit)));
  return adaptionRequest(`/datasets?limit=${safeLimit}`, { method: 'GET' });
}

interface DatasetCreateResponse {
  dataset_id: string;
  status: string;
  upload_instructions?: {
    url: string;
    method: string;
    s3_key: string;
  } | null;
}

interface UploadCompleteResponse {
  dataset_id: string;
  status: string;
}

export async function createAndUploadJsonlDataset(params: {
  name: string;
  rows: AdaptionDatasetRow[];
}): Promise<{ dataset_id: string; status: string; uploadedBytes: number; uploadedRowCount: number }> {
  const includedRows = params.rows.filter((r) => r.included);
  if (includedRows.length === 0) {
    throw new AdaptionApiError('At least one dataset row must be included before submission.', 400);
  }

  const payloadBuffer = rowsToJsonlBuffer(includedRows);
  const sha256 = crypto.createHash('sha256').update(payloadBuffer).digest('hex');

  // Step 1: Create dataset & obtain presigned upload instructions
  const created = await adaptionRequest<DatasetCreateResponse>('/datasets', {
    method: 'POST',
    body: JSON.stringify({
      source: {
        name: params.name.slice(0, 120),
        file_format: 'jsonl',
        processing_mode: 'adapt',
      },
    }),
  });

  const uploadUrl = created.upload_instructions?.url;
  if (!uploadUrl) {
    throw new AdaptionApiError(
      'Adaption API did not return presigned upload_instructions for dataset creation.',
      502
    );
  }

  // Validate presigned URL scheme before sending bytes
  let parsedUrl: URL;
  try {
    parsedUrl = new URL(uploadUrl);
  } catch {
    throw new AdaptionApiError('Adaption API returned an invalid upload URL.', 502);
  }
  if (parsedUrl.protocol !== 'https:') {
    throw new AdaptionApiError('Refusing non-HTTPS presigned upload URL.', 502);
  }

  // Step 2: Upload bytes directly to presigned URL (with Content-Length, as required by S3 presigned PUTs)
  try {
    const putRes = await fetch(parsedUrl.toString(), {
      method: created.upload_instructions?.method || 'PUT',
      headers: {
        'Content-Length': String(payloadBuffer.byteLength),
      },
      body: payloadBuffer.toString('utf8'),
      signal: AbortSignal.timeout(120_000),
    });
    if (!putRes.ok) {
      throw new AdaptionApiError(
        `Presigned storage upload failed with HTTP ${putRes.status}.`,
        502
      );
    }
  } catch (error) {
    // Clean up abandoned dataset record on upload failure (matches adaption-python lib/upload.py)
    await adaptionRequest(`/datasets/${encodeURIComponent(created.dataset_id)}`, {
      method: 'DELETE',
    }).catch(() => {});
    if (error instanceof AdaptionApiError) throw error;
    throw new AdaptionApiError('Failed to upload dataset bytes to Adaption presigned storage.', 502);
  }

  // Step 3: Notify Adaption upload complete with byte size & sha256 integrity hash
  const completed = await adaptionRequest<UploadCompleteResponse>(
    `/datasets/${encodeURIComponent(created.dataset_id)}/upload/complete`,
    {
      method: 'POST',
      body: JSON.stringify({
        file_size_bytes: payloadBuffer.byteLength,
        sha256,
      }),
    }
  );

  return {
    dataset_id: completed.dataset_id || created.dataset_id,
    status: completed.status || created.status,
    uploadedBytes: payloadBuffer.byteLength,
    uploadedRowCount: includedRows.length,
  };
}

export interface RemoteDatasetDetail {
  dataset_id: string;
  kind?: string | null;
  source_dataset_id?: string | null;
  name?: string | null;
  status: string;
  row_count?: number | null;
  run_id?: string | null;
  progress?: AdaptionDatasetProgress | null;
  evaluation_summary?: {
    grade_before?: string | null;
    grade_after?: string | null;
    score_before?: number | null;
    score_after?: number | null;
    improvement_percent?: number | null;
  } | null;
  error_data?: {
    message?: string | null;
    code?: string | null;
    level?: string | null;
  } | null;
}

export async function getRemoteDataset(datasetId: string): Promise<RemoteDatasetDetail> {
  return adaptionRequest<RemoteDatasetDetail>(`/datasets/${encodeURIComponent(datasetId)}`, {
    method: 'GET',
  });
}

export interface RemoteDatasetStatus {
  dataset_id: string;
  status: 'pending' | 'running' | 'awaiting_input' | 'succeeded' | 'failed';
  row_count?: number | null;
  progress?: AdaptionDatasetProgress | null;
  error_data?: {
    message?: string | null;
    code?: string | null;
    level?: string | null;
  } | null;
}

export async function getRemoteDatasetStatus(datasetId: string): Promise<RemoteDatasetStatus> {
  return adaptionRequest<RemoteDatasetStatus>(`/datasets/${encodeURIComponent(datasetId)}/status`, {
    method: 'GET',
  });
}

export interface AdaptDatasetOptions {
  maxRows?: number;
  promptRephrase?: boolean;
  deduplication?: boolean;
  reasoningTraces?: boolean;
  length?: 'minimal' | 'concise' | 'detailed' | 'extensive';
  hallucinationMitigation?: boolean;
  blueprint?: string;
  estimate?: boolean;
  idempotencyKey?: string;
}

export interface AdaptDatasetResponse {
  run_id?: string | null;
  dataset_id?: string | null;
  estimatedMinutes: number;
  estimatedCreditsConsumed: number;
  estimate: boolean;
  multimodalPricingApplied: boolean;
  creditMultiplier?: number | null;
}

export async function adaptRemoteDataset(
  datasetId: string,
  options: AdaptDatasetOptions
): Promise<AdaptDatasetResponse> {
  const body: Record<string, unknown> = {
    column_mapping: {
      prompt: 'prompt',
      completion: 'completion',
      context: ['context'],
    },
    recipe_specification: {
      recipes: {
        prompt_rephrase: options.promptRephrase ?? true,
        deduplication: options.deduplication ?? true,
        reasoning_traces: options.reasoningTraces ?? false,
      },
    },
    job_specification: {
      ...(options.maxRows ? { max_rows: options.maxRows } : {}),
      ...(options.idempotencyKey ? { idempotency_key: options.idempotencyKey } : {}),
    },
    brand_controls: {
      length: options.length || 'detailed',
      hallucination_mitigation: options.hallucinationMitigation ?? false,
      ...(options.blueprint?.trim() ? { blueprint: options.blueprint.trim().slice(0, 1000) } : {}),
    },
    training_type: 'instruction_dataset',
    estimate: Boolean(options.estimate),
  };

  return adaptionRequest<AdaptDatasetResponse>(
    `/datasets/${encodeURIComponent(datasetId)}/adapt`,
    {
      method: 'POST',
      body: JSON.stringify(body),
    }
  );
}

export interface AugmentDatasetOptions {
  domainRows?: number;
  generalRows?: number;
  similarRows?: number;
  estimate?: boolean;
  idempotencyKey?: string;
}

export interface AugmentDatasetResponse {
  dataset_id?: string | null;
  status?: string | null;
  domain_rows: number;
  general_rows: number;
  estimated_credits_consumed: number;
  estimate: boolean;
}

export async function augmentRemoteDataset(
  datasetId: string,
  options: AugmentDatasetOptions
): Promise<AugmentDatasetResponse> {
  const body: Record<string, unknown> = {
    domain_rows: Math.max(0, Math.floor(options.domainRows ?? 0)),
    general_rows: Math.max(0, Math.floor(options.generalRows ?? 0)),
    similar_rows: Math.max(0, Math.floor(options.similarRows ?? 0)),
    training_type: 'instruction_dataset',
    estimate: Boolean(options.estimate),
    ...(options.idempotencyKey ? { idempotency_key: options.idempotencyKey } : {}),
  };

  return adaptionRequest<AugmentDatasetResponse>(
    `/datasets/${encodeURIComponent(datasetId)}/augment`,
    {
      method: 'POST',
      body: JSON.stringify(body),
    }
  );
}

export interface RemoteEvaluationResponse {
  dataset_id: string;
  status?: string | null;
  quality?: AdaptionEvaluationQuality | null;
  raw_results?: Record<string, unknown> | null;
}

export async function getRemoteEvaluation(datasetId: string): Promise<RemoteEvaluationResponse> {
  return adaptionRequest<RemoteEvaluationResponse>(
    `/datasets/${encodeURIComponent(datasetId)}/evaluation`,
    { method: 'GET' }
  );
}

export async function downloadRemoteDataset(
  datasetId: string,
  fileFormat: 'jsonl' | 'json' | 'csv' = 'jsonl'
): Promise<string> {
  return adaptionRequest<string>(
    `/datasets/${encodeURIComponent(datasetId)}/download?fileFormat=${encodeURIComponent(fileFormat)}`,
    {
      method: 'GET',
      headers: {
        Accept: 'application/octet-stream',
      },
      expectBinary: true,
      timeoutMs: 120_000,
    }
  );
}

export async function deleteRemoteDataset(datasetId: string): Promise<void> {
  await adaptionRequest(`/datasets/${encodeURIComponent(datasetId)}`, {
    method: 'DELETE',
  });
}
