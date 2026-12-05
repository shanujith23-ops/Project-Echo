import React, { useEffect, useRef, useState } from 'react';
import { X, FileText, Lock, Layers, Clock } from 'lucide-react';
import { apiRequest } from '../lib/api';
import type { DocumentChunk, EchoDocument, ExtractedEntity } from '../types';

interface DocumentViewerModalProps {
  docId: string | null;
  highlightChunkId?: string;
  onClose: () => void;
}

export const DocumentViewerModal: React.FC<DocumentViewerModalProps> = ({
  docId,
  highlightChunkId,
  onClose,
}) => {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [doc, setDoc] = useState<EchoDocument | null>(null);
  const [chunks, setChunks] = useState<Omit<DocumentChunk, 'embedding'>[]>([]);
  const [entities, setEntities] = useState<ExtractedEntity[]>([]);
  const chunkRefs = useRef<Record<string, HTMLDivElement | null>>({});

  useEffect(() => {
    if (!docId) return;
    let active = true;
    setLoading(true);
    setError(null);

    apiRequest<{
      document: EchoDocument;
      chunks: Omit<DocumentChunk, 'embedding'>[];
      entities: ExtractedEntity[];
    }>(`/api/documents/${encodeURIComponent(docId)}`)
      .then((res) => {
        if (!active) return;
        setDoc(res.document);
        setChunks(res.chunks);
        setEntities(res.entities);
        setLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Failed to load document.');
        setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [docId]);

  useEffect(() => {
    if (!loading && highlightChunkId && chunkRefs.current[highlightChunkId]) {
      setTimeout(() => {
        chunkRefs.current[highlightChunkId]?.scrollIntoView({
          behavior: 'smooth',
          block: 'center',
        });
      }, 100);
    }
  }, [loading, highlightChunkId, chunks]);

  if (!docId) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Source Document Viewer"
    >
      <div className="flex h-[88vh] w-full max-w-5xl flex-col overflow-hidden rounded-xl border border-slate-800 bg-[#0E1322] shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-slate-800/80 px-6 py-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
              <FileText className="h-3.5 w-3.5 text-cyan-400" />
              <span>{doc?.filename || 'Loading document...'}</span>
              {doc && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{doc.project}</span>
                  <span aria-hidden="true">·</span>
                  <span>{doc.department}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono-tabular">v{doc.version}</span>
                  {doc.restricted && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1 text-amber-400">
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
                </>
              )}
            </div>
            <h2 className="mt-1 truncate text-lg font-semibold text-slate-100">
              {doc?.title || 'Document Source Viewer'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-2 text-slate-400 hover:bg-slate-800 hover:text-slate-100 transition-colors"
            aria-label="Close document viewer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6">
          {loading && (
            <div className="space-y-3">
              <div className="h-6 w-1/3 animate-pulse rounded bg-slate-800" />
              <div className="h-32 animate-pulse rounded-lg bg-slate-900" />
              <div className="h-32 animate-pulse rounded-lg bg-slate-900" />
            </div>
          )}

          {error && (
            <div className="rounded-lg border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-300">
              {error}
            </div>
          )}

          {!loading && !error && doc && (
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
              {/* Left 2 cols: Indexed Chunks */}
              <div className="space-y-4 lg:col-span-2">
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span className="font-medium text-slate-300">
                    Indexed Semantic Chunks ({chunks.length})
                  </span>
                  {highlightChunkId && (
                    <span className="text-cyan-400">
                      Scrolled to cited excerpt
                    </span>
                  )}
                </div>

                {chunks.map((chunk) => {
                  const isHighlighted = chunk.id === highlightChunkId;
                  return (
                    <div
                      key={chunk.id}
                      ref={(el) => {
                        chunkRefs.current[chunk.id] = el;
                      }}
                      className={`rounded-lg border p-4 transition-colors ${
                        isHighlighted
                          ? 'border-cyan-400/70 bg-cyan-950/25 ring-1 ring-cyan-400/40'
                          : 'border-slate-800 bg-[#080B14]/80'
                      }`}
                    >
                      <div className="mb-2 flex items-center justify-between text-xs text-slate-400">
                        <span className="font-mono-tabular">
                          Chunk #{chunk.chunkIndex + 1}
                          {chunk.pageNumber ? ` · Page ${chunk.pageNumber}` : ''}
                        </span>
                        <span className="font-mono-tabular">
                          ~{chunk.tokenEstimate} tokens
                        </span>
                      </div>
                      <pre className="whitespace-pre-wrap font-sans text-sm leading-relaxed text-slate-200">
                        {chunk.text}
                      </pre>
                    </div>
                  );
                })}
              </div>

              {/* Right col: Extracted Metadata & Evolution */}
              <div className="space-y-5">
                <div className="rounded-lg border border-slate-800 bg-[#080B14]/70 p-4">
                  <div className="flex items-center gap-2 text-xs font-medium text-slate-300">
                    <Layers className="h-3.5 w-3.5 text-violet-400" />
                    Extracted Records ({entities.length})
                  </div>
                  {entities.length === 0 ? (
                    <p className="mt-2 text-xs text-slate-500">
                      No structured entities extracted from this document.
                    </p>
                  ) : (
                    <div className="mt-3 space-y-3">
                      {entities.map((ent) => (
                        <div
                          key={ent.id}
                          className="border-t border-slate-800/80 pt-2.5 first:border-t-0 first:pt-0"
                        >
                          <div className="flex items-center justify-between gap-2 text-[11px] text-slate-400">
                            <span className="capitalize text-violet-300">{ent.type}</span>
                            <span className="font-mono-tabular">
                              v{ent.version} · {ent.confidence}
                            </span>
                          </div>
                          <p className="mt-0.5 text-xs font-medium text-slate-100">
                            {ent.name}
                          </p>
                          <p className="mt-1 text-xs text-slate-400 leading-relaxed">
                            {ent.summary}
                          </p>
                          {(ent.supersedesEntityId || ent.conflictsWithEntityId) && (
                            <div className="mt-1.5 flex items-center gap-1.5 text-[11px] text-amber-300">
                              <Clock className="h-3 w-3" />
                              <span>
                                {ent.supersedesEntityId ? 'Supersedes earlier record' : ''}
                                {ent.conflictsWithEntityId ? ' · Flags conflict' : ''}
                              </span>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
