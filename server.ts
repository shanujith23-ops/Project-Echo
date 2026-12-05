import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import multer from 'multer';
import { createServer as createViteServer } from 'vite';
import { CONFIG, isAdaptionConfigured, isFirebaseConfigured, isGeminiConfigured } from './server/config.ts';
import {
  rateLimit,
  requireAuth,
  requireRole,
  signSessionToken,
  type AuthenticatedRequest,
} from './server/auth.ts';
import { extractTextFromBuffer, validateUploadedFile } from './server/extractText.ts';
import {
  analyzeEvalAndGenerateAdaptation,
  analyzeRegretRisk,
  answerRagQuestion,
  embedTexts,
  ensureChunkAndOutcomeEmbeddings,
  expandQueriesBatch,
  expandQueryForRetrieval,
  formatGeminiError,
  generateWorkspaceEvalQuestions,
  getActiveEmbedModel,
  getActiveGeminiModel,
  mapWithConcurrency,
  retrieveTopChunks,
  retrieveTopOutcomes,
  rewriteFollowUpQuery,
  runProactiveDiscovery,
  verifyGroundednessBatch,
} from './server/gemini.ts';
import {
  AdaptionApiError,
  buildEchoDatasetDraft,
  buildMetricsSnapshot,
  computeStrategyChanges,
  sanitizeSensitiveText,
} from './server/adaption.ts';
import { runIngestionPipeline } from './server/pipeline.ts';
import { DEMO_EVAL_SET, DEMO_WORKSPACE_ID, seedDemoWorkspace } from './server/demoData.ts';
import { getDefaultAdaptationStrategy, store } from './server/store.ts';
import type {
  AdaptationHistoryEntry,
  AdaptationStrategyConfig,
  AdaptionDatasetRecord,
  AdaptionSourceCategory,
  ChatMessage,
  ConsequenceOutcome,
  ConsequenceRecord,
  EvalQuestionResult,
  EvalRun,
  RegretAssessment,
  UserRole,
} from './src/types.ts';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: CONFIG.maxFileSizeBytes,
    files: 5,
  },
});

async function bootstrap() {
  const app = express();
  app.use(express.json({ limit: '4mb' }));
  app.use('/api', rateLimit(180, 60_000));

  // Public system status endpoint (no secrets exposed)
  app.get('/api/system/status', (_req, res) => {
    res.json({
      geminiConfigured: isGeminiConfigured(),
      geminiModel: getActiveGeminiModel(),
      geminiEmbedModel: getActiveEmbedModel(),
      adaptionConfigured: isAdaptionConfigured(),
      firebaseConfigured: isFirebaseConfigured(),
      storageMode: 'server-persistent-store',
      appUrl: CONFIG.appUrl,
    });
  });

  // Demo Judge Authentication (issues server-signed Bearer token)
  app.post('/api/auth/demo-judge', (req, res) => {
    const requestedRole = (req.body?.role as UserRole) || 'Admin';
    const validRoles: UserRole[] = ['Admin', 'Manager', 'Member', 'Viewer'];
    const role: UserRole = validRoles.includes(requestedRole) ? requestedRole : 'Admin';
    const workspaceId =
      typeof req.body?.workspaceId === 'string' && store.ensureWorkspace(req.body.workspaceId)
        ? req.body.workspaceId
        : DEMO_WORKSPACE_ID;

    const user = {
      uid: 'demo-judge-user',
      email: 'judge@trivora-demo.local',
      displayName: 'Demo Judge',
      role,
      isDemoJudge: true,
      workspaceId,
    };
    const token = signSessionToken(user);
    res.json({ user, token });
  });

  // Switch active workspace or demo role
  app.post('/api/auth/switch-context', requireAuth, (req: AuthenticatedRequest, res) => {
    const current = req.user!;
    const nextWsId =
      typeof req.body?.workspaceId === 'string' && store.ensureWorkspace(req.body.workspaceId)
        ? req.body.workspaceId
        : current.workspaceId;

    const validRoles: UserRole[] = ['Admin', 'Manager', 'Member', 'Viewer'];
    let nextRole = current.role;
    if (current.isDemoJudge && typeof req.body?.role === 'string' && validRoles.includes(req.body.role as UserRole)) {
      nextRole = req.body.role as UserRole;
    }

    const updatedUser = {
      ...current,
      workspaceId: nextWsId,
      role: nextRole,
    };
    const token = signSessionToken(updatedUser);
    res.json({ user: updatedUser, token });
  });

  // Workspaces
  app.get('/api/workspaces', requireAuth, (_req, res) => {
    res.json({ workspaces: store.getDb().workspaces });
  });

  app.post('/api/workspaces', requireAuth, requireRole(['Admin', 'Manager']), (req, res) => {
    const name = String(req.body?.name || '').trim();
    const description = String(req.body?.description || '').trim();
    if (!name || name.length < 2) {
      res.status(400).json({ error: 'Workspace name must be at least 2 characters.' });
      return;
    }
    const ws = store.createWorkspace(name, description || 'Custom organizational memory workspace');
    res.status(201).json({ workspace: ws });
  });

  // Load Nexora Technologies Demo Workspace
  app.post('/api/demo/load', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const result = await seedDemoWorkspace();
      const updatedUser = {
        ...req.user!,
        workspaceId: result.workspaceId,
      };
      const token = signSessionToken(updatedUser);
      res.json({ ...result, user: updatedUser, token });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Failed to load demo workspace.';
      res.status(500).json({ error: msg });
    }
  });

  // Overview summary
  app.get('/api/overview', requireAuth, (req: AuthenticatedRequest, res) => {
    const { workspaceId, role } = req.user!;
    const db = store.getDb();
    const docs = store.getDocumentsForRole(workspaceId, role);
    const chunks = store.getChunksForRole(workspaceId, role);
    const unmade = db.unmadeDecisions.filter((u) => u.workspaceId === workspaceId && u.status === 'Pending');
    const flaggedRes = db.resurrectionItems.filter((r) => r.workspaceId === workspaceId && r.status === 'Flagged');
    const consequences = db.consequences.filter((c) => c.workspaceId === workspaceId);
    const outcomesRecorded = consequences.filter((c) => Boolean(c.outcome)).length;
    const openConflicts = db.conflicts.filter((c) => c.workspaceId === workspaceId && c.status === 'Open').length;
    const insights = db.insights.filter((i) => i.workspaceId === workspaceId).slice(0, 10);
    const notifications = db.notifications.filter((n) => n.workspaceId === workspaceId).slice(0, 15);
    const discoveries = db.discoveries.filter((d) => d.workspaceId === workspaceId).slice(0, 5);

    res.json({
      metrics: {
        documentsCount: docs.length,
        chunksCount: chunks.length,
        unmadePendingCount: unmade.length,
        flaggedResurrectionsCount: flaggedRes.length,
        consequencesCount: consequences.length,
        outcomesRecordedCount: outcomesRecorded,
        openConflictsCount: openConflicts,
      },
      insights,
      notifications,
      discoveries,
      projects: Array.from(new Set(docs.map((d) => d.project))),
    });
  });

  app.post('/api/notifications/read-all', requireAuth, (req: AuthenticatedRequest, res) => {
    const { workspaceId } = req.user!;
    const db = store.getDb();
    db.notifications.forEach((n) => {
      if (n.workspaceId === workspaceId) n.read = true;
    });
    store.save();
    res.json({ ok: true });
  });

  // Global search
  app.get('/api/search', requireAuth, (req: AuthenticatedRequest, res) => {
    const q = String(req.query.q || '').trim().toLowerCase();
    if (!q) {
      res.json({ documents: [], entities: [], decisions: [], consequences: [] });
      return;
    }
    const { workspaceId, role } = req.user!;
    const db = store.getDb();
    const docs = store
      .getDocumentsForRole(workspaceId, role)
      .filter((d) => d.title.toLowerCase().includes(q) || d.project.toLowerCase().includes(q) || d.rawText.toLowerCase().includes(q))
      .slice(0, 8)
      .map(({ rawText: _r, ...rest }) => rest);

    const visibleDocIds = new Set(store.getDocumentsForRole(workspaceId, role).map((d) => d.id));
    const entities = db.entities
      .filter((e) => e.workspaceId === workspaceId && visibleDocIds.has(e.sourceDocId) && (e.name.toLowerCase().includes(q) || e.summary.toLowerCase().includes(q)))
      .slice(0, 8);

    const unmade = db.unmadeDecisions
      .filter((u) => u.workspaceId === workspaceId && (u.title.toLowerCase().includes(q) || u.project.toLowerCase().includes(q)))
      .slice(0, 5);

    const consequences = db.consequences
      .filter((c) => c.workspaceId === workspaceId && (c.title.toLowerCase().includes(q) || c.description.toLowerCase().includes(q)))
      .slice(0, 5);

    res.json({ documents: docs, entities, decisions: unmade, consequences });
  });

  // Knowledge Library: documents & conflicts
  app.get('/api/documents', requireAuth, (req: AuthenticatedRequest, res) => {
    const { workspaceId, role } = req.user!;
    const docs = store.getDocumentsForRole(workspaceId, role);
    res.json({ documents: docs });
  });

  app.get('/api/documents/:docId', requireAuth, (req: AuthenticatedRequest, res) => {
    const { workspaceId, role } = req.user!;
    const doc = store
      .getDocumentsForRole(workspaceId, role)
      .find((d) => d.id === req.params.docId);
    if (!doc) {
      res.status(404).json({ error: 'Document not found or access restricted for your role.' });
      return;
    }
    const chunks = store
      .getChunksForRole(workspaceId, role)
      .filter((c) => c.docId === doc.id)
      .sort((a, b) => a.chunkIndex - b.chunkIndex)
      .map(({ embedding: _e, ...rest }) => rest);
    const entities = store
      .getDb()
      .entities.filter((e) => e.workspaceId === workspaceId && e.sourceDocId === doc.id);

    res.json({ document: doc, chunks, entities });
  });

  app.post(
    '/api/documents/upload',
    requireAuth,
    requireRole(['Admin', 'Manager', 'Member']),
    upload.array('files', 5),
    async (req: AuthenticatedRequest, res) => {
      const files = req.files as Express.Multer.File[] | undefined;
      if (!files || files.length === 0) {
        res.status(400).json({ error: 'Please select at least one PDF, DOCX, or TXT file.' });
        return;
      }

      const project = String(req.body?.project || 'General').trim().slice(0, 80);
      const department = String(req.body?.department || 'Operations').trim().slice(0, 80);
      const category = String(req.body?.category || 'Report').trim().slice(0, 60);
      const restricted = String(req.body?.restricted || 'false') === 'true';
      const supersedesDocId = req.body?.supersedesDocId ? String(req.body.supersedesDocId) : undefined;

      const results = [];
      for (const file of files) {
        try {
          validateUploadedFile(file.originalname, file.size, CONFIG.maxFileSizeBytes);
          const extracted = await extractTextFromBuffer(file.buffer, file.originalname);
          const title =
            files.length === 1 && req.body?.title
              ? String(req.body.title).trim().slice(0, 140)
              : path.parse(file.originalname).name.replace(/[_-]+/g, ' ');

          const ingested = await runIngestionPipeline({
            workspaceId: req.user!.workspaceId,
            title,
            filename: file.originalname,
            fileType: extracted.fileType,
            project,
            department,
            category,
            restricted,
            uploadedBy: req.user!.displayName,
            rawText: extracted.rawText,
            pages: extracted.pages,
            supersedesDocId,
          });
          results.push({ ok: true, filename: file.originalname, ...ingested });
        } catch (error) {
          results.push({
            ok: false,
            filename: file.originalname,
            error: error instanceof Error ? error.message : 'Failed to process file.',
          });
        }
      }

      const allFailed = results.every((r) => !r.ok);
      res.status(allFailed ? 400 : 201).json({ results });
    }
  );

  app.post(
    '/api/documents/paste',
    requireAuth,
    requireRole(['Admin', 'Manager', 'Member']),
    async (req: AuthenticatedRequest, res) => {
      try {
        const title = String(req.body?.title || '').trim().slice(0, 140);
        const rawText = String(req.body?.text || '').trim();
        const project = String(req.body?.project || 'General').trim().slice(0, 80);
        const department = String(req.body?.department || 'Operations').trim().slice(0, 80);
        const category = String(req.body?.category || 'Note').trim().slice(0, 60);
        const restricted = Boolean(req.body?.restricted);
        const supersedesDocId = req.body?.supersedesDocId ? String(req.body.supersedesDocId) : undefined;

        if (!title || rawText.length < 30) {
          res.status(400).json({ error: 'Provide a title and at least 30 characters of content.' });
          return;
        }

        const ingested = await runIngestionPipeline({
          workspaceId: req.user!.workspaceId,
          title,
          filename: `${title.toLowerCase().replace(/[^a-z0-9]+/g, '_')}.txt`,
          fileType: 'manual',
          project,
          department,
          category,
          restricted,
          uploadedBy: req.user!.displayName,
          rawText,
          supersedesDocId,
        });
        res.status(201).json(ingested);
      } catch (error) {
        const msg = error instanceof Error ? error.message : 'Failed to ingest text.';
        res.status(500).json({ error: msg });
      }
    }
  );

  app.delete(
    '/api/documents/:docId',
    requireAuth,
    requireRole(['Admin', 'Manager']),
    (req: AuthenticatedRequest, res) => {
      const deleted = store.deleteDocumentCascade(req.user!.workspaceId, String(req.params.docId));
      if (!deleted) {
        res.status(404).json({ error: 'Document not found.' });
        return;
      }
      res.json({ ok: true });
    }
  );

  app.get('/api/conflicts', requireAuth, (req: AuthenticatedRequest, res) => {
    const conflicts = store
      .getDb()
      .conflicts.filter((c) => c.workspaceId === req.user!.workspaceId);
    res.json({ conflicts });
  });

  app.patch(
    '/api/conflicts/:id',
    requireAuth,
    requireRole(['Admin', 'Manager', 'Member']),
    (req: AuthenticatedRequest, res) => {
      const item = store
        .getDb()
        .conflicts.find((c) => c.workspaceId === req.user!.workspaceId && c.id === req.params.id);
      if (!item) {
        res.status(404).json({ error: 'Conflict record not found.' });
        return;
      }
      const nextStatus = req.body?.status;
      if (nextStatus === 'Open' || nextStatus === 'Verified' || nextStatus === 'Dismissed') {
        item.status = nextStatus;
      }
      store.save();
      res.json({ conflict: item });
    }
  );

  app.get('/api/entities', requireAuth, (req: AuthenticatedRequest, res) => {
    const { workspaceId, role } = req.user!;
    const visibleDocIds = new Set(store.getDocumentsForRole(workspaceId, role).map((d) => d.id));
    const entities = store
      .getDb()
      .entities.filter((e) => e.workspaceId === workspaceId && visibleDocIds.has(e.sourceDocId));
    res.json({ entities });
  });

  // AI Knowledge Assistant (RAG)
  app.get('/api/assistant/history', requireAuth, (req: AuthenticatedRequest, res) => {
    const messages = store
      .getDb()
      .chatMessages.filter((m) => m.workspaceId === req.user!.workspaceId);
    const ups = messages.filter((m) => m.feedback === 'up').length;
    const downs = messages.filter((m) => m.feedback === 'down').length;
    res.json({ messages, feedbackStats: { up: ups, down: downs } });
  });

  app.delete('/api/assistant/history', requireAuth, (req: AuthenticatedRequest, res) => {
    const db = store.getDb();
    db.chatMessages = db.chatMessages.filter((m) => m.workspaceId !== req.user!.workspaceId);
    store.save();
    res.json({ ok: true });
  });

  app.post('/api/assistant/ask', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const question = String(req.body?.question || '').trim();
      if (!question) {
        res.status(400).json({ error: 'Question cannot be empty.' });
        return;
      }
      const { workspaceId, role } = req.user!;
      const db = store.getDb();
      const activeStrategy = store.getWorkspaceStrategy(workspaceId);

      const roleChunks = store.getChunksForRole(workspaceId, role);
      const outcomes = db.consequences.filter((c) => c.workspaceId === workspaceId);

      const history = db.chatMessages
        .filter((m) => m.workspaceId === workspaceId)
        .slice(-6)
        .map((m) => ({ role: m.role, content: m.content }));

      const standaloneQuery = await rewriteFollowUpQuery(question, history);
      const retrievalQueryText = activeStrategy.queryExpansionEnabled
        ? await expandQueryForRetrieval(standaloneQuery)
        : standaloneQuery;
      const [queryEmbedding] = await embedTexts([retrievalQueryText]);

      const repaired = await ensureChunkAndOutcomeEmbeddings(
        roleChunks,
        outcomes,
        queryEmbedding?.length
      );
      if (repaired > 0) store.save();

      const topChunks = retrieveTopChunks(
        queryEmbedding,
        roleChunks,
        activeStrategy.retrievalTopK,
        undefined,
        {
          queryText: retrievalQueryText,
          lexicalBoostWeight: activeStrategy.lexicalBoostWeight,
        }
      ).filter((x) => x.score >= activeStrategy.similarityThreshold);

      const topOutcomes = retrieveTopOutcomes(
        queryEmbedding,
        outcomes,
        activeStrategy.outcomeTopK
      ).filter((x) => x.score >= activeStrategy.similarityThreshold);

      const structured = await answerRagQuestion(standaloneQuery, topChunks, topOutcomes, {
        strictGroundingMode: activeStrategy.strictGroundingMode,
        responseDirectives: activeStrategy.responseDirectives,
      });

      // Increment retrievalCount on cited documents for Analytics "unused knowledge" tracking
      const citedDocIds = new Set(structured.citations.map((c) => c.docId));
      db.documents.forEach((d) => {
        if (d.workspaceId === workspaceId && citedDocIds.has(d.id)) {
          d.retrievalCount = (d.retrievalCount || 0) + 1;
        }
      });

      const now = new Date().toISOString();
      const userMsg: ChatMessage = {
        id: `msg-${Date.now().toString(36)}-u`,
        workspaceId,
        role: 'user',
        content: question,
        createdAt: now,
      };
      const assistantMsg: ChatMessage = {
        id: `msg-${Date.now().toString(36)}-a`,
        workspaceId,
        role: 'assistant',
        content: structured.answer,
        structured,
        createdAt: new Date(Date.now() + 1).toISOString(),
      };
      db.chatMessages.push(userMsg, assistantMsg);
      store.save();

      res.json({
        userMessage: userMsg,
        assistantMessage: assistantMsg,
        standaloneQuery,
        strategyVersion: activeStrategy.version,
      });
    } catch (error) {
      const formatted = formatGeminiError(error);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  app.post('/api/assistant/feedback', requireAuth, (req: AuthenticatedRequest, res) => {
    const messageId = String(req.body?.messageId || '');
    const feedback = req.body?.feedback === 'up' || req.body?.feedback === 'down' ? req.body.feedback : undefined;
    const msg = store
      .getDb()
      .chatMessages.find((m) => m.workspaceId === req.user!.workspaceId && m.id === messageId);
    if (!msg) {
      res.status(404).json({ error: 'Message not found.' });
      return;
    }
    msg.feedback = feedback;
    store.save();
    res.json({ ok: true, message: msg });
  });

  // Proactive Forgotten Knowledge Discovery
  app.post('/api/discovery/check', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const issue = String(req.body?.issue || '').trim();
      const currentProject = String(req.body?.project || 'Current Initiative').trim();
      if (issue.length < 10) {
        res.status(400).json({ error: 'Describe the current issue (at least 10 characters).' });
        return;
      }

      const { workspaceId, role } = req.user!;
      const [vec] = await embedTexts([`${currentProject}: ${issue}`]);
      const roleChunks = store.getChunksForRole(workspaceId, role);
      const otherProjectChunks = retrieveTopChunks(vec, roleChunks, 6, currentProject);
      const outcomes = retrieveTopOutcomes(
        vec,
        store.getDb().consequences.filter((c) => c.workspaceId === workspaceId),
        4
      );

      const matches = await runProactiveDiscovery(issue, currentProject, otherProjectChunks, outcomes);
      const record = {
        id: `disc-${Date.now().toString(36)}`,
        workspaceId,
        queryIssue: issue,
        currentProject,
        matches,
        createdAt: new Date().toISOString(),
      };
      store.getDb().discoveries.unshift(record);
      store.save();
      res.json({ discovery: record });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Proactive discovery failed.';
      res.status(500).json({ error: msg });
    }
  });

  // Module 1: Unmade Decision Detector
  app.get('/api/unmade-decisions', requireAuth, (req: AuthenticatedRequest, res) => {
    const items = store
      .getDb()
      .unmadeDecisions.filter((u) => u.workspaceId === req.user!.workspaceId);
    res.json({ items });
  });

  app.patch(
    '/api/unmade-decisions/:id',
    requireAuth,
    requireRole(['Admin', 'Manager', 'Member']),
    (req: AuthenticatedRequest, res) => {
      const item = store
        .getDb()
        .unmadeDecisions.find((u) => u.workspaceId === req.user!.workspaceId && u.id === req.params.id);
      if (!item) {
        res.status(404).json({ error: 'Unmade decision record not found.' });
        return;
      }
      const { status, assignedTo, resolutionNote } = req.body || {};
      if (['Pending', 'Under Review', 'Resolved', 'Dismissed'].includes(status)) {
        item.status = status;
      }
      if (typeof assignedTo === 'string') item.assignedTo = assignedTo.trim().slice(0, 100);
      if (typeof resolutionNote === 'string') item.resolutionNote = resolutionNote.trim().slice(0, 500);
      item.updatedAt = new Date().toISOString();
      store.save();
      res.json({ item });
    }
  );

  // Module 2: Knowledge Resurrection Engine
  app.get('/api/resurrection', requireAuth, (req: AuthenticatedRequest, res) => {
    const items = store
      .getDb()
      .resurrectionItems.filter((r) => r.workspaceId === req.user!.workspaceId);
    res.json({ items });
  });

  app.patch(
    '/api/resurrection/:id',
    requireAuth,
    requireRole(['Admin', 'Manager', 'Member']),
    (req: AuthenticatedRequest, res) => {
      const item = store
        .getDb()
        .resurrectionItems.find((r) => r.workspaceId === req.user!.workspaceId && r.id === req.params.id);
      if (!item) {
        res.status(404).json({ error: 'Resurrection item not found.' });
        return;
      }
      const { status } = req.body || {};
      if (['Dormant', 'Flagged', 'Reconsidered', 'Not Relevant'].includes(status)) {
        item.status = status;
      }
      item.updatedAt = new Date().toISOString();
      store.save();
      res.json({ item });
    }
  );

  app.post(
    '/api/resurrection/:id/reconsider',
    requireAuth,
    requireRole(['Admin', 'Manager', 'Member']),
    (req: AuthenticatedRequest, res) => {
      const db = store.getDb();
      const item = db.resurrectionItems.find(
        (r) => r.workspaceId === req.user!.workspaceId && r.id === req.params.id
      );
      if (!item) {
        res.status(404).json({ error: 'Resurrection item not found.' });
        return;
      }
      item.status = 'Reconsidered';
      item.updatedAt = new Date().toISOString();

      const now = new Date().toISOString();
      const newProposal: ConsequenceRecord = {
        id: `con-${Date.now().toString(36)}`,
        workspaceId: req.user!.workspaceId,
        title: `Reconsider: ${item.originalIdea}`,
        project: item.project,
        department: item.department,
        description: `Resurrected proposal originally rejected (${item.rejectionReason}). Changed conditions: ${item.whatChanged || 'Initiated for manual re-evaluation.'}`,
        lifecycleStage: 'Proposed',
        decisionType: 'Module Recommendation',
        sourceModule: 'Knowledge Resurrection',
        ownerRole: req.user!.displayName,
        proposedDate: now.slice(0, 10),
        sourceDocId: item.sourceDocId,
        sourceDocTitle: item.sourceDocTitle,
        sourceChunkIds: item.sourceChunkIds,
        isSimulatedDemo: item.isSimulatedDemo,
        createdAt: now,
        updatedAt: now,
      };
      db.consequences.unshift(newProposal);
      store.save();
      res.status(201).json({ item, consequenceRecord: newProposal });
    }
  );

  // Module 3: Regret Predictor
  app.get('/api/regret', requireAuth, (req: AuthenticatedRequest, res) => {
    const items = store
      .getDb()
      .regretAssessments.filter((r) => r.workspaceId === req.user!.workspaceId);
    res.json({ items });
  });

  app.post('/api/regret/analyze', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const proposalTitle = String(req.body?.title || '').trim().slice(0, 160);
      const proposalText = String(req.body?.proposal || '').trim();
      const project = String(req.body?.project || 'New Initiative').trim().slice(0, 80);

      if (!proposalTitle || proposalText.length < 15) {
        res.status(400).json({ error: 'Provide a proposal title and description (at least 15 chars).' });
        return;
      }

      const { workspaceId, role } = req.user!;
      const [vec] = await embedTexts([`${proposalTitle} (${project}): ${proposalText}`]);
      const roleChunks = store.getChunksForRole(workspaceId, role);
      const topChunks = retrieveTopChunks(vec, roleChunks, 8);
      const topOutcomes = retrieveTopOutcomes(
        vec,
        store.getDb().consequences.filter((c) => c.workspaceId === workspaceId),
        5
      );

      const analysis = await analyzeRegretRisk(proposalTitle, proposalText, project, topChunks, topOutcomes);
      const item: RegretAssessment = {
        id: `reg-${Date.now().toString(36)}`,
        workspaceId,
        proposalTitle,
        proposalText,
        project,
        relatedHistoricalDecision: analysis.relatedHistoricalDecision,
        relatedOutcomeSummary: analysis.relatedOutcomeSummary,
        potentialRisk: analysis.potentialRisk.toLowerCase().includes('potential risk based on historical evidence')
          ? analysis.potentialRisk
          : `Potential risk based on historical evidence: ${analysis.potentialRisk}`,
        severity: analysis.severity,
        severityExplanation: analysis.severityExplanation,
        evidenceStrength: analysis.evidenceStrength,
        suggestedMitigation: analysis.suggestedMitigation,
        citations: analysis.citations,
        status: 'Pending Review',
        isSimulatedDemo: false,
        createdAt: new Date().toISOString(),
      };
      store.getDb().regretAssessments.unshift(item);
      store.save();
      res.status(201).json({ item });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Regret analysis failed.';
      res.status(500).json({ error: msg });
    }
  });

  app.patch(
    '/api/regret/:id',
    requireAuth,
    requireRole(['Admin', 'Manager', 'Member']),
    (req: AuthenticatedRequest, res) => {
      const item = store
        .getDb()
        .regretAssessments.find((r) => r.workspaceId === req.user!.workspaceId && r.id === req.params.id);
      if (!item) {
        res.status(404).json({ error: 'Assessment not found.' });
        return;
      }
      const { status, userAssessmentNote } = req.body || {};
      if (['Pending Review', 'Accepted Warning', 'Dismissed'].includes(status)) {
        item.status = status;
      }
      if (typeof userAssessmentNote === 'string') {
        item.userAssessmentNote = userAssessmentNote.trim().slice(0, 600);
      }
      store.save();
      res.json({ item });
    }
  );

  // Module 4: Consequence Memory Engine
  app.get('/api/consequences', requireAuth, (req: AuthenticatedRequest, res) => {
    const items = store
      .getDb()
      .consequences.filter((c) => c.workspaceId === req.user!.workspaceId)
      .map(({ embedding: _e, ...rest }) => rest);
    res.json({ items });
  });

  app.post(
    '/api/consequences',
    requireAuth,
    requireRole(['Admin', 'Manager', 'Member']),
    (req: AuthenticatedRequest, res) => {
      const title = String(req.body?.title || '').trim().slice(0, 160);
      const project = String(req.body?.project || 'General').trim().slice(0, 80);
      const department = String(req.body?.department || 'Operations').trim().slice(0, 80);
      const description = String(req.body?.description || '').trim().slice(0, 1000);
      const ownerRole = String(req.body?.ownerRole || req.user!.displayName).trim().slice(0, 80);

      if (!title || !description) {
        res.status(400).json({ error: 'Title and description are required.' });
        return;
      }

      const now = new Date().toISOString();
      const record: ConsequenceRecord = {
        id: `con-${Date.now().toString(36)}`,
        workspaceId: req.user!.workspaceId,
        title,
        project,
        department,
        description,
        lifecycleStage: 'Proposed',
        decisionType: 'Manual',
        ownerRole,
        proposedDate: now.slice(0, 10),
        isSimulatedDemo: false,
        createdAt: now,
        updatedAt: now,
      };
      store.getDb().consequences.unshift(record);
      store.save();
      res.status(201).json({ item: record });
    }
  );

  app.patch(
    '/api/consequences/:id',
    requireAuth,
    requireRole(['Admin', 'Manager', 'Member']),
    (req: AuthenticatedRequest, res) => {
      const item = store
        .getDb()
        .consequences.find((c) => c.workspaceId === req.user!.workspaceId && c.id === req.params.id);
      if (!item) {
        res.status(404).json({ error: 'Decision record not found.' });
        return;
      }
      const allowedStages = [
        'Proposed',
        'Reviewed',
        'Accepted',
        'Rejected',
        'Modified',
        'Implemented',
        'Outcome Recorded',
        'Lesson Preserved',
      ];
      if (allowedStages.includes(req.body?.lifecycleStage)) {
        item.lifecycleStage = req.body.lifecycleStage;
        item.updatedAt = new Date().toISOString();
        store.save();
      }
      const { embedding: _e, ...clean } = item;
      res.json({ item: clean });
    }
  );

  // Admin / Manager ONLY: Record user-confirmed outcome & embed as retrievable memory
  app.post(
    '/api/consequences/:id/outcome',
    requireAuth,
    requireRole(['Admin', 'Manager']),
    async (req: AuthenticatedRequest, res) => {
      try {
        const db = store.getDb();
        const item = db.consequences.find(
          (c) => c.workspaceId === req.user!.workspaceId && c.id === req.params.id
        );
        if (!item) {
          res.status(404).json({ error: 'Decision record not found.' });
          return;
        }

        const body = req.body || {};
        const result = ['Success', 'Mixed', 'Failure', 'Unknown'].includes(body.result)
          ? body.result
          : 'Unknown';
        const evidenceType = ['correlation observed', 'causation believed', 'unknown'].includes(
          body.evidenceType
        )
          ? body.evidenceType
          : 'unknown';

        const outcome: ConsequenceOutcome = {
          result,
          measurableResults: String(body.measurableResults || '').trim().slice(0, 600),
          advantages: String(body.advantages || '').trim().slice(0, 600),
          disadvantages: String(body.disadvantages || '').trim().slice(0, 600),
          unexpectedConsequences: String(body.unexpectedConsequences || '').trim().slice(0, 600),
          lessonsLearned: String(body.lessonsLearned || '').trim().slice(0, 800),
          evidenceType,
          supportingDocIds: Array.isArray(body.supportingDocIds) ? body.supportingDocIds.slice(0, 10) : [],
          confirmedBy: req.user!.displayName,
          confirmedAt: new Date().toISOString(),
        };

        if (!outcome.lessonsLearned || !outcome.measurableResults) {
          res.status(400).json({ error: 'Measurable results and lessons learned are required.' });
          return;
        }

        const textToEmbed = `${item.title} (${item.project}, ${item.department}): Result=${outcome.result} (${outcome.evidenceType}). Measurable: ${outcome.measurableResults}. Advantages: ${outcome.advantages}. Disadvantages: ${outcome.disadvantages}. Unexpected: ${outcome.unexpectedConsequences}. Lessons: ${outcome.lessonsLearned}`;
        const [embedding] = await embedTexts([textToEmbed]);

        item.outcome = outcome;
        item.embedding = embedding;
        item.embeddingModel = getActiveEmbedModel();
        item.lifecycleStage = body.preserveLesson ? 'Lesson Preserved' : 'Outcome Recorded';
        item.updatedAt = new Date().toISOString();

        store.addNotification(
          req.user!.workspaceId,
          `Outcome Recorded: ${item.project}`,
          `User-confirmed ${outcome.result} outcome embedded into organizational memory.`,
          'Consequence Memory'
        );
        store.save();

        const { embedding: _e, ...clean } = item;
        res.json({ item: clean });
      } catch (error) {
        const msg = error instanceof Error ? error.message : 'Failed to record outcome.';
        res.status(500).json({ error: msg });
      }
    }
  );

  // DEMO MOMENT: See the effect BEFORE vs AFTER recording an outcome
  app.post('/api/consequences/:id/see-effect', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const { workspaceId, role } = req.user!;
      const db = store.getDb();
      const targetRecord = db.consequences.find(
        (c) => c.workspaceId === workspaceId && c.id === req.params.id
      );
      if (!targetRecord || !targetRecord.outcome) {
        res.status(400).json({ error: 'Record must have a confirmed outcome first.' });
        return;
      }

      const question = String(
        req.body?.question ||
          `Given past experiences, what should we do regarding "${targetRecord.title}" in ${targetRecord.project}?`
      ).trim();

      const [queryEmbedding] = await embedTexts([question]);
      const roleChunks = store.getChunksForRole(workspaceId, role);
      const topChunks = retrieveTopChunks(queryEmbedding, roleChunks, 6).filter((x) => x.score >= 0.25);

      const allOutcomes = db.consequences.filter((c) => c.workspaceId === workspaceId);
      const beforeOutcomes = retrieveTopOutcomes(
        queryEmbedding,
        allOutcomes.filter((c) => c.id !== targetRecord.id),
        4
      ).filter((x) => x.score >= 0.25);

      const afterOutcomes = retrieveTopOutcomes(queryEmbedding, allOutcomes, 4).filter(
        (x) => x.score >= 0.25
      );

      // Run both BEFORE and AFTER grounded answers cleanly
      const [beforeAnswer, afterAnswer] = await Promise.all([
        answerRagQuestion(question, topChunks, beforeOutcomes),
        answerRagQuestion(question, topChunks, afterOutcomes),
      ]);

      res.json({
        question,
        targetRecordTitle: targetRecord.title,
        before: beforeAnswer,
        after: afterAnswer,
      });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Failed to simulate before/after effect.';
      res.status(500).json({ error: msg });
    }
  });

  // Unified Insight Reports
  app.get('/api/insights', requireAuth, (req: AuthenticatedRequest, res) => {
    const insights = store
      .getDb()
      .insights.filter((i) => i.workspaceId === req.user!.workspaceId);
    res.json({ insights });
  });

  // Knowledge Graph (strictly from extracted records & documents)
  app.get('/api/graph', requireAuth, (req: AuthenticatedRequest, res) => {
    const { workspaceId, role } = req.user!;
    const db = store.getDb();
    const docs = store.getDocumentsForRole(workspaceId, role);
    const visibleDocIds = new Set(docs.map((d) => d.id));
    const entities = db.entities.filter(
      (e) => e.workspaceId === workspaceId && visibleDocIds.has(e.sourceDocId)
    );
    const consequences = db.consequences.filter((c) => c.workspaceId === workspaceId);

    interface GraphNode {
      id: string;
      label: string;
      nodeType: 'Project' | 'Decision' | 'Problem' | 'Solution' | 'Person' | 'Document' | 'Outcome';
      project: string;
      summary: string;
      sourceDocId?: string;
      sourceDocTitle?: string;
      version?: number;
    }
    interface GraphEdge {
      id: string;
      source: string;
      target: string;
      label: string;
    }

    const nodeMap = new Map<string, GraphNode>();
    const edgeList: GraphEdge[] = [];
    const edgeKeys = new Set<string>();

    const addEdge = (source: string, target: string, label: string) => {
      if (source === target) return;
      const key = `${source}->${target}:${label}`;
      if (!edgeKeys.has(key)) {
        edgeKeys.add(key);
        edgeList.push({ id: `edge-${edgeList.length}`, source, target, label });
      }
    };

    // Document nodes & Project nodes
    for (const d of docs) {
      const projId = `proj:${d.project}`;
      if (!nodeMap.has(projId)) {
        nodeMap.set(projId, {
          id: projId,
          label: d.project,
          nodeType: 'Project',
          project: d.project,
          summary: `${d.department} project`,
        });
      }
      const docNodeId = `doc:${d.id}`;
      nodeMap.set(docNodeId, {
        id: docNodeId,
        label: d.title,
        nodeType: 'Document',
        project: d.project,
        summary: `${d.category} · v${d.version}`,
        sourceDocId: d.id,
        sourceDocTitle: d.title,
        version: d.version,
      });
      addEdge(projId, docNodeId, 'documented_in');
      if (d.supersedesDocId && visibleDocIds.has(d.supersedesDocId)) {
        addEdge(docNodeId, `doc:${d.supersedesDocId}`, 'supersedes');
      }
    }

    // Extracted entity nodes
    const mapEntityType = (t: string): GraphNode['nodeType'] | null => {
      if (t === 'project') return 'Project';
      if (t === 'decision' || t === 'proposal' || t === 'commitment') return 'Decision';
      if (t === 'problem') return 'Problem';
      if (t === 'solution') return 'Solution';
      if (t === 'person') return 'Person';
      if (t === 'outcome') return 'Outcome';
      return null;
    };

    for (const e of entities) {
      if (e.type === 'relationship') continue;
      const mapped = mapEntityType(e.type);
      if (!mapped) continue;
      const nodeId = mapped === 'Project' ? `proj:${e.name}` : `ent:${e.id}`;
      if (!nodeMap.has(nodeId)) {
        nodeMap.set(nodeId, {
          id: nodeId,
          label: e.name,
          nodeType: mapped,
          project: e.project,
          summary: e.summary,
          sourceDocId: e.sourceDocId,
          sourceDocTitle: e.sourceDocTitle,
          version: e.version,
        });
      }
      const projId = `proj:${e.project}`;
      if (nodeMap.has(projId) && nodeId !== projId) {
        addEdge(projId, nodeId, mapped === 'Person' ? 'involves' : 'has');
      }
      if (nodeMap.has(`doc:${e.sourceDocId}`)) {
        addEdge(nodeId, `doc:${e.sourceDocId}`, 'sourced_from');
      }
      if (e.supersedesEntityId) {
        addEdge(nodeId, `ent:${e.supersedesEntityId}`, 'supersedes');
      }
      if (e.conflictsWithEntityId) {
        addEdge(nodeId, `ent:${e.conflictsWithEntityId}`, 'conflicts_with');
      }
    }

    // Relationship edges between named entities
    for (const e of entities) {
      if (e.relatedTargetName) {
        const sourceNode = [...nodeMap.values()].find(
          (n) => n.label.toLowerCase() === e.name.toLowerCase()
        );
        const targetNode = [...nodeMap.values()].find(
          (n) => n.label.toLowerCase() === e.relatedTargetName!.toLowerCase()
        );
        if (sourceNode && targetNode) {
          addEdge(sourceNode.id, targetNode.id, e.relationLabel || 'related_to');
        }
      }
    }

    // Consequence outcomes
    for (const c of consequences) {
      const decId = `con:${c.id}`;
      nodeMap.set(decId, {
        id: decId,
        label: c.title,
        nodeType: 'Decision',
        project: c.project,
        summary: `${c.lifecycleStage} · ${c.description}`,
        sourceDocId: c.sourceDocId,
        sourceDocTitle: c.sourceDocTitle,
      });
      const projId = `proj:${c.project}`;
      if (nodeMap.has(projId)) {
        addEdge(projId, decId, 'decision');
      }
      if (c.outcome) {
        const outId = `out:${c.id}`;
        nodeMap.set(outId, {
          id: outId,
          label: `${c.outcome.result}: ${c.title.slice(0, 36)}`,
          nodeType: 'Outcome',
          project: c.project,
          summary: c.outcome.lessonsLearned,
          sourceDocId: c.sourceDocId,
          sourceDocTitle: c.sourceDocTitle,
        });
        addEdge(decId, outId, 'produced_outcome');
      }
    }

    const validIds = new Set(nodeMap.keys());
    const edges = edgeList.filter((e) => validIds.has(e.source) && validIds.has(e.target));

    res.json({
      nodes: [...nodeMap.values()],
      edges,
      projects: Array.from(new Set([...nodeMap.values()].map((n) => n.project))),
    });
  });

  // Analytics (100% real database computations)
  app.get('/api/analytics', requireAuth, (req: AuthenticatedRequest, res) => {
    const { workspaceId, role } = req.user!;
    const projectFilter = String(req.query.project || 'All');
    const deptFilter = String(req.query.department || 'All');
    const db = store.getDb();

    let docs = store.getDocumentsForRole(workspaceId, role);
    if (projectFilter !== 'All') docs = docs.filter((d) => d.project === projectFilter);
    if (deptFilter !== 'All') docs = docs.filter((d) => d.department === deptFilter);

    let consequences = db.consequences.filter((c) => c.workspaceId === workspaceId);
    if (projectFilter !== 'All') consequences = consequences.filter((c) => c.project === projectFilter);
    if (deptFilter !== 'All') consequences = consequences.filter((c) => c.department === deptFilter);

    let unmade = db.unmadeDecisions.filter((u) => u.workspaceId === workspaceId);
    if (projectFilter !== 'All') unmade = unmade.filter((u) => u.project === projectFilter);

    let regrets = db.regretAssessments.filter((r) => r.workspaceId === workspaceId);
    if (projectFilter !== 'All') regrets = regrets.filter((r) => r.project === projectFilter);

    let resurrections = db.resurrectionItems.filter((r) => r.workspaceId === workspaceId);
    if (projectFilter !== 'All') resurrections = resurrections.filter((r) => r.project === projectFilter);

    // 1. Knowledge growth over time (by month)
    const growthMap = new Map<string, number>();
    [...docs]
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
      .forEach((d) => {
        const month = d.createdAt.slice(0, 7);
        growthMap.set(month, (growthMap.get(month) || 0) + 1);
      });
    let cumulative = 0;
    const knowledgeGrowth = [...growthMap.entries()].map(([month, count]) => {
      cumulative += count;
      return { month, added: count, total: cumulative };
    });

    // 2. Decisions by status
    const stageCounts = new Map<string, number>();
    consequences.forEach((c) =>
      stageCounts.set(c.lifecycleStage, (stageCounts.get(c.lifecycleStage) || 0) + 1)
    );
    const decisionsByStatus = [...stageCounts.entries()].map(([status, count]) => ({ status, count }));

    // 3. Outcomes by category
    const outcomeCounts = { Success: 0, Mixed: 0, Failure: 0, Unknown: 0 };
    consequences.forEach((c) => {
      if (c.outcome) {
        outcomeCounts[c.outcome.result] = (outcomeCounts[c.outcome.result] || 0) + 1;
      }
    });
    const outcomesByCategory = Object.entries(outcomeCounts).map(([category, count]) => ({
      category,
      count,
    }));

    // 4. Risks by project
    const riskMap = new Map<string, { project: string; High: number; Medium: number; Low: number }>();
    regrets.forEach((r) => {
      const entry = riskMap.get(r.project) || { project: r.project, High: 0, Medium: 0, Low: 0 };
      entry[r.severity] += 1;
      riskMap.set(r.project, entry);
    });
    const risksByProject = [...riskMap.values()];

    // 5. Knowledge by department
    const deptMap = new Map<string, number>();
    docs.forEach((d) => deptMap.set(d.department, (deptMap.get(d.department) || 0) + 1));
    const knowledgeByDepartment = [...deptMap.entries()].map(([department, count]) => ({
      department,
      count,
    }));

    // 6. Most-referenced projects & knowledge gaps
    const projStats = new Map<
      string,
      { project: string; docs: number; retrievals: number; decisionsWithoutOutcome: number }
    >();
    docs.forEach((d) => {
      const s = projStats.get(d.project) || {
        project: d.project,
        docs: 0,
        retrievals: 0,
        decisionsWithoutOutcome: 0,
      };
      s.docs += 1;
      s.retrievals += d.retrievalCount || 0;
      projStats.set(d.project, s);
    });
    consequences.forEach((c) => {
      const s = projStats.get(c.project) || {
        project: c.project,
        docs: 0,
        retrievals: 0,
        decisionsWithoutOutcome: 0,
      };
      if (!c.outcome) s.decisionsWithoutOutcome += 1;
      projStats.set(c.project, s);
    });

    const mostRetrievedDocs = [...docs]
      .sort((a, b) => (b.retrievalCount || 0) - (a.retrievalCount || 0))
      .slice(0, 5)
      .map((d) => ({ id: d.id, title: d.title, project: d.project, retrievalCount: d.retrievalCount || 0 }));

    const unusedDocs = docs
      .filter((d) => (d.retrievalCount || 0) === 0)
      .map((d) => ({ id: d.id, title: d.title, project: d.project, department: d.department }));

    const allDocsUnfiltered = store.getDocumentsForRole(workspaceId, role);

    res.json({
      filters: {
        projects: ['All', ...Array.from(new Set(allDocsUnfiltered.map((d) => d.project)))],
        departments: ['All', ...Array.from(new Set(allDocsUnfiltered.map((d) => d.department)))],
      },
      summary: {
        unresolvedCount: unmade.filter((u) => u.status === 'Pending' || u.status === 'Under Review').length,
        revivedIdeasCount: resurrections.filter((r) => r.status === 'Flagged' || r.status === 'Reconsidered').length,
        repeatedProblemsCount: db.entities.filter(
          (e) => e.workspaceId === workspaceId && e.type === 'problem'
        ).length,
      },
      knowledgeGrowth,
      decisionsByStatus,
      outcomesByCategory,
      risksByProject,
      knowledgeByDepartment,
      projectHealth: [...projStats.values()],
      mostRetrievedDocs,
      unusedDocs,
    });
  });

  // Shared helper for running AI Evaluation on a workspace
  async function executeWorkspaceEvaluation(workspaceId: string, role: UserRole): Promise<EvalRun> {
    if (!isGeminiConfigured()) {
      throw new AdaptionApiError(
        'GEMINI_API_KEY is not configured on the server. Add your Gemini API key in Settings > Secrets.',
        503
      );
    }
    const db = store.getDb();
    const roleDocs = store.getDocumentsForRole(workspaceId, role);
    const roleChunks = store.getChunksForRole(workspaceId, role);
    if (roleChunks.length === 0) {
      throw new AdaptionApiError(
        'Workspace has no indexed documents to evaluate. Load the Demo Workspace or upload documents first.',
        400
      );
    }

    const outcomes = db.consequences.filter((c) => c.workspaceId === workspaceId);
    const activeStrategy = store.getWorkspaceStrategy(workspaceId);
    const docTitles = new Set(roleDocs.map((d) => d.title));
    const hasDemoDocs = DEMO_EVAL_SET.some(
      (q) => q.expectedDocTitle && docTitles.has(q.expectedDocTitle)
    );
    const evalQuestions = hasDemoDocs
      ? DEMO_EVAL_SET
      : await generateWorkspaceEvalQuestions(roleDocs);

    if (evalQuestions.length === 0) {
      throw new AdaptionApiError('Could not derive evaluation questions for this workspace.', 400);
    }

    const chunkLookup = new Map(roleChunks.map((c) => [c.id, c]));

    const queryTextsForEmbedding = activeStrategy.queryExpansionEnabled
      ? await expandQueriesBatch(evalQuestions.map((q) => q.question))
      : evalQuestions.map((q) => q.question);

    const qEmbeddings = await embedTexts(queryTextsForEmbedding);
    const repaired = await ensureChunkAndOutcomeEmbeddings(
      roleChunks,
      outcomes,
      qEmbeddings[0]?.length
    );
    if (repaired > 0) {
      store.save();
    }

    const interim = await mapWithConcurrency(evalQuestions, 3, async (item, i) => {
      const qVec = qEmbeddings[i];
      const qSearchText = queryTextsForEmbedding[i] || item.question;
      const topChunks = retrieveTopChunks(
        qVec,
        roleChunks,
        activeStrategy.retrievalTopK,
        undefined,
        {
          queryText: qSearchText,
          lexicalBoostWeight: activeStrategy.lexicalBoostWeight,
        }
      ).filter((x) => x.score >= activeStrategy.similarityThreshold);

      const topOutcomes = retrieveTopOutcomes(
        qVec,
        outcomes,
        activeStrategy.outcomeTopK
      ).filter((x) => x.score >= activeStrategy.similarityThreshold);

      const retrievalHit =
        item.category === 'out_of_scope'
          ? true
          : topChunks.some((x) => x.chunk.docTitle === item.expectedDocTitle);

      const answerObj = await answerRagQuestion(item.question, topChunks, topOutcomes, {
        strictGroundingMode: activeStrategy.strictGroundingMode,
        responseDirectives: activeStrategy.responseDirectives,
      });

      const citations = Array.isArray(answerObj.citations) ? answerObj.citations : [];
      const totalCit = citations.length;
      const validCit = citations.filter((c) => chunkLookup.has(c.chunkId)).length;
      const citationValidityRate = totalCit === 0 ? 1 : validCit / totalCit;

      const refusalAccurate =
        item.category === 'out_of_scope' ? answerObj.evidenceLevel === 'none' : true;

      return {
        item,
        retrievalHit,
        citationValidityRate,
        refusalAccurate,
        answerObj,
        citations,
      };
    });

    const batchAudits = await verifyGroundednessBatch(
      interim
        .filter((x) => x.answerObj.evidenceLevel !== 'none' && x.citations.length > 0)
        .map((x) => ({
          id: x.item.id,
          answer: x.answerObj.answer,
          citations: x.citations,
        })),
      chunkLookup
    );

    const results: EvalQuestionResult[] = interim.map((x) => {
      const claimsChecked = batchAudits.get(x.item.id) || [];
      let groundednessRate =
        x.item.category === 'in_scope' && x.answerObj.evidenceLevel === 'none' ? 0 : 1;
      if (claimsChecked.length > 0) {
        groundednessRate = claimsChecked.filter((c) => c.supported).length / claimsChecked.length;
      }
      return {
        id: x.item.id,
        question: x.item.question,
        category: x.item.category,
        expectedDocTitle: x.item.expectedDocTitle,
        retrievalHit: x.retrievalHit,
        citationValidityRate: x.citationValidityRate,
        groundednessRate,
        refusalAccurate: x.refusalAccurate,
        evidenceLevel: x.answerObj.evidenceLevel,
        answerSnippet: (x.answerObj.answer || '').slice(0, 220),
        claimsChecked,
      };
    });

    const inScope = results.filter((r) => r.category === 'in_scope');
    const outScope = results.filter((r) => r.category === 'out_of_scope');

    const evalRun: EvalRun = {
      id: `evalrun-${Date.now().toString(36)}`,
      workspaceId,
      runAt: new Date().toISOString(),
      model: getActiveGeminiModel(),
      embedModel: getActiveEmbedModel(),
      totalQuestions: results.length,
      retrievalHitRate:
        inScope.length > 0
          ? inScope.filter((r) => r.retrievalHit).length / inScope.length
          : 0,
      citationValidityRate:
        results.length > 0
          ? results.reduce((acc, r) => acc + r.citationValidityRate, 0) / results.length
          : 1,
      groundednessRate:
        inScope.length > 0
          ? inScope.reduce((acc, r) => acc + r.groundednessRate, 0) / inScope.length
          : 0,
      refusalAccuracyRate:
        outScope.length > 0
          ? outScope.filter((r) => r.refusalAccurate).length / outScope.length
          : 1,
      strategyVersion: activeStrategy.version,
      strategyLabel:
        activeStrategy.version <= 1
          ? 'Baseline Strategy (v1)'
          : `Adapted Strategy (v${activeStrategy.version})`,
      results,
    };

    db.evalRuns.unshift(evalRun);

    // If the latest adaptation cycle targeted this strategy version, record real Before vs After impact
    const messages = db.chatMessages.filter(
      (m) => m.workspaceId === workspaceId && m.role === 'assistant'
    );
    const up = messages.filter((m) => m.feedback === 'up').length;
    const down = messages.filter((m) => m.feedback === 'down').length;
    const latestHistory = (db.adaptationHistory || []).find((h) => h.workspaceId === workspaceId);
    if (
      latestHistory &&
      latestHistory.triggerType === 'feedback_adaptation' &&
      latestHistory.afterStrategy.version === activeStrategy.version &&
      !latestHistory.postAdaptationMetrics
    ) {
      latestHistory.postAdaptationMetrics = buildMetricsSnapshot(evalRun, up, down);
    }

    store.save();
    return evalRun;
  }

  function buildAdaptationStatePayload(workspaceId: string) {
    const db = store.getDb();
    const runs = (db.evalRuns || []).filter((r) => r.workspaceId === workspaceId);
    const messages = (db.chatMessages || []).filter(
      (m) => m.workspaceId === workspaceId && m.role === 'assistant'
    );
    const up = messages.filter((m) => m.feedback === 'up').length;
    const down = messages.filter((m) => m.feedback === 'down').length;
    const negativeExamples = messages
      .filter((m) => m.feedback === 'down')
      .slice(-5)
      .map((m) => ({
        id: m.id,
        createdAt: m.createdAt,
        snippet: (m.structured?.answer || m.content || '').slice(0, 160),
        evidenceLevel: m.structured?.evidenceLevel || 'unknown',
      }));

    const history = (db.adaptationHistory || []).filter((h) => h.workspaceId === workspaceId);
    const activeStrategy = store.getWorkspaceStrategy(workspaceId);
    const baselineStrategy = getDefaultAdaptationStrategy();

    return {
      configured: isGeminiConfigured(),
      geminiModel: getActiveGeminiModel(),
      activeStrategy,
      baselineStrategy,
      latestEvaluation: runs[0] || null,
      evalRuns: runs.slice(0, 10),
      feedbackSummary: {
        totalRated: up + down,
        up,
        down,
        recentNegativeExamples: negativeExamples,
      },
      history,
    };
  }

  // AI Evaluation Page
  app.get('/api/evaluation', requireAuth, (req: AuthenticatedRequest, res) => {
    const { workspaceId, role } = req.user!;
    const db = store.getDb();
    const runs = (db.evalRuns || []).filter((r) => r.workspaceId === workspaceId);
    const messages = (db.chatMessages || []).filter(
      (m) => m.workspaceId === workspaceId && m.role === 'assistant'
    );
    const up = messages.filter((m) => m.feedback === 'up').length;
    const down = messages.filter((m) => m.feedback === 'down').length;
    const docsCount = store.getDocumentsForRole(workspaceId, role).length;
    const activeStrategy = store.getWorkspaceStrategy(workspaceId);

    res.json({
      testSet: DEMO_EVAL_SET,
      latestRun: runs[0] || null,
      runs: runs.slice(0, 10),
      feedbackSummary: { totalRated: up + down, up, down },
      activeStrategy,
      workspaceDocsCount: docsCount,
      geminiConfigured: isGeminiConfigured(),
    });
  });

  app.post('/api/evaluation/run', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const { workspaceId, role } = req.user!;
      const evalRun = await executeWorkspaceEvaluation(workspaceId, role);
      res.json({ evalRun, latestRun: evalRun });
    } catch (error) {
      console.error('AI Evaluation run failed:', error);
      if (error instanceof AdaptionApiError) {
        res.status(error.statusCode).json({ error: error.message });
        return;
      }
      const formatted = formatGeminiError(error);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // =========================================================================
  // AI Adaptation (Feedback-Based Retrieval & Response Optimization via Gemini)
  // =========================================================================

  app.get('/api/adaption/status', requireAuth, (_req: AuthenticatedRequest, res) => {
    const ready = isGeminiConfigured();
    const activeModel = getActiveGeminiModel();
    res.json({
      configured: ready,
      connected: ready,
      mode: 'gemini-feedback-loop',
      geminiModel: activeModel,
      message: ready
        ? `Connected to server-side Gemini AI (${activeModel}).`
        : 'GEMINI_API_KEY is not configured on the server.',
    });
  });

  app.get(['/api/adaption/state', '/api/adaptation/state'], requireAuth, (req: AuthenticatedRequest, res) => {
    res.json(buildAdaptationStatePayload(req.user!.workspaceId));
  });

  app.post(
    ['/api/adaption/analyze', '/api/adaptation/analyze'],
    requireAuth,
    async (req: AuthenticatedRequest, res) => {
      try {
        const { workspaceId, role } = req.user!;
        const db = store.getDb();

        if (!isGeminiConfigured()) {
          res.status(503).json({
            error: 'GEMINI_API_KEY is not configured on the server. Add it in Settings > Secrets.',
          });
          return;
        }

        const runBaselineIfEmpty = Boolean(req.body?.runBaselineIfEmpty);
        let latestRun = (db.evalRuns || []).find((r) => r.workspaceId === workspaceId) || null;
        if (!latestRun && runBaselineIfEmpty) {
          latestRun = await executeWorkspaceEvaluation(workspaceId, role);
        }

        const assistantMsgs = (db.chatMessages || []).filter(
          (m) => m.workspaceId === workspaceId && m.role === 'assistant'
        );
        const negativeMsgs = assistantMsgs.filter((m) => m.feedback === 'down');
        const upCount = assistantMsgs.filter((m) => m.feedback === 'up').length;
        const downCount = negativeMsgs.length;

        // Safe empty evaluation handling: never crash when evaluation results are empty
        if (!latestRun && negativeMsgs.length === 0) {
          res.json({
            adapted: false,
            emptyEvaluation: true,
            message:
              'No AI Evaluation results or negative user feedback exist in this workspace yet. Run "Evaluate AI" first (or click "Run Baseline Eval & Adapt") so AI Adaptation has real performance telemetry to analyze.',
            state: buildAdaptationStatePayload(workspaceId),
          });
          return;
        }

        const beforeStrategy = store.getWorkspaceStrategy(workspaceId);
        const analysis = await analyzeEvalAndGenerateAdaptation(
          latestRun,
          negativeMsgs,
          beforeStrategy
        );

        const now = new Date().toISOString();
        const afterStrategy: AdaptationStrategyConfig = {
          version: beforeStrategy.version + 1,
          updatedAt: now,
          similarityThreshold: analysis.proposedStrategy.similarityThreshold,
          retrievalTopK: analysis.proposedStrategy.retrievalTopK,
          outcomeTopK: analysis.proposedStrategy.outcomeTopK,
          lexicalBoostWeight: analysis.proposedStrategy.lexicalBoostWeight,
          queryExpansionEnabled: analysis.proposedStrategy.queryExpansionEnabled,
          strictGroundingMode: analysis.proposedStrategy.strictGroundingMode,
          responseDirectives: analysis.proposedStrategy.responseDirectives,
        };

        const changesApplied = computeStrategyChanges(
          beforeStrategy,
          afterStrategy,
          analysis.parameterReasons
        );

        store.setWorkspaceStrategy(workspaceId, afterStrategy);

        const entry: AdaptationHistoryEntry = {
          id: `adapt-${Date.now().toString(36)}`,
          workspaceId,
          createdAt: now,
          triggerType: 'feedback_adaptation',
          sourceEvalRunId: latestRun?.id,
          weaknessesIdentified: analysis.weaknessesIdentified,
          improvementStrategies: analysis.improvementStrategies,
          changesApplied,
          rationaleSummary: analysis.rationaleSummary,
          beforeStrategy,
          afterStrategy,
          baselineMetrics: buildMetricsSnapshot(latestRun, upCount, downCount),
          postAdaptationMetrics: null,
        };

        if (!Array.isArray(db.adaptationHistory)) {
          db.adaptationHistory = [];
        }
        db.adaptationHistory.unshift(entry);
        store.addNotification(
          workspaceId,
          `AI Strategy Adapted (v${afterStrategy.version})`,
          analysis.rationaleSummary.slice(0, 160),
          'AI Adaptation'
        );
        store.save();

        res.json({
          adapted: true,
          emptyEvaluation: false,
          entry,
          state: buildAdaptationStatePayload(workspaceId),
        });
      } catch (error) {
        console.error('AI Adaptation analysis failed:', error);
        if (error instanceof AdaptionApiError) {
          res.status(error.statusCode).json({ error: error.message });
          return;
        }
        const formatted = formatGeminiError(error);
        res.status(formatted.status).json({ error: formatted.message });
      }
    }
  );

  app.post(
    ['/api/adaption/verify', '/api/adaptation/verify'],
    requireAuth,
    async (req: AuthenticatedRequest, res) => {
      try {
        const { workspaceId, role } = req.user!;
        const evalRun = await executeWorkspaceEvaluation(workspaceId, role);
        res.json({
          evalRun,
          state: buildAdaptationStatePayload(workspaceId),
        });
      } catch (error) {
        console.error('Post-adaptation verification evaluation failed:', error);
        if (error instanceof AdaptionApiError) {
          res.status(error.statusCode).json({ error: error.message });
          return;
        }
        const formatted = formatGeminiError(error);
        res.status(formatted.status).json({ error: formatted.message });
      }
    }
  );

  app.post(
    ['/api/adaption/reset', '/api/adaptation/reset'],
    requireAuth,
    (req: AuthenticatedRequest, res) => {
      const { workspaceId } = req.user!;
      const db = store.getDb();
      const beforeStrategy = store.getWorkspaceStrategy(workspaceId);
      const resetStrategy = getDefaultAdaptationStrategy();
      const now = new Date().toISOString();
      resetStrategy.updatedAt = now;

      const changesApplied = computeStrategyChanges(beforeStrategy, resetStrategy, {
        similarityThreshold: 'Restored default similarity cutoff (0.30).',
        retrievalTopK: 'Restored default chunk count (6).',
        outcomeTopK: 'Restored default consequence outcome count (3).',
        lexicalBoostWeight: 'Disabled hybrid lexical weighting (0.00).',
        queryExpansionEnabled: 'Disabled semantic query expansion.',
        strictGroundingMode: 'Restored default strict grounding setting.',
        responseDirectives: 'Cleared custom adaptation directives.',
      });

      store.setWorkspaceStrategy(workspaceId, resetStrategy);
      const latestRun = (db.evalRuns || []).find((r) => r.workspaceId === workspaceId) || null;
      const messages = (db.chatMessages || []).filter(
        (m) => m.workspaceId === workspaceId && m.role === 'assistant'
      );
      const up = messages.filter((m) => m.feedback === 'up').length;
      const down = messages.filter((m) => m.feedback === 'down').length;

      const entry: AdaptationHistoryEntry = {
        id: `adapt-reset-${Date.now().toString(36)}`,
        workspaceId,
        createdAt: now,
        triggerType: 'reset_baseline',
        sourceEvalRunId: latestRun?.id,
        weaknessesIdentified: [],
        improvementStrategies: ['Restored baseline retrieval and response generation configuration.'],
        changesApplied,
        rationaleSummary: 'Strategy reset to Baseline v1 defaults.',
        beforeStrategy,
        afterStrategy: resetStrategy,
        baselineMetrics: buildMetricsSnapshot(latestRun, up, down),
        postAdaptationMetrics: null,
      };
      if (!Array.isArray(db.adaptationHistory)) {
        db.adaptationHistory = [];
      }
      db.adaptationHistory.unshift(entry);
      store.save();

      res.json({
        reset: true,
        entry,
        state: buildAdaptationStatePayload(workspaceId),
      });
    }
  );

  // Backward-compatible local sanitized dataset endpoints (no external API key required)
  app.get('/api/adaption/datasets', requireAuth, (req: AuthenticatedRequest, res) => {
    const { workspaceId, role } = req.user!;
    const db = store.getDb();
    const visibleDocIds = new Set(store.getDocumentsForRole(workspaceId, role).map((d) => d.id));
    const datasets = (db.adaptionDatasets || [])
      .filter((ds) => ds.workspaceId === workspaceId)
      .map((ds) => ({
        ...ds,
        rows:
          role === 'Viewer'
            ? (ds.rows || []).filter((r) => !r.sourceDocId || visibleDocIds.has(r.sourceDocId))
            : ds.rows || [],
      }));
    res.json({ datasets });
  });

  app.post(
    '/api/adaption/prepare',
    requireAuth,
    requireRole(['Admin', 'Manager', 'Member']),
    (req: AuthenticatedRequest, res) => {
      const { workspaceId, displayName } = req.user!;
      const allowedCategories: AdaptionSourceCategory[] = [
        'qa',
        'consequences',
        'unmade_decisions',
        'resurrections',
        'discoveries',
      ];
      const requestedCats = Array.isArray(req.body?.categories)
        ? req.body.categories.filter((c: unknown): c is AdaptionSourceCategory =>
            typeof c === 'string' && (allowedCategories as string[]).includes(c)
          )
        : allowedCategories;

      const categories: AdaptionSourceCategory[] =
        requestedCats.length > 0 ? requestedCats : allowedCategories;

      const maxRowsRaw = Number(req.body?.maxRows);
      const maxRows = Number.isFinite(maxRowsRaw) ? Math.max(1, Math.min(500, Math.floor(maxRowsRaw))) : 150;

      const name = String(req.body?.name || `echo_memory_${new Date().toISOString().slice(0, 10)}`)
        .trim()
        .slice(0, 120);
      const description = String(
        req.body?.description || 'Curated organizational memory dataset from Project Echo (restricted records excluded, PII redacted).'
      )
        .trim()
        .slice(0, 400);

      const db = store.getDb();
      const draft = buildEchoDatasetDraft({
        db,
        workspaceId,
        categories,
        maxRows,
      });

      if (draft.rows.length === 0) {
        res.status(400).json({
          error:
            'No eligible non-restricted records found for the selected categories.',
        });
        return;
      }

      const now = new Date().toISOString();
      const record: AdaptionDatasetRecord = {
        id: `adp-local-${Date.now().toString(36)}`,
        workspaceId,
        name,
        description,
        createdBy: displayName,
        createdAt: now,
        updatedAt: now,
        sourceCategories: categories,
        excludedRestrictedCount: draft.excludedRestrictedCount,
        totalRedactions: draft.totalRedactions,
        rows: draft.rows,
        localState: 'draft',
      };

      db.adaptionDatasets.unshift(record);
      store.save();
      res.status(201).json({ dataset: record });
    }
  );

  // Vite dev middleware or production static build
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  app.listen(CONFIG.port, '0.0.0.0', () => {
    console.log(`Project Echo server listening on http://0.0.0.0:${CONFIG.port}`);
  });
}

bootstrap().catch((err) => {
  console.error('Failed to start Project Echo server:', err);
  process.exit(1);
});
