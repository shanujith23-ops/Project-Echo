import React, { useEffect, useState } from 'react';
import { Eye, RefreshCw, Sparkles, XCircle } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { ConfirmDialog } from '../components/ConfirmDialog';
import type { ResurrectionItem, UserRole } from '../types';

interface ResurrectionViewProps {
  workspaceId: string;
  userRole: UserRole;
  onOpenCitation: (docId: string, chunkId?: string) => void;
  onNavigateToConsequence: () => void;
}

export const ResurrectionView: React.FC<ResurrectionViewProps> = ({
  workspaceId,
  userRole,
  onOpenCitation,
  onNavigateToConsequence,
}) => {
  const [items, setItems] = useState<ResurrectionItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<'All' | ResurrectionItem['status']>('All');
  const [bannerMsg, setBannerMsg] = useState<string | null>(null);
  const [notRelevantTarget, setNotRelevantTarget] = useState<ResurrectionItem | null>(null);

  const canModify = userRole !== 'Viewer';

  const loadItems = async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{ items: ResurrectionItem[] }>('/api/resurrection');
      setItems(res.items);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadItems();
  }, [workspaceId]);

  const handleReconsider = async (item: ResurrectionItem) => {
    const res = await apiRequest<{ consequenceRecord: { title: string } }>(
      `/api/resurrection/${encodeURIComponent(item.id)}/reconsider`,
      { method: 'POST' }
    );
    setBannerMsg(
      `Created proposal "${res.consequenceRecord.title}" in Consequence Memory for formal review.`
    );
    await loadItems();
  };

  const handleMarkNotRelevant = async () => {
    if (!notRelevantTarget) return;
    await apiRequest(`/api/resurrection/${encodeURIComponent(notRelevantTarget.id)}`, {
      method: 'PATCH',
      body: JSON.stringify({ status: 'Not Relevant' }),
    });
    setNotRelevantTarget(null);
    await loadItems();
  };

  const filtered =
    statusFilter === 'All' ? items : items.filter((i) => i.status === statusFilter);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-lg font-semibold text-slate-100">
            Knowledge Resurrection Engine
          </h2>
          <p className="text-xs text-slate-400">
            Rejected or postponed proposals monitored against new organizational context for shifted constraints.
          </p>
        </div>

        <div className="inline-flex items-center gap-1 rounded-lg border border-slate-800 bg-[#0E1322] p-1">
          {(['All', 'Flagged', 'Dormant', 'Reconsidered', 'Not Relevant'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setStatusFilter(tab)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                statusFilter === tab
                  ? 'bg-violet-600 text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {tab}
            </button>
          ))}
        </div>
      </div>

      {bannerMsg && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-300">
          <span>{bannerMsg}</span>
          <button
            type="button"
            onClick={onNavigateToConsequence}
            className="font-semibold underline hover:text-emerald-200 cursor-pointer"
          >
            View in Consequence Memory →
          </button>
        </div>
      )}

      {loading ? (
        <div className="space-y-4">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="h-44 animate-pulse rounded-xl border border-slate-800 bg-[#0E1322]" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-800 bg-[#0E1322] p-10 text-center text-xs text-slate-400">
          No historical proposals match this status.
        </div>
      ) : (
        <div className="space-y-4">
          {filtered.map((item) => (
            <div
              key={item.id}
              className={`rounded-xl border bg-[#0E1322] p-6 space-y-4 ${
                item.status === 'Flagged' ? 'border-cyan-500/50' : 'border-slate-800'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium text-violet-300">{item.project}</span>
                  <span aria-hidden="true">·</span>
                  <span>{item.department}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono-tabular">Rejected: {item.originalDate}</span>
                  {item.isSimulatedDemo && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono-tabular text-amber-300">SIMULATED SAMPLE DATA</span>
                    </>
                  )}
                </div>
                <span
                  className={`inline-flex items-center gap-1.5 font-medium ${
                    item.status === 'Flagged'
                      ? 'text-cyan-300'
                      : item.status === 'Reconsidered'
                      ? 'text-emerald-300'
                      : 'text-slate-400'
                  }`}
                >
                  {item.status === 'Flagged' && <Sparkles className="h-3.5 w-3.5" />}
                  Status: {item.status}
                </span>
              </div>

              <h3 className="text-base font-semibold text-slate-100">{item.originalIdea}</h3>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                <div className="rounded-lg border border-slate-800 bg-[#080B14]/80 p-3.5 space-y-2">
                  <p className="font-semibold text-slate-300">Why Originally Rejected</p>
                  <p className="text-slate-300 leading-relaxed">{item.rejectionReason}</p>
                  {item.constraintsAtTime.length > 0 && (
                    <ul className="list-disc pl-4 space-y-0.5 text-slate-400">
                      {item.constraintsAtTime.map((c, idx) => (
                        <li key={idx}>{c}</li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="rounded-lg border border-slate-800 bg-[#080B14]/80 p-3.5 space-y-2">
                  <p className="font-semibold text-cyan-300">
                    {item.whatChanged ? 'What Changed & Why It Matters Now' : 'Constraint Monitoring Status'}
                  </p>
                  {item.whatChanged ? (
                    <>
                      <p className="text-slate-200 leading-relaxed">{item.whatChanged}</p>
                      {item.whyItMattersNow && (
                        <p className="text-cyan-200 leading-relaxed">{item.whyItMattersNow}</p>
                      )}
                      {item.triggerDocId && (
                        <button
                          type="button"
                          onClick={() => onOpenCitation(item.triggerDocId!)}
                          className="text-cyan-400 hover:underline cursor-pointer"
                        >
                          Trigger source: {item.triggerDocTitle}
                        </button>
                      )}
                    </>
                  ) : (
                    <p className="text-slate-400 leading-relaxed">
                      No newer document in this workspace has contradicted the original rejection constraints yet.
                    </p>
                  )}
                </div>
              </div>

              <div className="rounded-lg border border-amber-500/20 bg-amber-950/10 px-3.5 py-2.5 text-xs text-amber-200/90">
                <span className="font-medium">Uncertainty Note:</span> {item.uncertaintyNote}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1 text-xs">
                <span className="text-slate-400">Evidence: {item.evidenceNote}</span>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onOpenCitation(item.sourceDocId, item.sourceChunkIds[0])}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 font-medium text-slate-200 hover:border-cyan-500/50 transition-colors cursor-pointer"
                  >
                    <Eye className="h-3.5 w-3.5" />
                    View Historical Context
                  </button>

                  {canModify && item.status !== 'Reconsidered' && item.status !== 'Not Relevant' && (
                    <>
                      <button
                        type="button"
                        onClick={() => handleReconsider(item)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-violet-600 px-3 py-1.5 font-medium text-white hover:bg-violet-500 transition-colors cursor-pointer"
                      >
                        <RefreshCw className="h-3.5 w-3.5" />
                        Reconsider Idea
                      </button>
                      <button
                        type="button"
                        onClick={() => setNotRelevantTarget(item)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-800 px-3 py-1.5 text-slate-400 hover:text-red-300 transition-colors cursor-pointer"
                      >
                        <XCircle className="h-3.5 w-3.5" />
                        Mark Not Relevant
                      </button>
                    </>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(notRelevantTarget)}
        title="Mark Proposal as Not Relevant?"
        description={`This moves "${notRelevantTarget?.originalIdea}" out of active constraint monitoring.`}
        confirmLabel="Mark Not Relevant"
        onConfirm={handleMarkNotRelevant}
        onCancel={() => setNotRelevantTarget(null)}
      />
    </div>
  );
};
