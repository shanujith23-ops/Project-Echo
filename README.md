# Project Echo — The Self-Evolving Organizational Brain

**Tagline:** *YOUR ORGANIZATION NEVER FORGETS.*  
Built for **TRIVORA 2026 ("AI-Powered Organizational Memory System")**.

Project Echo is a full-stack organizational intelligence platform that ingests documents and transcripts, preserves historical context across projects, detects unmade decisions, resurrects postponed ideas when constraints shift, predicts proposal regret risks, and tracks real decision consequences.

## Features
- **Grounded RAG Knowledge Assistant**: Semantic retrieval over chunked documents and user-confirmed Consequence Memory outcomes, with server-validated clickable citations and strict no-evidence refusal.
- **Proactive Forgotten Knowledge Discovery**: Automatically surfaces relevant solutions from *other* projects when describing a current issue or uploading a new document.
- **Unmade Decision Detector**: Flags unresolved discussions, deferred approvals, and incomplete commitments with human verification wording.
- **Knowledge Resurrection Engine**: Monitors rejected/postponed ideas and flags them when new documents change the original constraints.
- **Regret Predictor**: Evaluates new proposals against past outcomes with severity, evidence strength, and citations.
- **Consequence Memory Engine**: Full decision lifecycle (`Proposed → Lesson Preserved`) with user-confirmed outcome logging and a live **Before vs After ("See the Effect")** comparison.
- **Knowledge Graph, Analytics & AI Evaluation**: Force-directed relationship graph, real-data Recharts analytics (including unused knowledge), and a 10-question groundedness benchmark.

## Setup & Run Locally
1. Install dependencies:
   ```bash
   npm install
   ```
2. Configure environment variables (copy `.env.example` to `.env`):
   - `GEMINI_API_KEY`: Your Google Gemini API key (server-side only).
   - `GEMINI_MODEL`: Default `gemini-4-hydrogen`.
   - `GEMINI_EMBED_MODEL`: Default `gemini-embedding-2`.
3. Start development server (Express + Vite middleware on port 3000):
   ```bash
   npm run dev
   ```
4. Build & run production:
   ```bash
   npm run build
   npm start
   ```

## Deploy to Google Cloud Run
```bash
gcloud run deploy project-echo \
  --source . \
  --platform managed \
  --region asia-southeast1 \
  --allow-unauthenticated \
  --set-env-vars GEMINI_MODEL=gemini-4-hydrogen,GEMINI_EMBED_MODEL=gemini-embedding-2 \
  --set-secrets GEMINI_API_KEY=GEMINI_API_KEY:latest
```

## Optional Firebase Setup
Firebase Auth (Google Sign-In) and Cloud Firestore rules (`firestore.rules`) are ready for connection. When Firebase credentials are not configured in the environment, Project Echo transparently runs in Demo Judge + Server Persistent Store mode and displays setup steps in **Settings**.
