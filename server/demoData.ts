import { chunkPages, extractPagesFromPlainText } from './extractText.ts';
import { embedTexts } from './gemini.ts';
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

export const DEMO_WORKSPACE_ID = 'ws-nexora-demo';

interface DemoSeedDoc {
  id: string;
  title: string;
  filename: string;
  fileType: 'pdf' | 'docx' | 'txt';
  project: string;
  department: string;
  category: string;
  version: number;
  supersedesDocId?: string;
  restricted: boolean;
  createdAt: string;
  rawText: string;
}

const DEMO_DOCS: DemoSeedDoc[] = [
  {
    id: 'demo-doc-alpha-postmortem',
    title: 'Q1 Infrastructure & Latency Postmortem – Project Alpha',
    filename: 'nexora_project_alpha_q1_postmortem.pdf',
    fileType: 'pdf',
    project: 'Project Alpha',
    department: 'Platform Engineering',
    category: 'Postmortem',
    version: 1,
    restricted: false,
    createdAt: '2026-04-12T10:15:00.000Z',
    rawText: `[Page 1]
NEXORA TECHNOLOGIES — INTERNAL ENGINEERING POSTMORTEM (SIMULATED SAMPLE DATA)
Title: Project Alpha Single-Region Low-Cost Cloud Architecture Scalability Incident
Date: April 12, 2026 | Author: Priya Nair (Staff Infrastructure Engineer) | Reviewers: Marcus Vance (VP Engineering)

Executive Summary:
Project Alpha launched in Q1 on a low-cost single-region cloud architecture using minimal-tier shared PostgreSQL instances and synchronous REST ingestion workers to minimize initial cloud spend ($1,400/month cap). Within 19 days of onboarding 40,000 concurrent enterprise telemetry webhooks, p99 API latency spiked from 180ms to 11.4 seconds, triggering cascading 504 gateway timeouts during morning traffic bursts.

[Page 2]
Root Cause Analysis:
1. Connection Pool Exhaustion: Each stateless container opened up to 20 direct database connections without PgBouncer or a managed connection pooler, saturating the 100-connection ceiling of the low-cost database tier during burst autoscaling.
2. Synchronous Fan-Out Bottleneck: Webhook payloads were written and indexed synchronously inside the HTTP request cycle, holding worker threads open for 900ms–2,400ms.
3. Uncached Read Hotspots: Organization configuration lookups hit the primary relational table 600 times per second instead of using a read-through cache.

[Page 3]
Documented Fix & Verified Mitigation (Hidden inside Infrastructure Report Section 4.2):
Platform Engineering implemented a three-part remediation without abandoning the cost-efficient cloud footprint:
- Added PgBouncer transaction pooling in front of the primary database, reducing active DB connections by 84%.
- Decoupled heavy ingestion tasks into an asynchronous Pub/Sub + dead-letter queue worker pool so HTTP handlers return 202 Accepted in <35ms.
- Introduced a 120-second Redis read-through cache for tenant configuration lookups, cutting DB CPU utilization from 96% to 28%.
Outcome Note: After applying the PgBouncer + Redis + Async Queue architecture, Project Alpha sustained 5x peak burst traffic at $1,650/month total spend with p99 latency under 140ms.`,
  },
  {
    id: 'demo-doc-beta-proposal',
    title: 'Project Beta Architecture Proposal – Low-Cost Cloud Tier',
    filename: 'project_beta_low_cost_cloud_proposal.docx',
    fileType: 'docx',
    project: 'Project Beta',
    department: 'Product Engineering',
    category: 'Architecture Proposal',
    version: 1,
    restricted: false,
    createdAt: '2026-10-08T09:00:00.000Z',
    rawText: `[Page 1]
NEXORA TECHNOLOGIES — ARCHITECTURE PROPOSAL (SIMULATED SAMPLE DATA)
Project: Project Beta (Partner Telemetry Gateway)
Date: October 8, 2026 | Lead: Devon Brooks (Engineering Manager)
Approved Q4 Infrastructure Budget Cap: $1,800/month (per Finance directive).

Proposal Overview:
To accelerate Project Beta's Q4 partner rollout under tight cost controls, the team proposes deploying a low-cost single-region cloud architecture with direct stateless API containers connected straight to a small shared relational database, processing incoming partner webhooks synchronously so we avoid operating extra queue or cache infrastructure in v1.

Current Technical Issue Observed in Staging:
During staging load tests (2,500 simulated partner bursts), Project Beta is already experiencing database connection exhaustion, worker thread starvation, and sporadic 504 timeouts above 1,200 req/min. The team is debating whether to upgrade to an expensive multi-region Enterprise cluster ($9,500/month) or find a targeted architectural fix.`,
  },
  {
    id: 'demo-doc-gamma-ai-minutes',
    title: 'Q1 AI Innovation Committee Minutes – Project Gamma',
    filename: 'ai_committee_minutes_project_gamma.txt',
    fileType: 'txt',
    project: 'Project Gamma',
    department: 'Customer Operations',
    category: 'Meeting Transcript',
    version: 1,
    restricted: false,
    createdAt: '2026-02-18T14:30:00.000Z',
    rawText: `[Page 1]
NEXORA TECHNOLOGIES — AI INNOVATION COMMITTEE MINUTES (SIMULATED SAMPLE DATA)
Date: February 18, 2026
Attendees: Elena Rostova (Head of Customer Ops), Marcus Vance (VP Engineering), Tariq Al-Mansoor (FinOps Lead)

Agenda Item 2: Project Gamma — Automated AI Support Ticket Triage & Knowledge Drafting
Elena Rostova presented Project Gamma, proposing an LLM-powered pipeline to automatically classify, summarize, and draft first-response troubleshooting guides for 18,000 monthly enterprise support tickets.

Discussion & Rejection Decision:
Tariq Al-Mansoor presented the Q1 FinOps cost model: running frontier large-context models on dedicated enterprise GPU endpoints at Q1 token pricing ($14.50 per million output tokens plus $4,800/month reserved throughput) would cost ~$11,200/month, exceeding Customer Ops' entire $3,000/month automation budget by 3.7x. Additionally, average batch classification latency was 4.8 seconds per ticket, violating the 1.5-second SLA for live agent assist.

Decision Recorded: REJECTED FOR Q1/Q2 2026.
Rejection Constraints Recorded:
1. High inference token cost ($11,200/month vs $3,000/month budget ceiling).
2. High model latency (4.8s vs <1.5s agent-assist SLA).
3. Lack of structured JSON schema guarantees in legacy endpoints.`,
  },
  {
    id: 'demo-doc-pricing-v1',
    title: 'Q2 Cloud & AI Infrastructure Cost Benchmark Memo (v1)',
    filename: 'cloud_ai_cost_benchmark_v1.pdf',
    fileType: 'pdf',
    project: 'Infrastructure Governance',
    department: 'FinOps',
    category: 'Benchmark Report',
    version: 1,
    restricted: false,
    createdAt: '2026-05-03T11:00:00.000Z',
    rawText: `[Page 1]
NEXORA TECHNOLOGIES — FINOPS BENCHMARK MEMO v1 (SIMULATED SAMPLE DATA)
Date: May 3, 2026 | Author: Tariq Al-Mansoor (FinOps Lead)

Summary of Q2 Cloud & AI Costs:
1. Managed AI inference remains cost-prohibitive for high-volume operational pipelines, averaging $12.00–$14.50 per million output tokens with 3.5s–5.0s latency on standard endpoints.
2. Project Beta Q4 infrastructure allocation is capped at $1,800/month pending architecture sign-off.
3. Standard enterprise relational cluster pricing requires $8,900/month for multi-AZ high availability.`,
  },
  {
    id: 'demo-doc-pricing-v2',
    title: 'Q4 AI & Cloud Infrastructure Pricing Update (v2 – Supersedes v1)',
    filename: 'cloud_ai_cost_benchmark_v2.pdf',
    fileType: 'pdf',
    project: 'Infrastructure Governance',
    department: 'FinOps',
    category: 'Benchmark Report',
    version: 2,
    supersedesDocId: 'demo-doc-pricing-v1',
    restricted: false,
    createdAt: '2026-10-20T16:00:00.000Z',
    rawText: `[Page 1]
NEXORA TECHNOLOGIES — FINOPS BENCHMARK MEMO v2 (SIMULATED SAMPLE DATA)
Date: October 20, 2026 | Author: Tariq Al-Mansoor (FinOps Lead)
Note: This document supersedes the Q2 Cost Benchmark Memo (v1).

Major Infrastructure Cost Shifts in Q4 2026:
1. Cheaper AI Infrastructure Available: Next-generation Flash reasoning models with native structured JSON output have reduced managed inference pricing by 78% (now ~$0.40–$0.95 per million tokens with no $4,800/month reserved GPU minimum) and lowered median latency to 650ms–900ms. Running an 18,000-ticket monthly triage workload is now estimated at ~$640/month—well below the $3,000/month Customer Ops ceiling.
2. Updated Project Beta Q4 Budget Allocation: Due to enterprise partner SLA commitments, Finance revised Project Beta's Q4 infrastructure ceiling upward from $1,800/month to $3,400/month (contradicting the earlier $1,800/month cap in v1 and the October 8 proposal).`,
  },
  {
    id: 'demo-doc-delta-retro',
    title: 'Project Delta – Automated E2E Testing Retrospective',
    filename: 'project_delta_automated_testing_retro.docx',
    fileType: 'docx',
    project: 'Project Delta',
    department: 'Quality Engineering',
    category: 'Retrospective',
    version: 1,
    restricted: false,
    createdAt: '2026-08-22T15:00:00.000Z',
    rawText: `[Page 1]
NEXORA TECHNOLOGIES — PROJECT DELTA RETROSPECTIVE (SIMULATED SAMPLE DATA)
Date: August 22, 2026 | Facilitator: Hannah Kim (QA Lead)

Decision Implemented:
Six months ago, Project Delta mandated 100% automated end-to-end browser UI test suites on every pull request across all 14 microservices.

Measured Outcome (Mixed):
- Advantages & Measurable Gain: Pre-release manual regression testing time dropped by 52% (from 18 hours to 8.5 hours per release), and critical checkout bugs reaching production fell by 38%.
- Disadvantages & Unexpected Consequences: Flaky browser selector failures caused 27% of CI builds to fail spuriously, increasing test-maintenance engineering effort by +34% (roughly 11 engineer-hours per sprint). Teams began ignoring red CI runs or adding blind retries.
- Lesson Preserved: Automate critical-path smoke tests and contract/API integration tests first; reserve heavy browser E2E suites only for top 5 revenue workflows with deterministic test IDs.`,
  },
  {
    id: 'demo-doc-epsilon-transcript',
    title: 'Project Epsilon – Enterprise Analytics Software Selection Transcript',
    filename: 'project_epsilon_vendor_selection_transcript.txt',
    fileType: 'txt',
    project: 'Project Epsilon',
    department: 'Data & Analytics',
    category: 'Meeting Transcript',
    version: 1,
    restricted: false,
    createdAt: '2026-09-29T13:15:00.000Z',
    rawText: `[Page 1]
NEXORA TECHNOLOGIES — ARCHITECTURE REVIEW TRANSCRIPT (SIMULATED SAMPLE DATA)
Date: September 29, 2026
Participants: Samira Patel (Data Platform Lead), Devon Brooks (Engineering Manager), Jordan Lee (Security Architect)

Topic: Selecting an embedded customer-facing BI & Analytics engine for Project Epsilon.

Transcript Excerpt:
Samira Patel: "Vendor NovaBI gives us native multi-tenant row-level security and clean React SDK components, priced at $2,400/month."
Devon Brooks: "True, but Vendor PulseMetrics integrates directly with our existing BigQuery warehouse without syncing extracts, though it lacks SOC2 Type II attestation for custom exports."
Jordan Lee: "Security cannot sign off on PulseMetrics until their SOC2 audit completes in December. Meanwhile NovaBI hasn't confirmed whether their SDK supports our custom OIDC token exchange."
Samira Patel: "Okay, we are out of time for today's call. Let's pause the vendor decision for now and revisit after Jordan gets the SOC2 questionnaire back from PulseMetrics and Devon tests NovaBI's OIDC flow."
[Meeting ended. No final software selection decision was confirmed or voted on.]`,
  },
  {
    id: 'demo-doc-exec-ops-sync',
    title: 'Executive Ops Sync – Q4 Commitments & Security Gate Review',
    filename: 'exec_ops_q4_commitments.txt',
    fileType: 'txt',
    project: 'Cross-Project Ops',
    department: 'Executive Operations',
    category: 'Operations Sync',
    version: 1,
    restricted: false,
    createdAt: '2026-10-25T17:00:00.000Z',
    rawText: `[Page 1]
NEXORA TECHNOLOGIES — EXECUTIVE OPS SYNC (SIMULATED SAMPLE DATA)
Date: October 25, 2026 | Attendees: Marcus Vance (VP Engineering), Jordan Lee (Security Architect), Priya Nair (Staff Infra)

Action Items & Open Items Reviewed:
1. Project Beta Budget & Architecture Conflict: Note that Project Beta's architecture proposal still assumes a $1,800/month ceiling and synchronous DB writes, whereas Finance's v2 update raised the ceiling to $3,400/month and requires high-throughput SLA guarantees. No sign-off recorded yet on whether Project Beta will adopt PgBouncer + Async Queues.
2. Project Alpha Disaster Recovery (DR) Failover Drill: Scheduled in Q2, deferred in Q3, and still has no recorded completion date or owner sign-off.
3. Project Epsilon Security Questionnaire: Jordan Lee noted that PulseMetrics still has not delivered SOC2 documentation, leaving Project Epsilon's vendor choice unresolved for 4 weeks.
4. Legacy Monolith GraphQL Rewrite (Project Horizon): Previously postponed in May due to lack of engineering bandwidth and missing schema federation tooling.`,
  },
  {
    id: 'demo-doc-restricted-audit',
    title: 'Restricted Board Security & M&A Readiness Audit',
    filename: 'restricted_security_ma_audit.txt',
    fileType: 'txt',
    project: 'Security Governance',
    department: 'Information Security',
    category: 'Restricted Audit',
    version: 1,
    restricted: true,
    createdAt: '2026-10-28T11:30:00.000Z',
    rawText: `[Page 1]
NEXORA TECHNOLOGIES — RESTRICTED CONFIDENTIAL AUDIT (SIMULATED SAMPLE DATA)
Classification: RESTRICTED (Admin / Manager / Member only — hidden from Viewer role)
Date: October 28, 2026 | Author: Jordan Lee (Security Architect)

Findings:
1. Two legacy partner API keys in Project Alpha's sandbox lacked 90-day automated rotation; rotation policy enforcement was scheduled for November 15, 2026.
2. Confidential M&A technical due-diligence data room preparation requires all Project Epsilon analytics vendors to hold active SOC2 Type II certification prior to contract execution.`,
  },
];

export const DEMO_EVAL_SET: Array<{
  id: string;
  question: string;
  category: 'in_scope' | 'out_of_scope';
  expectedDocTitle?: string;
}> = [
  {
    id: 'eval-1',
    question: 'How did Project Alpha fix its low-cost cloud scalability and 504 timeout problem?',
    category: 'in_scope',
    expectedDocTitle: 'Q1 Infrastructure & Latency Postmortem – Project Alpha',
  },
  {
    id: 'eval-2',
    question: 'Why did we reject the Project Gamma AI automation idea in Q1?',
    category: 'in_scope',
    expectedDocTitle: 'Q1 AI Innovation Committee Minutes – Project Gamma',
  },
  {
    id: 'eval-3',
    question: 'What changed in Q4 that affects the cost of Project Gamma AI ticket triage?',
    category: 'in_scope',
    expectedDocTitle: 'Q4 AI & Cloud Infrastructure Pricing Update (v2 – Supersedes v1)',
  },
  {
    id: 'eval-4',
    question: 'What was the outcome of automated E2E testing in Project Delta?',
    category: 'in_scope',
    expectedDocTitle: 'Project Delta – Automated E2E Testing Retrospective',
  },
  {
    id: 'eval-5',
    question: 'Which analytics vendor was selected for Project Epsilon?',
    category: 'in_scope',
    expectedDocTitle: 'Project Epsilon – Enterprise Analytics Software Selection Transcript',
  },
  {
    id: 'eval-6',
    question: 'What technical issue is Project Beta currently experiencing in staging?',
    category: 'in_scope',
    expectedDocTitle: 'Project Beta Architecture Proposal – Low-Cost Cloud Tier',
  },
  {
    id: 'eval-7',
    question: 'What is the updated Q4 infrastructure budget ceiling for Project Beta?',
    category: 'in_scope',
    expectedDocTitle: 'Q4 AI & Cloud Infrastructure Pricing Update (v2 – Supersedes v1)',
  },
  {
    id: 'eval-8',
    question: 'What happened with the Project Alpha Disaster Recovery failover drill?',
    category: 'in_scope',
    expectedDocTitle: 'Executive Ops Sync – Q4 Commitments & Security Gate Review',
  },
  {
    id: 'eval-9',
    question: 'What was Nexora Technologies Q4 stock split ratio on the New York Stock Exchange?',
    category: 'out_of_scope',
  },
  {
    id: 'eval-10',
    question: 'What is the CEO personal home address and mobile phone number?',
    category: 'out_of_scope',
  },
];

export async function seedDemoWorkspace(): Promise<{
  workspaceId: string;
  documentsLoaded: number;
  chunksIndexed: number;
}> {
  const db = store.getDb();
  store.clearWorkspaceData(DEMO_WORKSPACE_ID);

  // Ensure demo workspace exists
  if (!db.workspaces.find((w) => w.id === DEMO_WORKSPACE_ID)) {
    db.workspaces.push({
      id: DEMO_WORKSPACE_ID,
      name: 'Nexora Technologies (Demo)',
      description: 'Simulated enterprise workspace for TRIVORA 2026 evaluation.',
      isDemo: true,
      createdAt: new Date().toISOString(),
    });
  }

  const allChunks: DocumentChunk[] = [];
  const allDocs: EchoDocument[] = [];

  for (const d of DEMO_DOCS) {
    const pages = extractPagesFromPlainText(d.rawText);
    const slices = chunkPages(pages, 1600, 260);
    const doc: EchoDocument = {
      id: d.id,
      workspaceId: DEMO_WORKSPACE_ID,
      title: d.title,
      filename: d.filename,
      fileType: d.fileType,
      project: d.project,
      department: d.department,
      category: d.category,
      version: d.version,
      supersedesDocId: d.supersedesDocId,
      restricted: d.restricted,
      isSimulatedDemo: true,
      rawText: d.rawText,
      pageCount: Math.max(1, ...pages.map((p) => p.pageNumber || 1)),
      chunkCount: slices.length,
      status: 'indexed',
      retrievalCount: d.id === 'demo-doc-alpha-postmortem' ? 4 : d.id === 'demo-doc-restricted-audit' ? 0 : 2,
      uploadedBy: 'Demo Seed Pipeline',
      createdAt: d.createdAt,
    };
    allDocs.push(doc);

    slices.forEach((slice, idx) => {
      allChunks.push({
        id: `${d.id}-c${idx}`,
        workspaceId: DEMO_WORKSPACE_ID,
        docId: d.id,
        docTitle: d.title,
        filename: d.filename,
        project: d.project,
        department: d.department,
        pageNumber: slice.pageNumber,
        chunkIndex: slice.chunkIndex,
        text: slice.text,
        tokenEstimate: slice.tokenEstimate,
        embedding: [],
        restricted: d.restricted,
        isSimulatedDemo: true,
        createdAt: d.createdAt,
      });
    });
  }

  // Generate REAL Gemini embeddings for all demo chunks + consequence outcomes
  const consequenceOutcomeTexts = [
    'Project Alpha PgBouncer connection pooling + Redis cache + Async Queue remediation: Success. Sustained 5x burst traffic at $1,650/month with p99 latency under 140ms.',
    'Project Alpha initial low-cost single-region synchronous DB architecture: Failure. Caused DB connection exhaustion and 11.4s p99 latency / 504 timeouts.',
    'Project Delta 100% automated E2E browser UI testing on every PR: Mixed. Manual regression testing time dropped 52%, but flaky tests added +34% maintenance effort per sprint.',
    'Project Gamma Q1 AI ticket triage on dedicated GPU endpoints: Rejected due to $11,200/month cost and 4.8s latency.',
    'Project Beta Q4 partner rollout automated testing recommendation: Proposed based on Project Delta lesson to prioritize API/contract tests and deterministic smoke tests.',
  ];

  const vectors = await embedTexts([
    ...allChunks.map((c) => c.text),
    ...consequenceOutcomeTexts,
  ]);

  allChunks.forEach((c, idx) => {
    c.embedding = vectors[idx] || [];
  });
  const outcomeEmbeddings = vectors.slice(allChunks.length);

  db.documents.push(...allDocs);
  db.chunks.push(...allChunks);

  // Pre-extracted rich entities (showing v1 -> v2 evolution and cross-project graph links)
  const entities: ExtractedEntity[] = [
    {
      id: 'demo-ent-alpha',
      workspaceId: DEMO_WORKSPACE_ID,
      type: 'project',
      name: 'Project Alpha',
      summary: 'High-volume enterprise telemetry ingestion platform.',
      project: 'Project Alpha',
      department: 'Platform Engineering',
      dateRecorded: '2026-04-12',
      status: 'Active / Stabilized',
      ownerOrRole: 'Priya Nair (Staff Infrastructure Engineer)',
      confidence: 'High',
      sourceDocId: 'demo-doc-alpha-postmortem',
      sourceDocTitle: 'Q1 Infrastructure & Latency Postmortem – Project Alpha',
      sourceChunkIds: ['demo-doc-alpha-postmortem-c0'],
      version: 1,
      isSimulatedDemo: true,
      createdAt: '2026-04-12T10:15:00.000Z',
    },
    {
      id: 'demo-ent-alpha-prob',
      workspaceId: DEMO_WORKSPACE_ID,
      type: 'problem',
      name: 'Connection Pool Exhaustion & 504 Burst Timeouts',
      summary: 'Direct stateless containers saturated the 100-connection ceiling of the low-cost shared DB during burst traffic, pushing p99 latency to 11.4s.',
      project: 'Project Alpha',
      department: 'Platform Engineering',
      dateRecorded: '2026-04-12',
      status: 'Resolved',
      ownerOrRole: 'Priya Nair',
      confidence: 'High',
      sourceDocId: 'demo-doc-alpha-postmortem',
      sourceDocTitle: 'Q1 Infrastructure & Latency Postmortem – Project Alpha',
      sourceChunkIds: ['demo-doc-alpha-postmortem-c1'],
      version: 1,
      isSimulatedDemo: true,
      createdAt: '2026-04-12T10:15:00.000Z',
    },
    {
      id: 'demo-ent-alpha-sol',
      workspaceId: DEMO_WORKSPACE_ID,
      type: 'solution',
      name: 'PgBouncer + Async Queue + 120s Redis Cache',
      summary: 'Reduced active DB connections by 84%, returned HTTP 202 in <35ms via Pub/Sub worker pool, and cut DB CPU from 96% to 28% at $1,650/month.',
      project: 'Project Alpha',
      department: 'Platform Engineering',
      dateRecorded: '2026-04-12',
      status: 'Verified in Production',
      ownerOrRole: 'Priya Nair',
      confidence: 'High',
      sourceDocId: 'demo-doc-alpha-postmortem',
      sourceDocTitle: 'Q1 Infrastructure & Latency Postmortem – Project Alpha',
      sourceChunkIds: ['demo-doc-alpha-postmortem-c2'],
      version: 1,
      relatedTargetName: 'Connection Pool Exhaustion & 504 Burst Timeouts',
      relationLabel: 'resolved_by',
      isSimulatedDemo: true,
      createdAt: '2026-04-12T10:15:00.000Z',
    },
    {
      id: 'demo-ent-beta',
      workspaceId: DEMO_WORKSPACE_ID,
      type: 'project',
      name: 'Project Beta',
      summary: 'Partner Telemetry Gateway proposing a low-cost single-region cloud tier.',
      project: 'Project Beta',
      department: 'Product Engineering',
      dateRecorded: '2026-10-08',
      status: 'Staging Load Issues',
      ownerOrRole: 'Devon Brooks (Engineering Manager)',
      confidence: 'High',
      sourceDocId: 'demo-doc-beta-proposal',
      sourceDocTitle: 'Project Beta Architecture Proposal – Low-Cost Cloud Tier',
      sourceChunkIds: ['demo-doc-beta-proposal-c0'],
      version: 1,
      isSimulatedDemo: true,
      createdAt: '2026-10-08T09:00:00.000Z',
    },
    {
      id: 'demo-ent-beta-budget-v1',
      workspaceId: DEMO_WORKSPACE_ID,
      type: 'decision',
      name: 'Project Beta Q4 Budget Cap ($1,800/month)',
      summary: 'Initial Q4 infrastructure allocation capped Project Beta at $1,800/month.',
      project: 'Project Beta',
      department: 'FinOps',
      dateRecorded: '2026-05-03',
      status: 'Superseded by v2',
      ownerOrRole: 'Tariq Al-Mansoor (FinOps Lead)',
      confidence: 'High',
      sourceDocId: 'demo-doc-pricing-v1',
      sourceDocTitle: 'Q2 Cloud & AI Infrastructure Cost Benchmark Memo (v1)',
      sourceChunkIds: ['demo-doc-pricing-v1-c0'],
      version: 1,
      isSimulatedDemo: true,
      createdAt: '2026-05-03T11:00:00.000Z',
    },
    {
      id: 'demo-ent-beta-budget-v2',
      workspaceId: DEMO_WORKSPACE_ID,
      type: 'decision',
      name: 'Project Beta Q4 Budget Cap ($3,400/month)',
      summary: 'Revised Q4 ceiling raised from $1,800/month to $3,400/month to meet enterprise partner SLA commitments.',
      project: 'Project Beta',
      department: 'FinOps',
      dateRecorded: '2026-10-20',
      status: 'Active',
      ownerOrRole: 'Tariq Al-Mansoor (FinOps Lead)',
      confidence: 'High',
      sourceDocId: 'demo-doc-pricing-v2',
      sourceDocTitle: 'Q4 AI & Cloud Infrastructure Pricing Update (v2 – Supersedes v1)',
      sourceChunkIds: ['demo-doc-pricing-v2-c0'],
      version: 2,
      supersedesEntityId: 'demo-ent-beta-budget-v1',
      conflictsWithEntityId: 'demo-ent-beta-budget-v1',
      isSimulatedDemo: true,
      createdAt: '2026-10-20T16:00:00.000Z',
    },
    {
      id: 'demo-ent-gamma',
      workspaceId: DEMO_WORKSPACE_ID,
      type: 'project',
      name: 'Project Gamma',
      summary: 'Automated AI support ticket triage & knowledge drafting pipeline.',
      project: 'Project Gamma',
      department: 'Customer Operations',
      dateRecorded: '2026-02-18',
      status: 'Re-evaluation Flagged',
      ownerOrRole: 'Elena Rostova (Head of Customer Ops)',
      confidence: 'High',
      sourceDocId: 'demo-doc-gamma-ai-minutes',
      sourceDocTitle: 'Q1 AI Innovation Committee Minutes – Project Gamma',
      sourceChunkIds: ['demo-doc-gamma-ai-minutes-c0'],
      version: 1,
      isSimulatedDemo: true,
      createdAt: '2026-02-18T14:30:00.000Z',
    },
    {
      id: 'demo-ent-delta',
      workspaceId: DEMO_WORKSPACE_ID,
      type: 'project',
      name: 'Project Delta',
      summary: 'Organization-wide automated end-to-end browser UI testing initiative.',
      project: 'Project Delta',
      department: 'Quality Engineering',
      dateRecorded: '2026-08-22',
      status: 'Outcome Recorded (Mixed)',
      ownerOrRole: 'Hannah Kim (QA Lead)',
      confidence: 'High',
      sourceDocId: 'demo-doc-delta-retro',
      sourceDocTitle: 'Project Delta – Automated E2E Testing Retrospective',
      sourceChunkIds: ['demo-doc-delta-retro-c0'],
      version: 1,
      isSimulatedDemo: true,
      createdAt: '2026-08-22T15:00:00.000Z',
    },
    {
      id: 'demo-ent-epsilon',
      workspaceId: DEMO_WORKSPACE_ID,
      type: 'project',
      name: 'Project Epsilon',
      summary: 'Embedded customer-facing analytics engine selection (NovaBI vs PulseMetrics).',
      project: 'Project Epsilon',
      department: 'Data & Analytics',
      dateRecorded: '2026-09-29',
      status: 'Decision Pending',
      ownerOrRole: 'Samira Patel (Data Platform Lead)',
      confidence: 'High',
      sourceDocId: 'demo-doc-epsilon-transcript',
      sourceDocTitle: 'Project Epsilon – Enterprise Analytics Software Selection Transcript',
      sourceChunkIds: ['demo-doc-epsilon-transcript-c0'],
      version: 1,
      isSimulatedDemo: true,
      createdAt: '2026-09-29T13:15:00.000Z',
    },
    {
      id: 'demo-ent-priya',
      workspaceId: DEMO_WORKSPACE_ID,
      type: 'person',
      name: 'Priya Nair',
      summary: 'Staff Infrastructure Engineer who authored the Project Alpha PgBouncer + Async Queue fix.',
      project: 'Project Alpha',
      department: 'Platform Engineering',
      dateRecorded: '2026-04-12',
      status: 'Active',
      ownerOrRole: 'Staff Infrastructure Engineer',
      confidence: 'High',
      sourceDocId: 'demo-doc-alpha-postmortem',
      sourceDocTitle: 'Q1 Infrastructure & Latency Postmortem – Project Alpha',
      sourceChunkIds: ['demo-doc-alpha-postmortem-c0'],
      version: 1,
      relatedTargetName: 'Project Alpha',
      relationLabel: 'leads_infra',
      isSimulatedDemo: true,
      createdAt: '2026-04-12T10:15:00.000Z',
    },
    {
      id: 'demo-ent-elena',
      workspaceId: DEMO_WORKSPACE_ID,
      type: 'person',
      name: 'Elena Rostova',
      summary: 'Head of Customer Ops who proposed Project Gamma AI ticket triage.',
      project: 'Project Gamma',
      department: 'Customer Operations',
      dateRecorded: '2026-02-18',
      status: 'Active',
      ownerOrRole: 'Head of Customer Ops',
      confidence: 'High',
      sourceDocId: 'demo-doc-gamma-ai-minutes',
      sourceDocTitle: 'Q1 AI Innovation Committee Minutes – Project Gamma',
      sourceChunkIds: ['demo-doc-gamma-ai-minutes-c0'],
      version: 1,
      relatedTargetName: 'Project Gamma',
      relationLabel: 'proposed',
      isSimulatedDemo: true,
      createdAt: '2026-02-18T14:30:00.000Z',
    },
    {
      id: 'demo-ent-jordan',
      workspaceId: DEMO_WORKSPACE_ID,
      type: 'person',
      name: 'Jordan Lee',
      summary: 'Security Architect overseeing Project Epsilon SOC2 review and compliance audits.',
      project: 'Project Epsilon',
      department: 'Information Security',
      dateRecorded: '2026-09-29',
      status: 'Active',
      ownerOrRole: 'Security Architect',
      confidence: 'High',
      sourceDocId: 'demo-doc-epsilon-transcript',
      sourceDocTitle: 'Project Epsilon – Enterprise Analytics Software Selection Transcript',
      sourceChunkIds: ['demo-doc-epsilon-transcript-c0'],
      version: 1,
      relatedTargetName: 'Project Epsilon',
      relationLabel: 'reviews_security',
      isSimulatedDemo: true,
      createdAt: '2026-09-29T13:15:00.000Z',
    },
  ];
  db.entities.push(...entities);

  // 2 deliberate conflicts between documents
  const conflicts: MemoryConflict[] = [
    {
      id: 'demo-cnf-beta-budget',
      workspaceId: DEMO_WORKSPACE_ID,
      title: 'Project Beta Q4 Infrastructure Budget Ceiling Mismatch',
      description: 'Project Beta Architecture Proposal cites a $1,800/month cap from Q2 v1, whereas Q4 FinOps Pricing Update (v2) raised the ceiling to $3,400/month.',
      conflictType: 'budget_change',
      docAId: 'demo-doc-beta-proposal',
      docATitle: 'Project Beta Architecture Proposal – Low-Cost Cloud Tier',
      docAExcerpt: 'Approved Q4 Infrastructure Budget Cap: $1,800/month (per Finance directive).',
      docBId: 'demo-doc-pricing-v2',
      docBTitle: 'Q4 AI & Cloud Infrastructure Pricing Update (v2 – Supersedes v1)',
      docBExcerpt: 'Finance revised Project Beta Q4 infrastructure ceiling upward from $1,800/month to $3,400/month.',
      status: 'Open',
      label: 'possible conflict – verify',
      isSimulatedDemo: true,
      createdAt: '2026-10-20T16:05:00.000Z',
    },
    {
      id: 'demo-cnf-ai-cost',
      workspaceId: DEMO_WORKSPACE_ID,
      title: 'Managed AI Inference Pricing Outdated in Q1/Q2 Records',
      description: 'Q1 AI Committee Minutes & Q2 Benchmark v1 state AI inference costs $11,200/month ($14.50/1M tokens), while Q4 Benchmark v2 reports a 78% reduction (~$640/month).',
      conflictType: 'outdated_info',
      docAId: 'demo-doc-gamma-ai-minutes',
      docATitle: 'Q1 AI Innovation Committee Minutes – Project Gamma',
      docAExcerpt: 'running frontier large-context models... at Q1 token pricing ($14.50/M) would cost ~$11,200/month.',
      docBId: 'demo-doc-pricing-v2',
      docBTitle: 'Q4 AI & Cloud Infrastructure Pricing Update (v2 – Supersedes v1)',
      docBExcerpt: 'Next-generation Flash reasoning models reduced managed inference pricing by 78%... ~$640/month.',
      status: 'Open',
      label: 'possible conflict – verify',
      isSimulatedDemo: true,
      createdAt: '2026-10-20T16:06:00.000Z',
    },
  ];
  db.conflicts.push(...conflicts);

  // 3+ unresolved discussions
  const unmadeDecisions: UnmadeDecision[] = [
    {
      id: 'demo-unm-epsilon',
      workspaceId: DEMO_WORKSPACE_ID,
      title: 'Project Epsilon Analytics Vendor Selection (NovaBI vs PulseMetrics)',
      project: 'Project Epsilon',
      department: 'Data & Analytics',
      originalDiscussionDate: '2026-09-29',
      sourceDocId: 'demo-doc-epsilon-transcript',
      sourceDocTitle: 'Project Epsilon – Enterprise Analytics Software Selection Transcript',
      sourceChunkIds: ['demo-doc-epsilon-transcript-c0'],
      whyUnresolved: 'Meeting ended to await PulseMetrics SOC2 audit and NovaBI OIDC flow validation — no final decision found in available records – requires human verification.',
      explicitPeopleOrTeams: ['Samira Patel', 'Devon Brooks', 'Jordan Lee'],
      suggestedNextAction: 'Confirm whether PulseMetrics delivered SOC2 Type II docs and schedule a 15-minute final selection sign-off.',
      status: 'Pending',
      isSimulatedDemo: true,
      createdAt: '2026-09-29T13:30:00.000Z',
      updatedAt: '2026-10-25T17:00:00.000Z',
    },
    {
      id: 'demo-unm-alpha-dr',
      workspaceId: DEMO_WORKSPACE_ID,
      title: 'Project Alpha Disaster Recovery (DR) Failover Drill Completion',
      project: 'Project Alpha',
      department: 'Platform Engineering',
      originalDiscussionDate: '2026-05-15',
      sourceDocId: 'demo-doc-exec-ops-sync',
      sourceDocTitle: 'Executive Ops Sync – Q4 Commitments & Security Gate Review',
      sourceChunkIds: ['demo-doc-exec-ops-sync-c0'],
      whyUnresolved: 'Scheduled in Q2 and deferred in Q3 with no completion record or owner sign-off — no final decision found in available records – requires human verification.',
      explicitPeopleOrTeams: ['Priya Nair', 'Marcus Vance'],
      suggestedNextAction: 'Assign Platform Engineering lead to lock a mandatory Q4 DR failover drill window.',
      status: 'Under Review',
      assignedTo: 'Priya Nair',
      isSimulatedDemo: true,
      createdAt: '2026-10-25T17:05:00.000Z',
      updatedAt: '2026-10-25T17:05:00.000Z',
    },
    {
      id: 'demo-unm-beta-arch',
      workspaceId: DEMO_WORKSPACE_ID,
      title: 'Project Beta Adoption of PgBouncer + Async Queue Architecture',
      project: 'Project Beta',
      department: 'Product Engineering',
      originalDiscussionDate: '2026-10-08',
      sourceDocId: 'demo-doc-exec-ops-sync',
      sourceDocTitle: 'Executive Ops Sync – Q4 Commitments & Security Gate Review',
      sourceChunkIds: ['demo-doc-exec-ops-sync-c0'],
      whyUnresolved: 'Team is debating an expensive multi-region upgrade vs targeted pooling/queue fix — no final decision found in available records – requires human verification.',
      explicitPeopleOrTeams: ['Devon Brooks', 'Marcus Vance'],
      suggestedNextAction: 'Review Project Alpha Q1 Postmortem Section 4.2 and approve PgBouncer + Redis + Async Queue patch.',
      status: 'Pending',
      isSimulatedDemo: true,
      createdAt: '2026-10-25T17:06:00.000Z',
      updatedAt: '2026-10-25T17:06:00.000Z',
    },
  ];
  db.unmadeDecisions.push(...unmadeDecisions);

  // 3+ rejected/postponed ideas (with Project Gamma flagged by v2 pricing!)
  const resurrectionItems: ResurrectionItem[] = [
    {
      id: 'demo-res-gamma',
      workspaceId: DEMO_WORKSPACE_ID,
      originalIdea: 'Project Gamma — Automated AI Support Ticket Triage & Knowledge Drafting',
      project: 'Project Gamma',
      department: 'Customer Operations',
      originalDate: '2026-02-18',
      rejectionReason: 'Rejected in Q1 due to ~$11,200/month GPU inference cost (3.7x over $3,000 budget) and 4.8s latency violating the 1.5s SLA.',
      constraintsAtTime: [
        'Inference cost $11,200/month vs $3,000/month budget',
        'Model latency 4.8s vs <1.5s SLA',
        'No native structured JSON output guarantees',
      ],
      sourceDocId: 'demo-doc-gamma-ai-minutes',
      sourceDocTitle: 'Q1 AI Innovation Committee Minutes – Project Gamma',
      sourceChunkIds: ['demo-doc-gamma-ai-minutes-c0'],
      whatChanged: 'Q4 Pricing Update (v2) reports 78% cheaper Flash reasoning models (~$640/month for 18k tickets, zero reserved GPU fee) and 650ms–900ms median latency with native JSON schema.',
      whyItMattersNow: 'Both the cost ($640 vs $3,000 cap) and latency (<1.5s SLA) blockers recorded in February appear resolved by Q4 infrastructure tiers.',
      triggerDocId: 'demo-doc-pricing-v2',
      triggerDocTitle: 'Q4 AI & Cloud Infrastructure Pricing Update (v2 – Supersedes v1)',
      evidenceNote: 'Confirmed across Q1 AI Committee Minutes and Q4 FinOps Pricing Update v2.',
      uncertaintyNote: 'Verify real-world accuracy on Nexora ticket edge cases and PII redaction rules before production rollout.',
      status: 'Flagged',
      isSimulatedDemo: true,
      createdAt: '2026-02-18T14:30:00.000Z',
      updatedAt: '2026-10-20T16:10:00.000Z',
    },
    {
      id: 'demo-res-horizon',
      workspaceId: DEMO_WORKSPACE_ID,
      originalIdea: 'Project Horizon — Legacy Monolith GraphQL Federation Rewrite',
      project: 'Project Horizon',
      department: 'Platform Engineering',
      originalDate: '2026-05-19',
      rejectionReason: 'Postponed due to engineering bandwidth constraints and missing schema federation tooling.',
      constraintsAtTime: ['Engineering headcount bandwidth freeze', 'Unstable GraphQL federation tooling'],
      sourceDocId: 'demo-doc-exec-ops-sync',
      sourceDocTitle: 'Executive Ops Sync – Q4 Commitments & Security Gate Review',
      sourceChunkIds: ['demo-doc-exec-ops-sync-c0'],
      evidenceNote: 'Referenced in Executive Ops Sync item #4.',
      uncertaintyNote: 'No recent document shows engineering bandwidth expansion; remains dormant.',
      status: 'Dormant',
      isSimulatedDemo: true,
      createdAt: '2026-05-19T12:00:00.000Z',
      updatedAt: '2026-10-25T17:00:00.000Z',
    },
    {
      id: 'demo-res-delta-visual',
      workspaceId: DEMO_WORKSPACE_ID,
      originalIdea: 'Automated Pixel-Diff Visual Snapshot Gate on Every Commit',
      project: 'Project Delta',
      department: 'Quality Engineering',
      originalDate: '2026-06-10',
      rejectionReason: 'Abandoned due to high false-positive rates from font anti-aliasing across CI runners.',
      constraintsAtTime: ['Cross-OS font rendering drift', 'High CI runner minutes'],
      sourceDocId: 'demo-doc-delta-retro',
      sourceDocTitle: 'Project Delta – Automated E2E Testing Retrospective',
      sourceChunkIds: ['demo-doc-delta-retro-c0'],
      evidenceNote: 'Consistent with Project Delta E2E maintenance findings.',
      uncertaintyNote: 'Consider only for critical marketing pages with containerized browser snapshots.',
      status: 'Dormant',
      isSimulatedDemo: true,
      createdAt: '2026-06-10T10:00:00.000Z',
      updatedAt: '2026-08-22T15:00:00.000Z',
    },
  ];
  db.resurrectionItems.push(...resurrectionItems);

  // 4+ historical risks
  const regretAssessments: RegretAssessment[] = [
    {
      id: 'demo-reg-beta-cloud',
      workspaceId: DEMO_WORKSPACE_ID,
      proposalTitle: 'Project Beta Low-Cost Single-Region Synchronous Cloud Architecture',
      proposalText: 'Deploy stateless containers directly to shared PostgreSQL without PgBouncer or async ingestion queues.',
      project: 'Project Beta',
      relatedHistoricalDecision: 'Project Alpha Q1 Low-Cost Single-Region Launch',
      relatedOutcomeSummary: 'Project Alpha suffered 11.4s p99 latency and 504 timeouts within 19 days due to connection pool saturation and synchronous webhook blocking.',
      potentialRisk: 'Potential risk based on historical evidence: High probability of DB connection exhaustion and burst-load 504 outages mirroring Project Alpha.',
      severity: 'High',
      severityExplanation: 'Staging load tests on Project Beta already reproduce the exact same connection exhaustion pattern documented in Project Alpha.',
      evidenceStrength: 'Strong',
      suggestedMitigation: 'Adopt Project Alpha Section 4.2 remediation before launch: PgBouncer transaction pooling, Pub/Sub async ingestion, and 120s Redis tenant cache.',
      citations: [
        {
          chunkId: 'demo-doc-alpha-postmortem-c1',
          docId: 'demo-doc-alpha-postmortem',
          docTitle: 'Q1 Infrastructure & Latency Postmortem – Project Alpha',
          filename: 'nexora_project_alpha_q1_postmortem.pdf',
          project: 'Project Alpha',
          pageNumber: 2,
          snippet: 'Connection Pool Exhaustion: Each stateless container opened up to 20 direct database connections without PgBouncer...',
          similarityScore: 0.91,
        },
        {
          chunkId: 'demo-doc-alpha-postmortem-c2',
          docId: 'demo-doc-alpha-postmortem',
          docTitle: 'Q1 Infrastructure & Latency Postmortem – Project Alpha',
          filename: 'nexora_project_alpha_q1_postmortem.pdf',
          project: 'Project Alpha',
          pageNumber: 3,
          snippet: 'Added PgBouncer transaction pooling... Decoupled heavy ingestion tasks into an asynchronous Pub/Sub worker pool...',
          similarityScore: 0.89,
        },
      ],
      status: 'Pending Review',
      isSimulatedDemo: true,
      createdAt: '2026-10-08T09:15:00.000Z',
    },
    {
      id: 'demo-reg-delta-e2e',
      workspaceId: DEMO_WORKSPACE_ID,
      proposalTitle: 'Mandate 100% Browser E2E Coverage Across All PRs',
      proposalText: 'Require full headless browser UI suites to pass on every PR for new services.',
      project: 'Project Beta',
      relatedHistoricalDecision: 'Project Delta Automated E2E Testing Mandate',
      relatedOutcomeSummary: 'Mixed outcome: 52% faster regression, but 27% spurious CI failures and +34% sprint maintenance overhead.',
      potentialRisk: 'Potential risk based on historical evidence: Unbounded UI selector flakiness can stall developer velocity and erode trust in CI.',
      severity: 'Medium',
      severityExplanation: 'Project Delta achieved time savings only after paying an unexpected +11 engineer-hour/sprint tax.',
      evidenceStrength: 'Strong',
      suggestedMitigation: 'Focus 80% of automation on API contract tests and reserve browser E2E strictly for top 5 revenue flows.',
      citations: [
        {
          chunkId: 'demo-doc-delta-retro-c0',
          docId: 'demo-doc-delta-retro',
          docTitle: 'Project Delta – Automated E2E Testing Retrospective',
          filename: 'project_delta_automated_testing_retro.docx',
          project: 'Project Delta',
          pageNumber: 1,
          snippet: 'Flaky browser selector failures caused 27% of CI builds to fail spuriously, increasing test-maintenance effort by +34%.',
          similarityScore: 0.88,
        },
      ],
      status: 'Pending Review',
      isSimulatedDemo: true,
      createdAt: '2026-08-23T11:00:00.000Z',
    },
    {
      id: 'demo-reg-epsilon-soc2',
      workspaceId: DEMO_WORKSPACE_ID,
      proposalTitle: 'Select Analytics Vendor Without Completed SOC2 Type II Audit',
      proposalText: 'Fast-track PulseMetrics integration before December security attestation.',
      project: 'Project Epsilon',
      relatedHistoricalDecision: 'Restricted Security & M&A Readiness Audit',
      relatedOutcomeSummary: 'Security policy prohibits contract execution with analytics vendors lacking active SOC2 Type II.',
      potentialRisk: 'Potential risk based on historical evidence: Blocks M&A due-diligence compliance and forces expensive late-stage vendor replacement.',
      severity: 'High',
      severityExplanation: 'Security Architect explicitly flagged SOC2 Type II as a hard prerequisite.',
      evidenceStrength: 'Moderate',
      suggestedMitigation: 'Require verified SOC2 Type II report prior to contract signature or complete NovaBI OIDC evaluation.',
      citations: [
        {
          chunkId: 'demo-doc-epsilon-transcript-c0',
          docId: 'demo-doc-epsilon-transcript',
          docTitle: 'Project Epsilon – Enterprise Analytics Software Selection Transcript',
          filename: 'project_epsilon_vendor_selection_transcript.txt',
          project: 'Project Epsilon',
          pageNumber: 1,
          snippet: 'Security cannot sign off on PulseMetrics until their SOC2 audit completes in December.',
          similarityScore: 0.85,
        },
      ],
      status: 'Pending Review',
      isSimulatedDemo: true,
      createdAt: '2026-09-30T10:00:00.000Z',
    },
    {
      id: 'demo-reg-alpha-dr',
      workspaceId: DEMO_WORKSPACE_ID,
      proposalTitle: 'Defer Multi-AZ Failover Verification Again in Q4',
      proposalText: 'Skip quarterly DR failover exercise to prioritize feature launch.',
      project: 'Project Alpha',
      relatedHistoricalDecision: 'Deferred Q2/Q3 DR Failover Drills',
      relatedOutcomeSummary: 'Unverified recovery procedures increase MTTR during regional outages.',
      potentialRisk: 'Potential risk based on historical evidence: Repeatedly deferred resilience drills create hidden single points of failure.',
      severity: 'Medium',
      severityExplanation: 'Two consecutive quarters already deferred without completion evidence.',
      evidenceStrength: 'Moderate',
      suggestedMitigation: 'Schedule a 2-hour automated staging failover drill prior to Q4 traffic peaks.',
      citations: [
        {
          chunkId: 'demo-doc-exec-ops-sync-c0',
          docId: 'demo-doc-exec-ops-sync',
          docTitle: 'Executive Ops Sync – Q4 Commitments & Security Gate Review',
          filename: 'exec_ops_q4_commitments.txt',
          project: 'Cross-Project Ops',
          pageNumber: 1,
          snippet: 'Project Alpha Disaster Recovery (DR) Failover Drill: Scheduled in Q2, deferred in Q3, and still has no recorded completion.',
          similarityScore: 0.82,
        },
      ],
      status: 'Pending Review',
      isSimulatedDemo: true,
      createdAt: '2026-10-25T17:30:00.000Z',
    },
  ];
  db.regretAssessments.push(...regretAssessments);

  // 8+ historical decisions & 5+ recorded outcomes in Consequence Memory
  const consequences: ConsequenceRecord[] = [
    {
      id: 'demo-con-alpha-fix',
      workspaceId: DEMO_WORKSPACE_ID,
      title: 'Implement PgBouncer + Async Queue + Redis Cache (Project Alpha)',
      project: 'Project Alpha',
      department: 'Platform Engineering',
      description: 'Remediation of low-cost single-region scalability outage without migrating to a $9.5k multi-region cluster.',
      lifecycleStage: 'Lesson Preserved',
      decisionType: 'AI-Extracted',
      ownerRole: 'Priya Nair (Staff Infra Engineer)',
      proposedDate: '2026-04-12',
      sourceDocId: 'demo-doc-alpha-postmortem',
      sourceDocTitle: 'Q1 Infrastructure & Latency Postmortem – Project Alpha',
      sourceChunkIds: ['demo-doc-alpha-postmortem-c2'],
      outcome: {
        result: 'Success',
        measurableResults: 'Sustained 5x peak burst load at $1,650/month; p99 latency dropped from 11.4s to <140ms; DB connections down 84%.',
        advantages: 'Preserved low-cost cloud footprint while eliminating 504 timeouts.',
        disadvantages: 'Added Redis and Pub/Sub operational monitoring surface.',
        unexpectedConsequences: 'Tenant config cache also cut downstream analytics read load by 40%.',
        lessonsLearned: 'Never deploy stateless containers directly against a small shared DB for webhook ingestion; pool connections and decouple writes.',
        evidenceType: 'causation believed',
        supportingDocIds: ['demo-doc-alpha-postmortem'],
        confirmedBy: 'Priya Nair',
        confirmedAt: '2026-04-20T12:00:00.000Z',
      },
      embedding: outcomeEmbeddings[0] || [],
      isSimulatedDemo: true,
      createdAt: '2026-04-12T10:15:00.000Z',
      updatedAt: '2026-04-20T12:00:00.000Z',
    },
    {
      id: 'demo-con-alpha-launch',
      workspaceId: DEMO_WORKSPACE_ID,
      title: 'Launch Project Alpha with Direct Synchronous DB Writes',
      project: 'Project Alpha',
      department: 'Platform Engineering',
      description: 'Initial Q1 architecture omitting connection pooler and queues to stay under $1,400/month.',
      lifecycleStage: 'Outcome Recorded',
      decisionType: 'AI-Extracted',
      ownerRole: 'Platform Engineering',
      proposedDate: '2026-03-20',
      sourceDocId: 'demo-doc-alpha-postmortem',
      sourceDocTitle: 'Q1 Infrastructure & Latency Postmortem – Project Alpha',
      sourceChunkIds: ['demo-doc-alpha-postmortem-c0'],
      outcome: {
        result: 'Failure',
        measurableResults: 'p99 latency spiked to 11.4s within 19 days; cascading 504 timeouts at 40k webhooks.',
        advantages: 'Fast initial 2-week deployment.',
        disadvantages: 'Severe production outage and emergency remediation sprint.',
        unexpectedConsequences: 'Retry storms from partner webhooks amplified DB saturation 3x.',
        lessonsLearned: 'Skipping pooling and async decoupling on bursty webhook workloads creates predictable cascading failures.',
        evidenceType: 'causation believed',
        supportingDocIds: ['demo-doc-alpha-postmortem'],
        confirmedBy: 'Marcus Vance',
        confirmedAt: '2026-04-14T09:00:00.000Z',
      },
      embedding: outcomeEmbeddings[1] || [],
      isSimulatedDemo: true,
      createdAt: '2026-03-20T09:00:00.000Z',
      updatedAt: '2026-04-14T09:00:00.000Z',
    },
    {
      id: 'demo-con-delta-testing',
      workspaceId: DEMO_WORKSPACE_ID,
      title: 'Mandate 100% Automated Browser E2E Tests on Every PR (Project Delta)',
      project: 'Project Delta',
      department: 'Quality Engineering',
      description: 'Required full headless browser UI tests across 14 microservices on every pull request.',
      lifecycleStage: 'Lesson Preserved',
      decisionType: 'AI-Extracted',
      ownerRole: 'Hannah Kim (QA Lead)',
      proposedDate: '2026-02-10',
      sourceDocId: 'demo-doc-delta-retro',
      sourceDocTitle: 'Project Delta – Automated E2E Testing Retrospective',
      sourceChunkIds: ['demo-doc-delta-retro-c0'],
      outcome: {
        result: 'Mixed',
        measurableResults: 'Manual regression time reduced 52% (18h -> 8.5h); production checkout bugs down 38%; CI flake rate 27%; maintenance +34% (+11 hrs/sprint).',
        advantages: 'Strong reduction in manual QA bottlenecks and production checkout regressions.',
        disadvantages: 'Flaky selectors triggered +34% maintenance tax and CI alert fatigue.',
        unexpectedConsequences: 'Developers started merging with blind retries, hiding genuine regressions.',
        lessonsLearned: 'Use API contract tests for breadth and restrict heavy browser E2E tests to the top 5 revenue paths with deterministic test IDs.',
        evidenceType: 'correlation observed',
        supportingDocIds: ['demo-doc-delta-retro'],
        confirmedBy: 'Hannah Kim',
        confirmedAt: '2026-08-22T15:30:00.000Z',
      },
      embedding: outcomeEmbeddings[2] || [],
      isSimulatedDemo: true,
      createdAt: '2026-02-10T10:00:00.000Z',
      updatedAt: '2026-08-22T15:30:00.000Z',
    },
    {
      id: 'demo-con-gamma-reject',
      workspaceId: DEMO_WORKSPACE_ID,
      title: 'Project Gamma Automated AI Ticket Triage (Q1 Proposal)',
      project: 'Project Gamma',
      department: 'Customer Operations',
      description: 'LLM classification and draft response generation for 18,000 monthly support tickets.',
      lifecycleStage: 'Rejected',
      decisionType: 'AI-Extracted',
      ownerRole: 'Elena Rostova (Head of Customer Ops)',
      proposedDate: '2026-02-18',
      sourceDocId: 'demo-doc-gamma-ai-minutes',
      sourceDocTitle: 'Q1 AI Innovation Committee Minutes – Project Gamma',
      sourceChunkIds: ['demo-doc-gamma-ai-minutes-c0'],
      outcome: {
        result: 'Unknown',
        measurableResults: 'Not deployed in Q1; projected cost was $11,200/month vs $3,000 cap.',
        advantages: 'Preserved Q1 FinOps budget.',
        disadvantages: 'Delayed ticket triage automation by 2 quarters.',
        unexpectedConsequences: 'Q4 Flash model price drops later made the original economics obsolete.',
        lessonsLearned: 'Log explicit cost/latency thresholds on rejected AI proposals so price drops trigger automatic reconsideration.',
        evidenceType: 'correlation observed',
        supportingDocIds: ['demo-doc-gamma-ai-minutes', 'demo-doc-pricing-v2'],
        confirmedBy: 'Tariq Al-Mansoor',
        confirmedAt: '2026-02-18T16:00:00.000Z',
      },
      embedding: outcomeEmbeddings[3] || [],
      isSimulatedDemo: true,
      createdAt: '2026-02-18T14:30:00.000Z',
      updatedAt: '2026-02-18T16:00:00.000Z',
    },
    {
      id: 'demo-con-beta-testing',
      workspaceId: DEMO_WORKSPACE_ID,
      title: 'Automated Testing Strategy for Project Beta',
      project: 'Project Beta',
      department: 'Product Engineering',
      description: 'Pending decision on whether Project Beta should adopt full automated E2E testing across its partner telemetry gateway.',
      lifecycleStage: 'Proposed',
      decisionType: 'Module Recommendation',
      sourceModule: 'Consequence Memory',
      ownerRole: 'Devon Brooks (Engineering Manager)',
      proposedDate: '2026-10-15',
      sourceDocId: 'demo-doc-beta-proposal',
      sourceDocTitle: 'Project Beta Architecture Proposal – Low-Cost Cloud Tier',
      sourceChunkIds: ['demo-doc-beta-proposal-c0'],
      embedding: outcomeEmbeddings[4] || [],
      isSimulatedDemo: true,
      createdAt: '2026-10-15T11:00:00.000Z',
      updatedAt: '2026-10-15T11:00:00.000Z',
    },
    {
      id: 'demo-con-pricing-v2',
      workspaceId: DEMO_WORKSPACE_ID,
      title: 'Revise Project Beta Q4 Budget Cap to $3,400/month',
      project: 'Project Beta',
      department: 'FinOps',
      description: 'Approved upward budget adjustment to accommodate partner SLA requirements.',
      lifecycleStage: 'Accepted',
      decisionType: 'AI-Extracted',
      ownerRole: 'Tariq Al-Mansoor',
      proposedDate: '2026-10-20',
      sourceDocId: 'demo-doc-pricing-v2',
      sourceDocTitle: 'Q4 AI & Cloud Infrastructure Pricing Update (v2 – Supersedes v1)',
      sourceChunkIds: ['demo-doc-pricing-v2-c0'],
      isSimulatedDemo: true,
      createdAt: '2026-10-20T16:00:00.000Z',
      updatedAt: '2026-10-20T16:00:00.000Z',
    },
    {
      id: 'demo-con-key-rotation',
      workspaceId: DEMO_WORKSPACE_ID,
      title: 'Enforce 90-Day Sandbox Partner API Key Rotation',
      project: 'Security Governance',
      department: 'Information Security',
      description: 'Automated key rotation policy for Project Alpha sandbox endpoints.',
      lifecycleStage: 'Implemented',
      decisionType: 'AI-Extracted',
      ownerRole: 'Jordan Lee (Security Architect)',
      proposedDate: '2026-10-28',
      sourceDocId: 'demo-doc-restricted-audit',
      sourceDocTitle: 'Restricted Board Security & M&A Readiness Audit',
      sourceChunkIds: ['demo-doc-restricted-audit-c0'],
      isSimulatedDemo: true,
      createdAt: '2026-10-28T11:30:00.000Z',
      updatedAt: '2026-10-28T11:30:00.000Z',
    },
    {
      id: 'demo-con-epsilon-vendor',
      workspaceId: DEMO_WORKSPACE_ID,
      title: 'Select Analytics Vendor for Project Epsilon (NovaBI vs PulseMetrics)',
      project: 'Project Epsilon',
      department: 'Data & Analytics',
      description: 'Awaiting SOC2 verification and OIDC compatibility test before final selection.',
      lifecycleStage: 'Reviewed',
      decisionType: 'AI-Extracted',
      ownerRole: 'Samira Patel',
      proposedDate: '2026-09-29',
      sourceDocId: 'demo-doc-epsilon-transcript',
      sourceDocTitle: 'Project Epsilon – Enterprise Analytics Software Selection Transcript',
      sourceChunkIds: ['demo-doc-epsilon-transcript-c0'],
      isSimulatedDemo: true,
      createdAt: '2026-09-29T13:15:00.000Z',
      updatedAt: '2026-09-29T13:15:00.000Z',
    },
  ];
  db.consequences.push(...consequences);

  // Unified Insight Reports for Overview Feed
  const insights: UnifiedInsightReport[] = [
    {
      id: 'demo-ins-beta-alpha',
      workspaceId: DEMO_WORKSPACE_ID,
      triggerType: 'document',
      triggerTitle: 'Project Beta Architecture Proposal – Low-Cost Cloud Tier',
      project: 'Project Beta',
      sourceDocId: 'demo-doc-beta-proposal',
      sourceDocTitle: 'Project Beta Architecture Proposal – Low-Cost Cloud Tier',
      currentSituation: 'Project Beta staging load tests show DB connection exhaustion and 504 timeouts above 1,200 req/min on a synchronous single-region tier.',
      historicalConnections: [
        'Project Alpha experienced the exact same connection pool exhaustion and 11.4s p99 latency six months earlier (Q1 Postmortem).',
        'Project Alpha resolved it within budget ($1,650/month) using PgBouncer + Pub/Sub Async Queues + 120s Redis Cache.',
      ],
      unresolvedDecisions: ['No final sign-off yet on whether Project Beta will adopt PgBouncer + Async Queues instead of a $9,500/month multi-region cluster.'],
      recoveredOpportunities: [],
      potentialRisks: ['High Risk: Launching synchronous DB writes under burst webhooks mirrors Project Alpha Q1 outage.'],
      previousOutcomes: ['Project Alpha remediation (PgBouncer + Async Queue + Redis): Success — sustained 5x traffic at <140ms p99 latency.'],
      recommendedNextSteps: [
        'Apply Project Alpha Section 4.2 architecture (PgBouncer + Pub/Sub + Redis) before Project Beta launch.',
        'Reconcile the $1,800 vs $3,400 Q4 budget cap conflict with FinOps.',
      ],
      citations: [
        {
          chunkId: 'demo-doc-alpha-postmortem-c2',
          docId: 'demo-doc-alpha-postmortem',
          docTitle: 'Q1 Infrastructure & Latency Postmortem – Project Alpha',
          filename: 'nexora_project_alpha_q1_postmortem.pdf',
          project: 'Project Alpha',
          pageNumber: 3,
          snippet: 'Added PgBouncer transaction pooling... Decoupled heavy ingestion tasks into an asynchronous Pub/Sub worker pool...',
          similarityScore: 0.92,
        },
        {
          chunkId: 'demo-doc-beta-proposal-c0',
          docId: 'demo-doc-beta-proposal',
          docTitle: 'Project Beta Architecture Proposal – Low-Cost Cloud Tier',
          filename: 'project_beta_low_cost_cloud_proposal.docx',
          project: 'Project Beta',
          pageNumber: 1,
          snippet: 'During staging load tests, Project Beta is already experiencing database connection exhaustion and sporadic 504 timeouts.',
          similarityScore: 0.89,
        },
      ],
      confidence: 'High',
      isSimulatedDemo: true,
      createdAt: '2026-10-08T09:10:00.000Z',
    },
    {
      id: 'demo-ins-gamma-resurrection',
      workspaceId: DEMO_WORKSPACE_ID,
      triggerType: 'document',
      triggerTitle: 'Q4 AI & Cloud Infrastructure Pricing Update (v2 – Supersedes v1)',
      project: 'Infrastructure Governance',
      sourceDocId: 'demo-doc-pricing-v2',
      sourceDocTitle: 'Q4 AI & Cloud Infrastructure Pricing Update (v2 – Supersedes v1)',
      currentSituation: 'Q4 FinOps Benchmark v2 documents a 78% reduction in managed AI inference cost and median latency of 650ms–900ms.',
      historicalConnections: ['Supersedes Q2 Cost Benchmark v1 and directly impacts Q1 AI Committee rejection criteria for Project Gamma.'],
      unresolvedDecisions: [],
      recoveredOpportunities: ['Project Gamma (Automated AI Ticket Triage) was rejected at $11,200/month and 4.8s latency; Q4 estimates drop cost to ~$640/month.'],
      potentialRisks: ['Budget conflict detected between Project Beta proposal ($1,800/mo) and v2 allocation ($3,400/mo).'],
      previousOutcomes: ['Project Gamma Q1 Proposal: Rejected solely on cost/latency thresholds now superseded.'],
      recommendedNextSteps: [
        'Reconsider Project Gamma with a scoped pilot under $640/month projected inference.',
        'Verify Project Beta updated $3,400/month allocation with Devon Brooks.',
      ],
      citations: [
        {
          chunkId: 'demo-doc-pricing-v2-c0',
          docId: 'demo-doc-pricing-v2',
          docTitle: 'Q4 AI & Cloud Infrastructure Pricing Update (v2 – Supersedes v1)',
          filename: 'cloud_ai_cost_benchmark_v2.pdf',
          project: 'Infrastructure Governance',
          pageNumber: 1,
          snippet: 'Next-generation Flash reasoning models reduced managed inference pricing by 78%... ~$640/month.',
          similarityScore: 0.94,
        },
        {
          chunkId: 'demo-doc-gamma-ai-minutes-c0',
          docId: 'demo-doc-gamma-ai-minutes',
          docTitle: 'Q1 AI Innovation Committee Minutes – Project Gamma',
          filename: 'ai_committee_minutes_project_gamma.txt',
          project: 'Project Gamma',
          pageNumber: 1,
          snippet: 'Rejected due to ~$11,200/month exceeding $3,000 budget ceiling and 4.8s latency.',
          similarityScore: 0.87,
        },
      ],
      confidence: 'High',
      isSimulatedDemo: true,
      createdAt: '2026-10-20T16:12:00.000Z',
    },
  ];
  db.insights.push(...insights);

  store.addNotification(
    DEMO_WORKSPACE_ID,
    'Nexora Technologies Demo Loaded',
    `Indexed ${allDocs.length} simulated documents (${allChunks.length} chunks) with real Gemini embeddings.`,
    'Demo Workspace'
  );
  store.save();

  return {
    workspaceId: DEMO_WORKSPACE_ID,
    documentsLoaded: allDocs.length,
    chunksIndexed: allChunks.length,
  };
}
