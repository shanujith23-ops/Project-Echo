import React, { useEffect, useState } from 'react';
import { CheckCircle2, Clock, Eye, UserCheck, XCircle } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { ConfirmDialog } from '../components/ConfirmDialog';
import type { UnmadeDecision, UserRole } from '../types';

interface UnmadeDecisionsViewProps {
  workspaceId: string;
  userRole: UserRole;
  onOpenCitation: (docId: string, chunkId?: string) => void;
}

export const UnmadeDecisionsView: React.FC<UnmadeDecisionsViewProps> = ({
  workspaceId,
  userRole,
  onOpenCitation,
}) => {
  const [items, setItems] = useState<UnmadeDecision[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<'All' | UnmadeDecision['status']>('All');
  const [assignModalId, setAssignModalId] = useState<string | null>(null);
  const [assignTarget, setAssignTarget] = useState('Engineering Manager');
  const [dismissTarget, setDismissTarget] = useState<UnmadeDecision | null>(null);

  const canModify = userRole !== 'Viewer';

  const loadItems = async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{ items: UnmadeDecision[] }>('/api/unmade-decisions');
      setItems(res.items);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadItems();
  }, [workspaceId]);

  const updateItem = async (
    id: string,
    payload: Partial<Pick<UnmadeDecision, 'status' | 'assignedTo' | 'resolutionNote'>>
  ) => {
    await apiRequest(`/api/unmade-decisions/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
    await loadItems();
  };

  const filtered =
    statusFilter === 'All' ? items : items.filter((i) => i.status === statusFilter);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-lg font-semibold text-slate-100">
            Unmade Decision Detector
          </h2>
          <p className="text-xs text-slate-400">
            Discussions, deferred approvals, and action items with no confirmed final decision in available records.
          </p>
        </div>

        <div className="inline-flex items-center gap-1 rounded-lg border border-slate-800 bg-[#0E1322] p-1">
          {(['All', 'Pending', 'Under Review', 'Resolved', 'Dismissed'] as const).map((tab) => (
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

      {loading ? (
        <div className="space-y-4">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="h-36 animate-pulse rounded-xl border border-slate-800 bg-[#0E1322]" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-800 bg-[#0E1322] p-10 text-center text-xs text-slate-400">
          No unresolved discussions found for this filter.
        </div>
      ) : (
        <div className="space-y-4">
          {filtered.map((item) => (
            <div
              key={item.id}
              className="rounded-xl border border-slate-800 bg-[#0E1322] p-6 space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium text-cyan-300">{item.project}</span>
                  <span aria-hidden="true">·</span>
                  <span>{item.department}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono-tabular">Discussed: {item.originalDiscussionDate}</span>
                  {item.isSimulatedDemo && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono-tabular text-amber-300">SIMULATED SAMPLE DATA</span>
                    </>
                  )}
                </div>
                <span
                  className={`inline-flex items-center gap-1.5 font-medium ${
                    item.status === 'Pending'
                      ? 'text-amber-400'
                      : item.status === 'Under Review'
                      ? 'text-cyan-400'
                      : item.status === 'Resolved'
                      ? 'text-emerald-400'
                      : 'text-slate-500'
                  }`}
                >
                  <Clock className="h-3.5 w-3.5" />
                  {item.status}
                  {item.assignedTo ? ` (${item.assignedTo})` : ''}
                </span>
              </div>

              <h3 className="text-base font-semibold text-slate-100">{item.title}</h3>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1 text-xs">
                <div className="rounded-lg border border-slate-800 bg-[#080B14]/70 p-3.5">
                  <p className="font-medium text-amber-300">Why Flagged as Unresolved</p>
                  <p className="mt-1 text-slate-300 leading-relaxed">{item.whyUnresolved}</p>
                </div>
                <div className="rounded-lg border border-slate-800 bg-[#080B14]/70 p-3.5">
                  <p className="font-medium text-cyan-300">Suggested Next Action</p>
                  <p className="mt-1 text-slate-300 leading-relaxed">{item.suggestedNextAction}</p>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 text-xs text-slate-400">
                <div>
                  {item.explicitPeopleOrTeams.length > 0 && (
                    <span>
                      Explicitly named: <strong className="text-slate-200 font-medium">{item.explicitPeopleOrTeams.join(', ')}</strong>
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onOpenCitation(item.sourceDocId, item.sourceChunkIds[0])}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 font-medium text-slate-200 hover:border-cyan-500/50 transition-colors cursor-pointer"
                  >
                    <Eye className="h-3.5 w-3.5" />
                    View Original Discussion
                  </button>

                  {canModify && item.status !== 'Resolved' && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setAssignModalId(item.id);
                          setAssignTarget(item.assignedTo || item.explicitPeopleOrTeams[0] || 'Engineering Manager');
                        }}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 font-medium text-slate-200 hover:border-violet-500/50 transition-colors cursor-pointer"
                      >
                        <UserCheck className="h-3.5 w-3.5" />
                        Assign for Review
                      </button>
                      <button
                        type="button"
                        onClick={() => updateItem(item.id, { status: 'Resolved' })}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600/20 border border-emerald-500/40 px-3 py-1.5 font-medium text-emerald-300 hover:bg-emerald-600/30 transition-colors cursor-pointer"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Mark Resolved
                      </button>
                      <button
                        type="button"
                        onClick={() => setDismissTarget(item)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-800 px-3 py-1.5 text-slate-400 hover:text-red-300 transition-colors cursor-pointer"
                      >
                        <XCircle className="h-3.5 w-3.5" />
                        Dismiss
                      </button>
                    </>
                  )}
                </div>
              </div>

              {assignModalId === item.id && (
                <div className="mt-3 flex flex-wrap items-center gap-2 rounded-lg border border-violet-500/30 bg-violet-950/20 p-3">
                  <input
                    type="text"
                    value={assignTarget}
                    onChange={(e) => setAssignTarget(e.target.value)}
                    placeholder="Person or role..."
                    className="flex-1 min-w-[200px] rounded-md border border-slate-700 bg-[#080B14] px-3 py-1.5 text-xs text-slate-100"
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      await updateItem(item.id, { status: 'Under Review', assignedTo: assignTarget });
                      setAssignModalId(null);
                    }}
                    className="rounded-md bg-violet-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-violet-500 cursor-pointer"
                  >
                    Save Assignment
                  </button>
                  <button
                    type="button"
                    onClick={() => setAssignModalId(null)}
                    className="rounded-md border border-slate-700 px-3 py-1.5 text-xs text-slate-300 cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(dismissTarget)}
        title="Dismiss Unmade Decision?"
        description={`Confirm dismissing "${dismissTarget?.title}". It will remain in the Dismissed filter for auditability.`}
        confirmLabel="Dismiss Finding"
        onConfirm={async () => {
          if (dismissTarget) {
            await updateItem(dismissTarget.id, { status: 'Dismissed' });
            setDismissTarget(null);
          }
        }}
        onCancel={() => setDismissTarget(null)}
      />
    </div>
  );
};
