import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Eye,
  FileText,
  GitCommitHorizontal,
  Lock,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import { apiRequest } from '../lib/api';
import { ConfirmDialog } from '../components/ConfirmDialog';
import type {
  EchoDocument,
  ExtractedEntity,
  MemoryConflict,
  UserRole,
} from '../types';

interface KnowledgeLibraryViewProps {
  workspaceId: string;
  userRole: UserRole;
  onOpenDocument: (docId: string, chunkId?: string) => void;
}

export const KnowledgeLibraryView: React.FC<KnowledgeLibraryViewProps> = ({
  workspaceId,
  userRole,
  onOpenDocument,
}) => {
  const [activeTab, setActiveTab] = useState<'library' | 'conflicts' | 'evolution'>('library');
  const [docs, setDocs] = useState<EchoDocument[]>([]);
  const [conflicts, setConflicts] = useState<MemoryConflict[]>([]);
  const [entities, setEntities] = useState<ExtractedEntity[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [projectFilter, setProjectFilter] = useState('All');

  // Ingestion form state
  const [ingestMode, setIngestMode] = useState<'file' | 'paste'>('file');
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [pasteTitle, setPasteTitle] = useState('');
  const [pasteText, setPasteText] = useState('');
  const [projectTag, setProjectTag] = useState('Project Beta');
  const [departmentTag, setDepartmentTag] = useState('Engineering');
  const [categoryTag, setCategoryTag] = useState('Report');
  const [restricted, setRestricted] = useState(false);
  const [supersedesDocId, setSupersedesDocId] = useState('');
  const [dragOver, setDragOver] = useState(false);
  const [ingesting, setIngesting] = useState(false);
  const [ingestStatus, setIngestStatus] = useState<string | null>(null);
  const [ingestError, setIngestError] = useState<string | null>(null);

  const [confirmDeleteDoc, setConfirmDeleteDoc] = useState<EchoDocument | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const canUpload = userRole !== 'Viewer';
  const canDelete = userRole === 'Admin' || userRole === 'Manager';

  const loadData = async () => {
    setLoading(true);
    try {
      const [docsRes, confRes, entRes] = await Promise.all([
        apiRequest<{ documents: EchoDocument[] }>('/api/documents'),
        apiRequest<{ conflicts: MemoryConflict[] }>('/api/conflicts'),
        apiRequest<{ entities: ExtractedEntity[] }>('/api/entities'),
      ]);
      setDocs(docsRes.documents);
      setConflicts(confRes.conflicts);
      setEntities(entRes.entities);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [workspaceId]);

  const handleFilesSelected = (fileList: FileList | null) => {
    if (!fileList) return;
    const valid = Array.from(fileList).slice(0, 5);
    setSelectedFiles(valid);
    setIngestError(null);
  };

  const handleIngestSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIngesting(true);
    setIngestError(null);
    setIngestStatus(null);

    try {
      if (ingestMode === 'file') {
        if (selectedFiles.length === 0) {
          throw new Error('Select at least one PDF, DOCX, or TXT file.');
        }
        const formData = new FormData();
        selectedFiles.forEach((f) => formData.append('files', f));
        formData.append('project', projectTag);
        formData.append('department', departmentTag);
        formData.append('category', categoryTag);
        formData.append('restricted', String(restricted));
        if (supersedesDocId) formData.append('supersedesDocId', supersedesDocId);

        const res = await apiRequest<{
          results: Array<{
            ok: boolean;
            filename: string;
            chunksCreated?: number;
            entitiesCreated?: number;
            conflictsDetected?: number;
            resurrectionsFlagged?: number;
            error?: string;
          }>;
        }>('/api/documents/upload', {
          method: 'POST',
          body: formData,
        });

        const okCount = res.results.filter((r) => r.ok).length;
        const failed = res.results.filter((r) => !r.ok);
        if (failed.length > 0) {
          setIngestError(failed.map((f) => `${f.filename}: ${f.error}`).join(' | '));
        }
        if (okCount > 0) {
          const totalChunks = res.results.reduce((s, r) => s + (r.chunksCreated || 0), 0);
          const totalEntities = res.results.reduce((s, r) => s + (r.entitiesCreated || 0), 0);
          setIngestStatus(
            `Indexed ${okCount} document(s): ${totalChunks} chunks embedded, ${totalEntities} entities extracted.`
          );
          setSelectedFiles([]);
          await loadData();
        }
      } else {
        const res = await apiRequest<{
          chunksCreated: number;
          entitiesCreated: number;
          conflictsDetected: number;
          resurrectionsFlagged: number;
        }>('/api/documents/paste', {
          method: 'POST',
          body: JSON.stringify({
            title: pasteTitle,
            text: pasteText,
            project: projectTag,
            department: departmentTag,
            category: categoryTag,
            restricted,
            supersedesDocId: supersedesDocId || undefined,
          }),
        });
        setIngestStatus(
          `Indexed "${pasteTitle}": ${res.chunksCreated} chunks embedded, ${res.entitiesCreated} entities extracted, ${res.conflictsDetected} conflicts & ${res.resurrectionsFlagged} resurrections checked.`
        );
        setPasteTitle('');
        setPasteText('');
        await loadData();
      }
    } catch (err) {
      setIngestError(err instanceof Error ? err.message : 'Ingestion failed.');
    } finally {
      setIngesting(false);
    }
  };

  const handleDeleteDoc = async () => {
    if (!confirmDeleteDoc) return;
    await apiRequest(`/api/documents/${encodeURIComponent(confirmDeleteDoc.id)}`, {
      method: 'DELETE',
    });
    setConfirmDeleteDoc(null);
    await loadData();
  };

  const handleConflictStatus = async (id: string, status: 'Verified' | 'Dismissed') => {
    await apiRequest(`/api/conflicts/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
    await loadData();
  };

  const projects = ['All', ...Array.from(new Set(docs.map((d) => d.project)))];
  const filteredDocs = docs.filter((d) => {
    const matchesProject = projectFilter === 'All' || d.project === projectFilter;
    const q = searchQuery.toLowerCase();
    const matchesQuery =
      !q ||
      d.title.toLowerCase().includes(q) ||
      d.filename.toLowerCase().includes(q) ||
      d.department.toLowerCase().includes(q);
    return matchesProject && matchesQuery;
  });

  const evolutionEntities = entities.filter((e) => e.supersedesEntityId || e.version > 1);
  const evolutionDocs = docs.filter((d) => d.supersedesDocId || d.version > 1);

  return (
    <div className="space-y-6">
      {/* Segmented Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="inline-flex items-center gap-1 rounded-lg border border-slate-800 bg-[#0E1322] p-1">
          <button
            type="button"
            onClick={() => setActiveTab('library')}
            className={`rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
              activeTab === 'library'
                ? 'bg-violet-600 text-white'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Documents & Ingestion ({docs.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('conflicts')}
            className={`rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
              activeTab === 'conflicts'
                ? 'bg-violet-600 text-white'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Conflicts ({conflicts.filter((c) => c.status === 'Open').length} open)
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('evolution')}
            className={`rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
              activeTab === 'evolution'
                ? 'bg-violet-600 text-white'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Memory Evolution ({evolutionDocs.length + evolutionEntities.length})
          </button>
        </div>
      </div>

      {activeTab === 'library' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Ingestion Panel (5 cols) */}
          <div className="lg:col-span-5 rounded-xl border border-slate-800 bg-[#0E1322] p-6">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-base font-semibold text-slate-100">
                Add to Organizational Memory
              </h2>
              <div className="inline-flex rounded-lg border border-slate-800 bg-[#080B14] p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => setIngestMode('file')}
                  className={`rounded-md px-2.5 py-1 transition-colors cursor-pointer ${
                    ingestMode === 'file' ? 'bg-slate-800 text-slate-100' : 'text-slate-400'
                  }`}
                >
                  File Upload
                </button>
                <button
                  type="button"
                  onClick={() => setIngestMode('paste')}
                  className={`rounded-md px-2.5 py-1 transition-colors cursor-pointer ${
                    ingestMode === 'paste' ? 'bg-slate-800 text-slate-100' : 'text-slate-400'
                  }`}
                >
                  Paste Text
                </button>
              </div>
            </div>
            <p className="mt-1 text-xs text-slate-400">
              New records add to memory without overwriting history. Supports PDF (page-numbered), DOCX, and TXT up to 10 MB.
            </p>

            {!canUpload ? (
              <div className="mt-4 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-300">
                Viewer role is read-only. Switch role in the profile menu to ingest documents.
              </div>
            ) : (
              <form onSubmit={handleIngestSubmit} className="mt-4 space-y-3.5">
                {ingestMode === 'file' ? (
                  <div
                    onDragOver={(e) => {
                      e.preventDefault();
                      setDragOver(true);
                    }}
                    onDragLeave={() => setDragOver(false)}
                    onDrop={(e) => {
                      e.preventDefault();
                      setDragOver(false);
                      handleFilesSelected(e.dataTransfer.files);
                    }}
                    onClick={() => fileInputRef.current?.click()}
                    className={`cursor-pointer rounded-xl border border-dashed p-6 text-center transition-colors ${
                      dragOver
                        ? 'border-cyan-400 bg-cyan-950/20'
                        : 'border-slate-700 bg-[#080B14] hover:border-slate-600'
                    }`}
                  >
                    <input
                      ref={fileInputRef}
                      type="file"
                      multiple
                      accept=".pdf,.docx,.txt"
                      onChange={(e) => handleFilesSelected(e.target.files)}
                      className="hidden"
                    />
                    <Upload className="mx-auto h-6 w-6 text-cyan-400" />
                    <p className="mt-2 text-xs font-medium text-slate-200">
                      Drag & drop PDF, DOCX, or TXT files here, or click to browse
                    </p>
                    <p className="mt-1 text-[11px] text-slate-500">
                      Up to 5 files · Max 10 MB each
                    </p>
                    {selectedFiles.length > 0 && (
                      <div className="mt-3 space-y-1 text-left">
                        {selectedFiles.map((f) => (
                          <div
                            key={f.name}
                            className="flex items-center justify-between rounded bg-slate-900 px-2.5 py-1 text-xs text-slate-300"
                          >
                            <span className="truncate">{f.name}</span>
                            <span className="font-mono-tabular text-slate-500 ml-2">
                              {(f.size / 1024).toFixed(0)} KB
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ) : (
                  <>
                    <div>
                      <label className="block text-xs font-medium text-slate-300 mb-1">
                        Document Title
                      </label>
                      <input
                        type="text"
                        value={pasteTitle}
                        onChange={(e) => setPasteTitle(e.target.value)}
                        placeholder="e.g., Q4 Architecture Review Transcript"
                        className="w-full rounded-lg border border-slate-700 bg-[#080B14] px-3 py-2 text-sm text-slate-100 focus:border-violet-500 focus:outline-none"
                        required
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-300 mb-1">
                        Document / Transcript Text
                      </label>
                      <textarea
                        rows={5}
                        value={pasteText}
                        onChange={(e) => setPasteText(e.target.value)}
                        placeholder="Paste meeting notes, postmortem, or proposal text..."
                        className="w-full rounded-lg border border-slate-700 bg-[#080B14] px-3 py-2 text-sm text-slate-100 focus:border-violet-500 focus:outline-none"
                        required
                      />
                    </div>
                  </>
                )}

                <div className="grid grid-cols-3 gap-2.5">
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">Project</label>
                    <input
                      type="text"
                      value={projectTag}
                      onChange={(e) => setProjectTag(e.target.value)}
                      className="w-full rounded-lg border border-slate-700 bg-[#080B14] px-2.5 py-1.5 text-xs text-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">Department</label>
                    <input
                      type="text"
                      value={departmentTag}
                      onChange={(e) => setDepartmentTag(e.target.value)}
                      className="w-full rounded-lg border border-slate-700 bg-[#080B14] px-2.5 py-1.5 text-xs text-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">Category</label>
                    <input
                      type="text"
                      value={categoryTag}
                      onChange={(e) => setCategoryTag(e.target.value)}
                      className="w-full rounded-lg border border-slate-700 bg-[#080B14] px-2.5 py-1.5 text-xs text-slate-100"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">
                    Supersedes Earlier Document (Optional — creates v2 timeline)
                  </label>
                  <select
                    value={supersedesDocId}
                    onChange={(e) => setSupersedesDocId(e.target.value)}
                    className="w-full rounded-lg border border-slate-700 bg-[#080B14] px-2.5 py-1.5 text-xs text-slate-200"
                  >
                    <option value="">None (New standalone document)</option>
                    {docs.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.title} (v{d.version})
                      </option>
                    ))}
                  </select>
                </div>

                <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={restricted}
                    onChange={(e) => setRestricted(e.target.checked)}
                    className="rounded border-slate-700 bg-[#080B14]"
                  />
                  Mark as Restricted (hidden from Viewer role)
                </label>

                {ingestError && (
                  <div className="rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-300">
                    {ingestError}
                  </div>
                )}
                {ingestStatus && (
                  <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-300">
                    {ingestStatus}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={ingesting}
                  className="w-full rounded-lg bg-violet-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-violet-500 disabled:opacity-50 transition-colors cursor-pointer"
                >
                  {ingesting
                    ? 'Extracting, Chunking, Embedding & Checking Modules...'
                    : 'Ingest & Run Cross-Module Pipeline'}
                </button>
              </form>
            )}
          </div>

          {/* Searchable Library (7 cols) */}
          <div className="lg:col-span-7 rounded-xl border border-slate-800 bg-[#0E1322] p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-display text-base font-semibold text-slate-100">
                Indexed Knowledge Library
              </h2>
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-500" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Filter library..."
                    className="rounded-lg border border-slate-700 bg-[#080B14] pl-8 pr-3 py-1.5 text-xs text-slate-100 focus:border-violet-500 focus:outline-none"
                  />
                </div>
                <select
                  value={projectFilter}
                  onChange={(e) => setProjectFilter(e.target.value)}
                  className="rounded-lg border border-slate-700 bg-[#080B14] px-2.5 py-1.5 text-xs text-slate-200"
                >
                  {projects.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {loading ? (
              <div className="mt-4 space-y-3">
                {Array.from({ length: 4 }).map((_, i) => (
                  <div key={i} className="h-20 animate-pulse rounded-lg bg-slate-900" />
                ))}
              </div>
            ) : filteredDocs.length === 0 ? (
              <div className="mt-8 text-center text-xs text-slate-400">
                No documents match your filter.
              </div>
            ) : (
              <div className="mt-4 divide-y divide-slate-800/80">
                {filteredDocs.map((doc) => (
                  <div key={doc.id} className="py-4 first:pt-0 last:pb-0 flex items-start justify-between gap-4">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                        <FileText className="h-3.5 w-3.5 text-cyan-400" />
                        <span className="text-cyan-300 font-medium">{doc.project}</span>
                        <span aria-hidden="true">·</span>
                        <span>{doc.department}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono-tabular">v{doc.version}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono-tabular">{doc.chunkCount} chunks</span>
                        {doc.restricted && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="inline-flex items-center gap-1 text-amber-300">
                              <Lock className="h-3 w-3" /> Restricted
                            </span>
                          </>
                        )}
                        {doc.isSimulatedDemo && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono-tabular text-amber-300">
                              SIMULATED SAMPLE DATA
                            </span>
                          </>
                        )}
                      </div>
                      <h3 className="mt-1 text-sm font-semibold text-slate-100 truncate">
                        {doc.title}
                      </h3>
                      <p className="mt-0.5 text-xs text-slate-400 truncate">
                        {doc.filename} · Retrieved {doc.retrievalCount} time(s) · {doc.createdAt.slice(0, 10)}
                      </p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => onOpenDocument(doc.id)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-cyan-500/50 transition-colors cursor-pointer"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        View Original
                      </button>
                      {canDelete && (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteDoc(doc)}
                          className="rounded-lg border border-slate-800 p-1.5 text-slate-400 hover:border-red-500/40 hover:text-red-400 transition-colors cursor-pointer"
                          aria-label={`Delete ${doc.title}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {activeTab === 'conflicts' && (
        <div className="rounded-xl border border-slate-800 bg-[#0E1322] p-6 space-y-4">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-100">
              Detected Conflicts & Outdated Records
            </h2>
            <p className="text-xs text-slate-400">
              Contradictions surfaced during document ingestion. Every item is labeled for human verification.
            </p>
          </div>
          {conflicts.length === 0 ? (
            <p className="text-xs text-slate-400 py-6">No conflicts detected in this workspace.</p>
          ) : (
            <div className="space-y-4">
              {conflicts.map((cnf) => (
                <div
                  key={cnf.id}
                  className="rounded-xl border border-slate-800 bg-[#080B14]/80 p-5 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="inline-flex items-center gap-1.5 text-amber-300 font-medium">
                      <AlertTriangle className="h-3.5 w-3.5" />
                      {cnf.label}
                    </span>
                    <span className="font-mono-tabular text-slate-400">
                      Status: {cnf.status} · {cnf.conflictType}
                    </span>
                  </div>
                  <h3 className="text-sm font-semibold text-slate-100">{cnf.title}</h3>
                  <p className="text-xs text-slate-300">{cnf.description}</p>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
                    <div className="rounded-lg border border-slate-800 bg-[#0E1322] p-3.5">
                      <button
                        type="button"
                        onClick={() => onOpenDocument(cnf.docAId)}
                        className="text-xs font-semibold text-cyan-300 hover:underline text-left cursor-pointer"
                      >
                        Source A: {cnf.docATitle}
                      </button>
                      <p className="mt-1.5 text-xs text-slate-300 italic">“{cnf.docAExcerpt}”</p>
                    </div>
                    <div className="rounded-lg border border-slate-800 bg-[#0E1322] p-3.5">
                      <button
                        type="button"
                        onClick={() => onOpenDocument(cnf.docBId)}
                        className="text-xs font-semibold text-violet-300 hover:underline text-left cursor-pointer"
                      >
                        Source B: {cnf.docBTitle}
                      </button>
                      <p className="mt-1.5 text-xs text-slate-300 italic">“{cnf.docBExcerpt}”</p>
                    </div>
                  </div>

                  {canUpload && cnf.status === 'Open' && (
                    <div className="flex gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => handleConflictStatus(cnf.id, 'Verified')}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600/20 border border-emerald-500/40 px-3 py-1.5 text-xs font-medium text-emerald-300 hover:bg-emerald-600/30 cursor-pointer"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Confirm Conflict & Use Newer Source
                      </button>
                      <button
                        type="button"
                        onClick={() => handleConflictStatus(cnf.id, 'Dismissed')}
                        className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs text-slate-300 hover:bg-slate-800 cursor-pointer"
                      >
                        Dismiss
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {activeTab === 'evolution' && (
        <div className="rounded-xl border border-slate-800 bg-[#0E1322] p-6 space-y-5">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-100">
              Memory Evolution Timeline
            </h2>
            <p className="text-xs text-slate-400">
              Echo retains every historical version and links updated documents and entities with supersedes chains.
            </p>
          </div>

          <div className="space-y-4">
            {evolutionDocs.map((doc) => {
              const prev = docs.find((d) => d.id === doc.supersedesDocId);
              return (
                <div key={doc.id} className="rounded-lg border border-slate-800 bg-[#080B14]/80 p-4">
                  <div className="flex items-center gap-2 text-xs text-cyan-300">
                    <Clock className="h-3.5 w-3.5" />
                    <span>Document Version Evolution · {doc.project}</span>
                  </div>
                  <div className="mt-2 flex flex-col sm:flex-row sm:items-center gap-3 text-xs">
                    {prev && (
                      <button
                        type="button"
                        onClick={() => onOpenDocument(prev.id)}
                        className="rounded border border-slate-800 bg-[#0E1322] px-3 py-2 text-left text-slate-400 hover:text-slate-200 cursor-pointer"
                      >
                        v{prev.version}: {prev.title}
                      </button>
                    )}
                    <GitCommitHorizontal className="h-4 w-4 text-violet-400 shrink-0" />
                    <button
                      type="button"
                      onClick={() => onOpenDocument(doc.id)}
                      className="rounded border border-violet-500/40 bg-violet-950/20 px-3 py-2 text-left text-slate-100 font-medium hover:border-violet-400 cursor-pointer"
                    >
                      v{doc.version}: {doc.title}
                    </button>
                  </div>
                </div>
              );
            })}

            {evolutionEntities.map((ent) => {
              const prev = entities.find((e) => e.id === ent.supersedesEntityId);
              return (
                <div key={ent.id} className="rounded-lg border border-slate-800 bg-[#080B14]/80 p-4">
                  <div className="text-xs text-violet-300 font-medium">
                    Record Evolution · {ent.project} ({ent.type})
                  </div>
                  <div className="mt-2 grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                    {prev && (
                      <div className="rounded border border-slate-800 bg-[#0E1322] p-3 text-slate-400">
                        <span className="font-mono-tabular text-slate-500">v{prev.version} ({prev.dateRecorded})</span>
                        <p className="mt-1 font-medium text-slate-300">{prev.name}</p>
                        <p className="mt-1">{prev.summary}</p>
                      </div>
                    )}
                    <div className="rounded border border-cyan-500/30 bg-cyan-950/15 p-3 text-slate-200">
                      <span className="font-mono-tabular text-cyan-300">v{ent.version} ({ent.dateRecorded}) — Active</span>
                      <p className="mt-1 font-medium text-white">{ent.name}</p>
                      <p className="mt-1 text-slate-300">{ent.summary}</p>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(confirmDeleteDoc)}
        title="Delete Document from Memory?"
        description={`This will permanently remove "${confirmDeleteDoc?.title}" and its indexed chunks and derived records from this workspace.`}
        confirmLabel="Delete Document"
        danger
        onConfirm={handleDeleteDoc}
        onCancel={() => setConfirmDeleteDoc(null)}
      />
    </div>
  );
};
