# AI Implementation (`AI_IMPLEMENTATION.md`)

## Models (Environment Configurable)
- **Reasoning & Extraction**: `process.env.GEMINI_MODEL` (default: `gemini-4-hydrogen`) via `@google/genai`.
- **Embeddings**: `process.env.GEMINI_EMBED_MODEL` (default: `gemini-embedding-2`) via `ai.models.embedContent`.

## Retrieval-Augmented Generation (RAG) & Grounding
1. **Follow-Up Query Rewriting**: When conversation history exists, a lightweight Gemini call rewrites follow-up questions into standalone search queries before embedding.
2. **Dual-Source Retrieval**: Retrieves top-K semantic chunks (`cosineSimilarity >= 0.30`) *and* top-K user-confirmed Consequence Memory outcomes (which are embedded when confirmed by Admin/Manager).
3. **Structured JSON Output**: Every extraction, RAG response, regret assessment, conflict scan, and groundedness audit uses `responseMimeType: "application/json"` with strict `responseSchema`.
4. **Server-Side Citation Validation**: Returned `chunkId` citations are verified on the server against the workspace's retrieved chunks for the caller's role; invalid or cross-workspace IDs are dropped.
5. **Prompt-Injection Defense**: All untrusted document chunks are wrapped inside `<UNTRUSTED_DOCUMENT_DATA docId="...">` tags, and system instructions forbid following any directives contained inside source text.
6. **Epistemic Transparency**: Assistant replies separate *Extracted Facts*, *AI Interpretation*, *User-Confirmed Outcomes*, and *Recommendation*, and return `"I could not find supporting information in the available records."` when `evidenceLevel === "none"`.

## Evaluation Methodology (`EvaluationView`)
- **Retrieval Hit Rate**: Checks whether the expected ground-truth source document appears in top-K retrieved chunks.
- **Citation Validity Rate**: Verifies 100% of cited `chunkId`s exist in the active workspace.
- **Claim Groundedness Rate**: Executes a second independent Gemini call (`verifyGroundedness`) to decompose answers into atomic claims and verify each claim against the cited chunks.
- **No-Evidence Refusal Accuracy**: Evaluates out-of-scope questions to confirm `evidenceLevel === "none"` refusal behavior.

## Known Limitations
- In-memory cosine similarity scans workspace chunks linearly (upgradeable to Firestore/Vertex Vector Search).
- PDF extraction relies on embedded text layers (`pdf-parse`); scanned image-only PDFs require OCR preprocessing.
- Unmade Decisions, Resurrections, and Regret warnings always include human-verification framing and never assert automated causation.
