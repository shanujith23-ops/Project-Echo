import React from 'react';
import { FileText } from 'lucide-react';
import type { Citation } from '../types';

interface CitationChipsProps {
  citations: Citation[];
  onOpenCitation: (docId: string, chunkId?: string) => void;
}

export const CitationChips: React.FC<CitationChipsProps> = ({ citations, onOpenCitation }) => {
  if (!citations || citations.length === 0) return null;

  return (
    <div className="mt-3 flex flex-wrap gap-2">
      {citations.map((cit) => (
        <button
          key={cit.chunkId}
          type="button"
          onClick={() => onOpenCitation(cit.docId, cit.chunkId)}
          className="group flex max-w-full items-center gap-2 rounded-lg border border-slate-700/80 bg-slate-900/80 px-3 py-1.5 text-left text-xs text-slate-300 hover:border-cyan-500/50 hover:bg-slate-800/90 transition-colors"
          title={cit.snippet}
        >
          <FileText className="h-3.5 w-3.5 shrink-0 text-cyan-400" />
          <span className="truncate font-medium text-slate-100 group-hover:text-cyan-200 max-w-[210px]">
            {cit.docTitle}
          </span>
          {cit.pageNumber ? (
            <span className="font-mono-tabular shrink-0 text-[11px] text-slate-400">
              p.{cit.pageNumber}
            </span>
          ) : null}
          {cit.similarityScore !== undefined ? (
            <span className="font-mono-tabular shrink-0 text-[11px] text-violet-300">
              {Math.round(cit.similarityScore * 100)}% match
            </span>
          ) : null}
        </button>
      ))}
    </div>
  );
};
