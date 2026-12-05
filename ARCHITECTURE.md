# Architecture & Scalability (`ARCHITECTURE.md`)

## System Components
1. **React + TypeScript SPA (`src/`)**: Collapsible workspace UI, global search, source chunk viewer (`DocumentViewerModal`), Recharts analytics, and `d3-force` Knowledge Graph.
2. **Express API & Processing Server (`server.ts`, `server/`)**:
   - **Auth & RBAC (`server/auth.ts`)**: HMAC-SHA256 Bearer session verification, role enforcement (`Admin`, `Manager`, `Member`, `Viewer`), and sliding-window rate limiting.
   - **Extraction & Chunking (`server/extractText.ts`)**: `pdf-parse` (page-number preserving), `mammoth` (DOCX), plain text, 10 MB file validation, semantic overlap chunker.
   - **Gemini AI Engine (`server/gemini.ts`)**: `@google/genai` server-only wrapper with exponential backoff, prompt-injection delimiters, structured JSON schemas, and server-side citation validation.
   - **Cross-Module Pipeline (`server/pipeline.ts`)**: Orchestrates chunking, embedding, entity extraction, conflict/evolution detection, unmade decisions, resurrection triggers, proactive discovery, and unified insight generation.
   - **Persistence (`server/store.ts` + `firestore.rules`)**: Atomic server persistent store with workspace isolation and production-ready Firestore security rules.

## Data-Flow Diagram

```mermaid
flowchart TD
  U[User / Demo Judge] -->|PDF / DOCX / TXT / Paste| API[Express Backend + Auth & RBAC]
  API -->|Extract + Page Numbers| CHK[Semantic Chunker]
  CHK -->|Batch Embed| GEM_E[Gemini Embedding Model]
  CHK -->|Structured JSON Schema| GEM_F[Gemini Flash Model]
  GEM_F --> EXT[Entities, Unmade Decisions, Rejected Ideas]
  EXT --> DIFF[Conflict, Evolution & Resurrection Detector]
  GEM_E --> DB[(Workspace Store + Vectors)]
  DIFF --> INS[Unified Insight Report + Proactive Discovery]
  Q[User Question / Proposal] -->|Embed Query| COS[Server Cosine Similarity]
  DB -->|Top Chunks + Confirmed Outcomes| COS
  COS --> RAG[Gemini Grounded Synthesis]
  RAG -->|Server Validates chunkIds| UI[Verified Citations & Modules]
```

## Cloud Cost & Scalability Trade-Offs
- **Cloud Run Scale-to-Zero**: Containerized stateless Express + Vite bundle allows Cloud Run to scale down to zero instances when idle, keeping hackathon and pilot hosting costs near zero.
- **Gemini Flash Model (`GEMINI_MODEL`)**: Configured via env vars (`gemini-4-hydrogen` default) to achieve low-latency structured extraction and RAG synthesis at a fraction of heavyweight model cost.
- **Server-Side Cosine Similarity Trade-Off**: At hackathon / SMB workspace scale (<50,000 chunks), computing dot-product cosine similarity in-memory on workspace-filtered chunks completes in <5ms with zero external vector database overhead. **Upgrade Path**: Replace `retrieveTopChunks()` in `server/gemini.ts` with Cloud Firestore Vector Search (`findNearest()`) or Vertex AI Vector Search when workspaces scale past 100k+ chunks.
- **Reliability**: Exponential backoff on transient 429/503 responses, atomic file-rename writes on local store, and strict 10 MB upload caps prevent memory exhaustion.
