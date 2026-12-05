import { chunkPages, extractPagesFromPlainText, type PageText } from './extractText.ts';
import {
  analyzeRegretRisk,
  detectConflictsAndResurrections,
  embedTexts,
  extractStructuredKnowledge,
  getActiveEmbedModel,
  retrieveTopChunks,
  retrieveTopOutcomes,
  runProactiveDiscovery,
} from './gemini.ts';
import { store } from './store.ts';
import type {
  ConsequenceRecord,
  DocumentChunk,
  EchoDocument,
  ExtractedEntity,
  MemoryConflict,
  RegretAssessment,
  ResurrectionItem,
  UnmadeDecision,
  UnifiedInsightReport,
} from '../src/types.ts';

function uid(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export interface IngestInput {
  workspaceId: string;
  title: string;
  filename: string;
  fileType: 'pdf' | 'docx' | 'txt' | 'manual';
  project: string;
  department: string;
  category: string;
  restricted: boolean;
  uploadedBy: string;
  rawText: string;
  pages?: PageText[];
  supersedesDocId?: string;
}

export interface IngestResult {
  document: EchoDocument;
  chunksCreated: number;
  entitiesCreated: number;
  conflictsDetected: number;
  unmadeDetected: number;
  resurrectionsFlagged: number;
  insightReport: UnifiedInsightReport;
}

export async function runIngestionPipeline(input: IngestInput): Promise<IngestResult> {
  const db = store.getDb();
  const now = new Date().toISOString();
  const docId = uid('doc');

  const existingProjectDocs = db.documents.filter(
    (d) =>
      d.workspaceId === input.workspaceId &&
      (d.id === input.supersedesDocId ||
        d.title.toLowerCase() === input.title.toLowerCase())
  );
  const version =
    existingProjectDocs.length > 0
      ? Math.max(...existingProjectDocs.map((d) => d.version)) + 1
      : 1;

  const pages = input.pages?.length ? input.pages : extractPagesFromPlainText(input.rawText);
  const chunkSlices = chunkPages(pages);

  if (chunkSlices.length === 0) {
    throw new Error('No text chunks could be produced from the document.');
  }

  // 1. Generate real Gemini embeddings for all chunks
  const embeddings = await embedTexts(chunkSlices.map((s) => s.text));

  const doc: EchoDocument = {
    id: docId,
    workspaceId: input.workspaceId,
    title: input.title,
    filename: input.filename,
    fileType: input.fileType,
    project: input.project || 'General',
    department: input.department || 'Operations',
    category: input.category || 'Report',
    version,
    supersedesDocId: input.supersedesDocId || existingProjectDocs.at(-1)?.id,
    restricted: input.restricted,
    isSimulatedDemo: false,
    rawText: input.rawText,
    pageCount: Math.max(1, ...pages.map((p) => p.pageNumber || 1)),
    chunkCount: chunkSlices.length,
    status: 'indexed',
    retrievalCount: 0,
    uploadedBy: input.uploadedBy,
    createdAt: now,
  };

  const chunks: DocumentChunk[] = chunkSlices.map((slice, idx) => ({
    id: `${docId}-c${idx}`,
    workspaceId: input.workspaceId,
    docId,
    docTitle: doc.title,
    filename: doc.filename,
    project: doc.project,
    department: doc.department,
    pageNumber: slice.pageNumber,
    chunkIndex: slice.chunkIndex,
    text: slice.text,
    tokenEstimate: slice.tokenEstimate,
    embedding: embeddings[idx] || [],
    embeddingModel: getActiveEmbedModel(),
    restricted: doc.restricted,
    isSimulatedDemo: false,
    createdAt: now,
  }));

  // Snapshot existing workspace data BEFORE adding new doc so we can compare
  const existingDocs = db.documents.filter((d) => d.workspaceId === input.workspaceId);
  const existingEntities = db.entities.filter((e) => e.workspaceId === input.workspaceId);
  const existingDormantIdeas = db.resurrectionItems.filter(
    (r) => r.workspaceId === input.workspaceId
  );

  // Save doc + chunks immediately (adds to memory, never overwrites)
  db.documents.unshift(doc);
  db.chunks.push(...chunks);

  // 2. Gemini structured extraction
  const extraction = await extractStructuredKnowledge(doc, chunks);

  const newEntities: ExtractedEntity[] = extraction.entities.map((e) => ({
    id: uid('ent'),
    workspaceId: input.workspaceId,
    type: e.type,
    name: e.name,
    summary: e.summary,
    project: e.project || doc.project,
    department: doc.department,
    dateRecorded: e.dateRecorded || 'unknown / needs verification',
    status: e.status || 'unknown / needs verification',
    ownerOrRole: e.ownerOrRole || 'unknown / needs verification',
    confidence: e.confidence,
    sourceDocId: doc.id,
    sourceDocTitle: doc.title,
    sourceChunkIds: e.sourceChunkIds,
    version,
    relatedTargetName: e.relatedTargetName,
    relationLabel: e.relationLabel,
    isSimulatedDemo: false,
    createdAt: now,
  }));
  db.entities.unshift(...newEntities);

  // 3. Unmade Decisions
  const newUnmade: UnmadeDecision[] = extraction.unmadeDecisions.map((u) => ({
    id: uid('unm'),
    workspaceId: input.workspaceId,
    title: u.title,
    project: u.project || doc.project,
    department: doc.department,
    originalDiscussionDate: u.originalDiscussionDate || 'unknown / needs verification',
    sourceDocId: doc.id,
    sourceDocTitle: doc.title,
    sourceChunkIds: u.sourceChunkIds,
    whyUnresolved: `${u.whyUnresolved} (no final decision found in available records – requires human verification)`,
    explicitPeopleOrTeams: u.explicitPeopleOrTeams || [],
    suggestedNextAction: u.suggestedNextAction,
    status: 'Pending',
    isSimulatedDemo: false,
    createdAt: now,
    updatedAt: now,
  }));
  db.unmadeDecisions.unshift(...newUnmade);

  // 4. Rejected / Postponed ideas -> Resurrection Engine
  const newResurrections: ResurrectionItem[] = extraction.rejectedIdeas.map((r) => ({
    id: uid('res'),
    workspaceId: input.workspaceId,
    originalIdea: r.originalIdea,
    project: r.project || doc.project,
    department: doc.department,
    originalDate: r.originalDate || 'unknown / needs verification',
    rejectionReason: r.rejectionReason,
    constraintsAtTime: r.constraintsAtTime || [],
    sourceDocId: doc.id,
    sourceDocTitle: doc.title,
    sourceChunkIds: r.sourceChunkIds,
    evidenceNote: r.evidenceNote,
    uncertaintyNote:
      'Feasibility is not guaranteed; verify current operational, security, and cost assumptions with stakeholders.',
    status: 'Dormant',
    isSimulatedDemo: false,
    createdAt: now,
    updatedAt: now,
  }));
  db.resurrectionItems.unshift(...newResurrections);

  // 5. Consequence Memory candidates
  const newConsequences: ConsequenceRecord[] = extraction.consequenceCandidates.map((c) => ({
    id: uid('con'),
    workspaceId: input.workspaceId,
    title: c.title,
    project: c.project || doc.project,
    department: doc.department,
    description: c.description,
    lifecycleStage: c.lifecycleStage,
    decisionType: 'AI-Extracted',
    ownerRole: c.ownerRole || 'unknown / needs verification',
    proposedDate: c.proposedDate || now.slice(0, 10),
    sourceDocId: doc.id,
    sourceDocTitle: doc.title,
    sourceChunkIds: c.sourceChunkIds,
    isSimulatedDemo: false,
    createdAt: now,
    updatedAt: now,
  }));
  db.consequences.unshift(...newConsequences);

  // 6. Conflict Detection, Memory Evolution & Resurrection Triggers
  const diffResult = await detectConflictsAndResurrections(
    doc,
    newEntities,
    existingDocs,
    existingEntities,
    existingDormantIdeas
  );

  // Apply evolution links
  for (const link of diffResult.evolutionLinks) {
    const newer = newEntities.find((e) => e.id === link.newEntityId);
    const older = existingEntities.find((e) => e.id === link.supersedesEntityId);
    if (newer && older) {
      newer.supersedesEntityId = older.id;
      newer.version = (older.version || 1) + 1;
    }
  }

  // Record conflicts
  const newConflicts: MemoryConflict[] = diffResult.conflicts.map((c) => {
    const otherDoc = existingDocs.find((d) => d.id === c.otherDocId);
    return {
      id: uid('cnf'),
      workspaceId: input.workspaceId,
      title: c.title,
      description: c.description,
      conflictType: c.conflictType,
      docAId: otherDoc?.id || c.otherDocId,
      docATitle: otherDoc?.title || 'Earlier Document',
      docAExcerpt: c.otherExcerpt,
      docBId: doc.id,
      docBTitle: doc.title,
      docBExcerpt: c.newExcerpt,
      status: 'Open',
      label: 'possible conflict – verify',
      isSimulatedDemo: false,
      createdAt: now,
    };
  });
  db.conflicts.unshift(...newConflicts);

  // Flag resurrected ideas whose constraints may have changed
  const flaggedIdeas: string[] = [];
  for (const trig of diffResult.resurrectionTriggers) {
    const item = existingDormantIdeas.find((r) => r.id === trig.resurrectionId);
    if (item) {
      item.status = 'Flagged';
      item.whatChanged = trig.whatChanged;
      item.whyItMattersNow = trig.whyItMattersNow;
      item.triggerDocId = doc.id;
      item.triggerDocTitle = doc.title;
      item.updatedAt = now;
      flaggedIdeas.push(`${item.originalIdea} (${item.project})`);
    }
  }

  // 7. Proactive Forgotten Knowledge Discovery + Regret Check across historical records
  const docSummaryVector = embeddings[0] || [];
  const otherChunks = db.chunks.filter(
    (c) => c.workspaceId === input.workspaceId && c.docId !== doc.id
  );
  const crossProjectTop = retrieveTopChunks(docSummaryVector, otherChunks, 6, doc.project);
  const workspaceOutcomes = db.consequences.filter((c) => c.workspaceId === input.workspaceId);
  const topOutcomes = retrieveTopOutcomes(docSummaryVector, workspaceOutcomes, 4);

  const proactiveMatches = await runProactiveDiscovery(
    `${doc.title}: ${doc.rawText.slice(0, 1200)}`,
    doc.project,
    crossProjectTop,
    topOutcomes
  );

  // Regret check if document proposes something or describes a technical plan
  let regretRisks: string[] = [];
  if (otherChunks.length > 0) {
    const allHistoricalTop = retrieveTopChunks(docSummaryVector, otherChunks, 6);
    const regret = await analyzeRegretRisk(
      doc.title,
      doc.rawText.slice(0, 1500),
      doc.project,
      allHistoricalTop,
      topOutcomes
    );
    if (regret.citations.length > 0 && regret.severity !== 'Low') {
      const regRec: RegretAssessment = {
        id: uid('reg'),
        workspaceId: input.workspaceId,
        proposalTitle: doc.title,
        proposalText: doc.rawText.slice(0, 400),
        project: doc.project,
        relatedHistoricalDecision: regret.relatedHistoricalDecision,
        relatedOutcomeSummary: regret.relatedOutcomeSummary,
        potentialRisk: `Potential risk based on historical evidence: ${regret.potentialRisk}`,
        severity: regret.severity,
        severityExplanation: regret.severityExplanation,
        evidenceStrength: regret.evidenceStrength,
        suggestedMitigation: regret.suggestedMitigation,
        citations: regret.citations,
        status: 'Pending Review',
        isSimulatedDemo: false,
        createdAt: now,
      };
      db.regretAssessments.unshift(regRec);
      regretRisks.push(`${regret.severity} risk: ${regret.potentialRisk}`);
    }
  }

  // 8. Consolidated Unified Insight Report
  const citations = [
    ...proactiveMatches.flatMap((m) => m.citations),
    ...crossProjectTop.slice(0, 2).map((x) => ({
      chunkId: x.chunk.id,
      docId: x.chunk.docId,
      docTitle: x.chunk.docTitle,
      filename: x.chunk.filename,
      project: x.chunk.project,
      pageNumber: x.chunk.pageNumber,
      snippet: x.chunk.text.slice(0, 180),
      similarityScore: Number(x.score.toFixed(3)),
    })),
  ].slice(0, 6);

  const insightReport: UnifiedInsightReport = {
    id: uid('ins'),
    workspaceId: input.workspaceId,
    triggerType: 'document',
    triggerTitle: doc.title,
    project: doc.project,
    sourceDocId: doc.id,
    sourceDocTitle: doc.title,
    currentSituation: `Ingested "${doc.title}" (${doc.department}, v${doc.version}) with ${chunks.length} indexed chunks and ${newEntities.length} extracted records.`,
    historicalConnections: proactiveMatches.map(
      (m) => `${m.historicalProject}: ${m.title} — ${m.relevanceReason}`
    ),
    unresolvedDecisions: newUnmade.map((u) => `${u.title}: ${u.whyUnresolved}`),
    recoveredOpportunities: flaggedIdeas,
    potentialRisks: regretRisks,
    previousOutcomes: topOutcomes.map(
      ({ record }) => `${record.title} (${record.project}): ${record.outcome?.result} — ${record.outcome?.lessonsLearned}`
    ),
    recommendedNextSteps: [
      ...(newUnmade.length ? [`Assign review for ${newUnmade.length} unresolved decision(s).`] : []),
      ...(flaggedIdeas.length ? [`Reconsider ${flaggedIdeas.length} flagged historical proposal(s) due to changed constraints.`] : []),
      ...(newConflicts.length ? [`Verify ${newConflicts.length} possible conflict(s) in Knowledge Library.`] : []),
      ...(proactiveMatches.length ? [`Review ${proactiveMatches.length} historical cross-project solution(s) surfaced by Echo.`] : []),
    ],
    citations,
    confidence: citations.length >= 2 ? 'High' : 'Medium',
    isSimulatedDemo: false,
    createdAt: now,
  };
  if (insightReport.recommendedNextSteps.length === 0) {
    insightReport.recommendedNextSteps.push('Knowledge indexed cleanly. Explore connections in Knowledge Graph.');
  }
  db.insights.unshift(insightReport);

  if (proactiveMatches.length > 0) {
    store.addNotification(
      input.workspaceId,
      `Proactive Match for ${doc.project}`,
      `Echo surfaced ${proactiveMatches.length} related historical insight(s) from other projects.`,
      'Proactive Discovery'
    );
  }
  if (flaggedIdeas.length > 0) {
    store.addNotification(
      input.workspaceId,
      `Resurrection Triggered`,
      `${flaggedIdeas.length} previously rejected idea(s) may now have changed constraints.`,
      'Knowledge Resurrection'
    );
  }
  if (newConflicts.length > 0) {
    store.addNotification(
      input.workspaceId,
      `Possible Conflict Detected`,
      `${newConflicts.length} contradiction(s) flagged for human verification.`,
      'Conflict Detection'
    );
  }

  store.save();

  return {
    document: doc,
    chunksCreated: chunks.length,
    entitiesCreated: newEntities.length,
    conflictsDetected: newConflicts.length,
    unmadeDetected: newUnmade.length,
    resurrectionsFlagged: flaggedIdeas.length,
    insightReport,
  };
}
