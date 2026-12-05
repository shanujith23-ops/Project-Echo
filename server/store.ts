import fs from 'node:fs';
import path from 'node:path';
import type {
  AdaptationHistoryEntry,
  AdaptationStrategyConfig,
  AdaptionDatasetRecord,
  ChatMessage,
  ConsequenceRecord,
  DocumentChunk,
  EchoDocument,
  EvalRun,
  ExtractedEntity,
  MemoryConflict,
  NotificationItem,
  ProactiveDiscoveryResult,
  RegretAssessment,
  ResurrectionItem,
  UnmadeDecision,
  UnifiedInsightReport,
  UserRole,
  Workspace,
} from '../src/types.ts';

export interface EchoDatabase {
  workspaces: Workspace[];
  documents: EchoDocument[];
  chunks: DocumentChunk[];
  entities: ExtractedEntity[];
  conflicts: MemoryConflict[];
  unmadeDecisions: UnmadeDecision[];
  resurrectionItems: ResurrectionItem[];
  regretAssessments: RegretAssessment[];
  consequences: ConsequenceRecord[];
  insights: UnifiedInsightReport[];
  discoveries: ProactiveDiscoveryResult[];
  chatMessages: ChatMessage[];
  evalRuns: EvalRun[];
  notifications: Array<NotificationItem & { workspaceId: string }>;
  adaptionDatasets: AdaptionDatasetRecord[];
  adaptationStrategies: Record<string, AdaptationStrategyConfig>;
  adaptationHistory: AdaptationHistoryEntry[];
}

export function getDefaultAdaptationStrategy(): AdaptationStrategyConfig {
  return {
    version: 1,
    updatedAt: new Date().toISOString(),
    similarityThreshold: 0.3,
    retrievalTopK: 6,
    outcomeTopK: 3,
    lexicalBoostWeight: 0,
    queryExpansionEnabled: false,
    strictGroundingMode: true,
    responseDirectives: [],
  };
}

const DATA_DIR = path.resolve(process.cwd(), '.echo-data');
const STORE_PATH = path.join(DATA_DIR, 'store.json');

function createEmptyDb(): EchoDatabase {
  const now = new Date().toISOString();
  return {
    workspaces: [
      {
        id: 'ws-default',
        name: 'Primary Organization',
        description: 'Your private organizational memory workspace.',
        isDemo: false,
        createdAt: now,
      },
      {
        id: 'ws-nexora-demo',
        name: 'Nexora Technologies (Demo)',
        description: 'Simulated enterprise workspace for TRIVORA 2026 evaluation.',
        isDemo: true,
        createdAt: now,
      },
    ],
    documents: [],
    chunks: [],
    entities: [],
    conflicts: [],
    unmadeDecisions: [],
    resurrectionItems: [],
    regretAssessments: [],
    consequences: [],
    insights: [],
    discoveries: [],
    chatMessages: [],
    evalRuns: [],
    notifications: [],
    adaptionDatasets: [],
    adaptationStrategies: {},
    adaptationHistory: [],
  };
}

class PersistentStore {
  private db: EchoDatabase;

  constructor() {
    this.db = this.loadFromDisk();
  }

  private loadFromDisk(): EchoDatabase {
    try {
      if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true });
      }
      if (!fs.existsSync(STORE_PATH)) {
        const initial = createEmptyDb();
        this.writeAtomic(initial);
        return initial;
      }
      const raw = fs.readFileSync(STORE_PATH, 'utf8');
      const parsed = JSON.parse(raw) as Partial<EchoDatabase>;
      const fallback = createEmptyDb();
      return {
        workspaces: parsed.workspaces?.length ? parsed.workspaces : fallback.workspaces,
        documents: parsed.documents || [],
        chunks: parsed.chunks || [],
        entities: parsed.entities || [],
        conflicts: parsed.conflicts || [],
        unmadeDecisions: parsed.unmadeDecisions || [],
        resurrectionItems: parsed.resurrectionItems || [],
        regretAssessments: parsed.regretAssessments || [],
        consequences: parsed.consequences || [],
        insights: parsed.insights || [],
        discoveries: parsed.discoveries || [],
        chatMessages: parsed.chatMessages || [],
        evalRuns: Array.isArray(parsed.evalRuns) ? parsed.evalRuns : [],
        notifications: Array.isArray(parsed.notifications) ? parsed.notifications : [],
        adaptionDatasets: Array.isArray(parsed.adaptionDatasets) ? parsed.adaptionDatasets : [],
        adaptationStrategies:
          parsed.adaptationStrategies && typeof parsed.adaptationStrategies === 'object'
            ? parsed.adaptationStrategies
            : {},
        adaptationHistory: Array.isArray(parsed.adaptationHistory) ? parsed.adaptationHistory : [],
      };
    } catch (error) {
      console.error('Failed to load store.json, initializing fresh store:', error);
      return createEmptyDb();
    }
  }

  private writeAtomic(data: EchoDatabase): void {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const tmpPath = `${STORE_PATH}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(data), 'utf8');
    fs.renameSync(tmpPath, STORE_PATH);
  }

  public save(): void {
    this.writeAtomic(this.db);
  }

  public getDb(): EchoDatabase {
    return this.db;
  }

  public ensureWorkspace(workspaceId: string): Workspace | undefined {
    return this.db.workspaces.find((w) => w.id === workspaceId);
  }

  public createWorkspace(name: string, description: string): Workspace {
    const id = `ws-${Date.now().toString(36)}`;
    const ws: Workspace = {
      id,
      name: name.trim().slice(0, 80),
      description: description.trim().slice(0, 240),
      isDemo: false,
      createdAt: new Date().toISOString(),
    };
    this.db.workspaces.push(ws);
    this.save();
    return ws;
  }

  public getDocumentsForRole(workspaceId: string, role: UserRole): EchoDocument[] {
    return this.db.documents.filter(
      (d) => d.workspaceId === workspaceId && (role !== 'Viewer' || !d.restricted)
    );
  }

  public getChunksForRole(workspaceId: string, role: UserRole): DocumentChunk[] {
    return this.db.chunks.filter(
      (c) => c.workspaceId === workspaceId && (role !== 'Viewer' || !c.restricted)
    );
  }

  public getWorkspaceStrategy(workspaceId: string): AdaptationStrategyConfig {
    const existing = this.db.adaptationStrategies?.[workspaceId];
    if (!existing) {
      return getDefaultAdaptationStrategy();
    }
    const baseline = getDefaultAdaptationStrategy();
    return {
      ...baseline,
      ...existing,
      responseDirectives: Array.isArray(existing.responseDirectives)
        ? existing.responseDirectives
        : [],
    };
  }

  public setWorkspaceStrategy(workspaceId: string, strategy: AdaptationStrategyConfig): void {
    if (!this.db.adaptationStrategies) {
      this.db.adaptationStrategies = {};
    }
    this.db.adaptationStrategies[workspaceId] = {
      ...strategy,
      responseDirectives: Array.isArray(strategy.responseDirectives)
        ? strategy.responseDirectives
        : [],
    };
  }

  public clearWorkspaceData(workspaceId: string): void {
    this.db.documents = this.db.documents.filter((x) => x.workspaceId !== workspaceId);
    this.db.chunks = this.db.chunks.filter((x) => x.workspaceId !== workspaceId);
    this.db.entities = this.db.entities.filter((x) => x.workspaceId !== workspaceId);
    this.db.conflicts = this.db.conflicts.filter((x) => x.workspaceId !== workspaceId);
    this.db.unmadeDecisions = this.db.unmadeDecisions.filter((x) => x.workspaceId !== workspaceId);
    this.db.resurrectionItems = this.db.resurrectionItems.filter((x) => x.workspaceId !== workspaceId);
    this.db.regretAssessments = this.db.regretAssessments.filter((x) => x.workspaceId !== workspaceId);
    this.db.consequences = this.db.consequences.filter((x) => x.workspaceId !== workspaceId);
    this.db.insights = this.db.insights.filter((x) => x.workspaceId !== workspaceId);
    this.db.discoveries = this.db.discoveries.filter((x) => x.workspaceId !== workspaceId);
    this.db.chatMessages = this.db.chatMessages.filter((x) => x.workspaceId !== workspaceId);
    this.db.evalRuns = this.db.evalRuns.filter((x) => x.workspaceId !== workspaceId);
    this.db.notifications = this.db.notifications.filter((x) => x.workspaceId !== workspaceId);
    this.db.adaptionDatasets = this.db.adaptionDatasets.filter((x) => x.workspaceId !== workspaceId);
    if (this.db.adaptationStrategies) {
      delete this.db.adaptationStrategies[workspaceId];
    }
    if (Array.isArray(this.db.adaptationHistory)) {
      this.db.adaptationHistory = this.db.adaptationHistory.filter(
        (x) => x.workspaceId !== workspaceId
      );
    }
    this.save();
  }

  public deleteDocumentCascade(workspaceId: string, docId: string): boolean {
    const before = this.db.documents.length;
    this.db.documents = this.db.documents.filter((d) => !(d.workspaceId === workspaceId && d.id === docId));
    if (this.db.documents.length === before) return false;

    this.db.chunks = this.db.chunks.filter((c) => !(c.workspaceId === workspaceId && c.docId === docId));
    this.db.entities = this.db.entities.filter((e) => !(e.workspaceId === workspaceId && e.sourceDocId === docId));
    this.db.conflicts = this.db.conflicts.filter(
      (c) => !(c.workspaceId === workspaceId && (c.docAId === docId || c.docBId === docId))
    );
    this.db.unmadeDecisions = this.db.unmadeDecisions.filter(
      (u) => !(u.workspaceId === workspaceId && u.sourceDocId === docId)
    );
    this.db.resurrectionItems = this.db.resurrectionItems.filter(
      (r) => !(r.workspaceId === workspaceId && r.sourceDocId === docId)
    );
    this.db.insights = this.db.insights.filter(
      (i) => !(i.workspaceId === workspaceId && i.sourceDocId === docId)
    );
    this.save();
    return true;
  }

  public addNotification(workspaceId: string, title: string, detail: string, module: string): void {
    this.db.notifications.unshift({
      id: `notif-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      workspaceId,
      title,
      detail,
      module,
      createdAt: new Date().toISOString(),
      read: false,
    });
    if (this.db.notifications.length > 100) {
      this.db.notifications = this.db.notifications.slice(0, 100);
    }
  }
}

export const store = new PersistentStore();
