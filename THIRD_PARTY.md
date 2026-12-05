# Third-Party Libraries & APIs (`THIRD_PARTY.md`)

## External APIs
- **Google Gemini API (`@google/genai`)**: Server-side reasoning, structured extraction, embeddings, and groundedness verification.
- **Firebase Authentication & Cloud Firestore (`firebase.rules` / optional config)**: Optional enterprise identity and cloud persistence integration.

## Runtime Dependencies
- `react`, `react-dom`: UI component rendering
- `express`: Backend HTTP API server & Vite middleware host
- `@google/genai`: Official Google GenAI TypeScript SDK
- `lucide-react`: Enterprise UI iconography
- `recharts`: Interactive analytics charts
- `d3-force`: Force-directed graph physics simulation
- `multer`: Multipart file upload handling
- `pdf-parse`: PDF text & page-number extraction
- `mammoth`: DOCX text extraction
- `dotenv`: Environment variable loading
- `motion`: Lightweight UI transitions

## Development & Build Dependencies
- `vite`, `@vitejs/plugin-react`, `@tailwindcss/vite`, `tailwindcss`, `autoprefixer`
- `typescript`, `tsx`, `@types/node`, `@types/express`, `@types/react`, `@types/react-dom`, `@types/multer`, `@types/pdf-parse`, `@types/d3-force`
