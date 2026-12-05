import React, { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, MessageSquarePlus, ShieldAlert, XCircle } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { CitationChips } from '../components/CitationChips';
import { ConfirmDialog } from '../components/ConfirmDialog';
import type { RegretAssessment, UserRole } from '../types';

interface RegretPredictorViewProps {
  workspaceId: string;
  userRole: UserRole;
  onOpenCitation: (docId: string, chunkId?: string) => void;
}

export const RegretPredictorView: React.FC<RegretPredictorViewProps> = ({
  workspaceId,
  userRole,
  onOpenCitation,
}) => {
  const [items, setItems] = useState<RegretAssessment[]>([]);
  const [loading, setLoading] = useState(true);
  const [title, setTitle] = useState('Project Beta Low-Cost Single-Region Synchronous Cloud Architecture');
  const [project, setProject] = useState('Project Beta');
  const [proposal, setProposal] = useState(
    'Deploy stateless API containers directly connected to a low-cost shared PostgreSQL instance and process burst partner webhooks synchronously without queue workers or caching to keep infrastructure spend minimal.'
  );
  const [analyzing, setAnalyzing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [noteEditId, setNoteEditId] = useState<string | null>(null);
  const [noteText, setNoteText] = useState('');
  const [dismissTarget, setDismissTarget] = useState<RegretAssessment | null>(null);

  const canModify = userRole !== 'Viewer';

  const loadItems = async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{ items: RegretAssessment[] }>('/api/regret');
      setItems(res.items);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadItems();
  }, [workspaceId]);

  const handleAnalyze = async (e: React.FormEvent) => {
    e.preventDefault();
    setAnalyzing(true);
    setError(null);
    try {
      await apiRequest('/api/regret/analyze', {
        method: 'POST',
        body: JSON.stringify({ title, project, proposal }),
      });
      await loadItems();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Regret analysis failed.');
    } finally {
      setAnalyzing(false);
    }
  };

  const updateAssessment = async (
    id: string,
    payload: Partial<Pick<RegretAssessment, 'status' | 'userAssessmentNote'>>
  ) => {
    await apiRequest(`/api/regret/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
    await loadItems();
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Proposal Input Form (4 cols) */}
      <div className="lg:col-span-4 rounded-xl border border-slate-800 bg-[#0E1322] p-6">
        <div className="flex items-center gap-2">
          <ShieldAlert className="h-5 w-5 text-amber-400" />
          <h2 className="font-display text-base font-semibold text-slate-100">
            Regret Predictor
          </h2>
        </div>
        <p className="mt-1.5 text-xs text-slate-400 leading-relaxed">
          Test a new proposal against past organizational decisions and documented outcomes to
          surface potential risks before execution.
        </p>

        <form onSubmit={handleAnalyze} className="mt-4 space-y-3.5">
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">Proposal Title</label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-[#080B14] px-3 py-2 text-sm text-slate-100 focus:border-violet-500 focus:outline-none"
              required
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">Target Project</label>
            <input
              type="text"
              value={project}
              onChange={(e) => setProject(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-[#080B14] px-3 py-2 text-sm text-slate-100 focus:border-violet-500 focus:outline-none"
              required
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">
              Proposal Details & Constraints
            </label>
            <textarea
              rows={5}
              value={proposal}
              onChange={(e) => setProposal(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-[#080B14] px-3 py-2 text-sm text-slate-100 focus:border-violet-500 focus:outline-none"
              required
            />
          </div>

          {error && (
            <div className="rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-300">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={analyzing}
            className="w-full rounded-lg bg-violet-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-violet-500 disabled:opacity-50 transition-colors cursor-pointer"
          >
            {analyzing ? 'Comparing Against Historical Outcomes...' : 'Predict Historical Regret Risk'}
          </button>
        </form>
      </div>

      {/* Risk Warning Assessments (8 cols) */}
      <div className="lg:col-span-8 space-y-4">
        {loading ? (
          <div className="space-y-4">
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="h-44 animate-pulse rounded-xl border border-slate-800 bg-[#0E1322]" />
            ))}
          </div>
        ) : items.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-800 bg-[#0E1322] p-10 text-center text-xs text-slate-400">
            Submit a proposal on the left to run historical risk comparison.
          </div>
        ) : (
          items.map((item) => (
            <div
              key={item.id}
              className="rounded-xl border border-slate-800 bg-[#0E1322] p-6 space-y-3.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex flex-wrap items-center gap-2 text-slate-400">
                  <span className="font-medium text-cyan-300">{item.project}</span>
                  <span aria-hidden="true">·</span>
                  <span>Evidence Strength: <strong className="text-slate-200">{item.evidenceStrength}</strong></span>
                  <span aria-hidden="true">·</span>
                  <span>Status: {item.status}</span>
                  {item.isSimulatedDemo && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono-tabular text-amber-300">SIMULATED SAMPLE DATA</span>
                    </>
                  )}
                </div>

                <span
                  className={`inline-flex items-center gap-1.5 font-semibold ${
                    item.severity === 'High'
                      ? 'text-red-400'
                      : item.severity === 'Medium'
                      ? 'text-amber-400'
                      : 'text-emerald-400'
                  }`}
                >
                  <AlertTriangle className="h-3.5 w-3.5" />
                  Severity: {item.severity}
                </span>
              </div>

              <h3 className="text-base font-semibold text-slate-100">{item.proposalTitle}</h3>

              <div className="rounded-lg border border-amber-500/25 bg-amber-950/15 p-3.5 text-xs text-amber-100 leading-relaxed">
                {item.potentialRisk}
                <p className="mt-1 text-slate-300">{item.severityExplanation}</p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                <div className="rounded-lg border border-slate-800 bg-[#080B14]/80 p-3.5">
                  <p className="font-semibold text-slate-300">
                    Related Historical Experience: {item.relatedHistoricalDecision}
                  </p>
                  <p className="mt-1 text-slate-400 leading-relaxed">{item.relatedOutcomeSummary}</p>
                </div>
                <div className="rounded-lg border border-slate-800 bg-[#080B14]/80 p-3.5">
                  <p className="font-semibold text-emerald-300">Suggested Mitigation</p>
                  <p className="mt-1 text-slate-300 leading-relaxed">{item.suggestedMitigation}</p>
                </div>
              </div>

              {item.userAssessmentNote && (
                <div className="rounded-lg border border-violet-500/30 bg-violet-950/15 p-3 text-xs text-slate-200">
                  <span className="font-semibold text-violet-300">Team Assessment Note:</span>{' '}
                  {item.userAssessmentNote}
                </div>
              )}

              <CitationChips citations={item.citations} onOpenCitation={onOpenCitation} />

              {canModify && (
                <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-800/80 text-xs">
                  {item.status !== 'Accepted Warning' && (
                    <button
                      type="button"
                      onClick={() => updateAssessment(item.id, { status: 'Accepted Warning' })}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600/20 border border-emerald-500/40 px-3 py-1.5 font-medium text-emerald-300 hover:bg-emerald-600/30 cursor-pointer"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Accept Warning
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setNoteEditId(item.id);
                      setNoteText(item.userAssessmentNote || '');
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 font-medium text-slate-200 hover:border-violet-500/50 cursor-pointer"
                  >
                    <MessageSquarePlus className="h-3.5 w-3.5" />
                    Add Own Assessment
                  </button>
                  {item.status !== 'Dismissed' && (
                    <button
                      type="button"
                      onClick={() => setDismissTarget(item)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-800 px-3 py-1.5 text-slate-400 hover:text-red-300 cursor-pointer"
                    >
                      <XCircle className="h-3.5 w-3.5" />
                      Dismiss
                    </button>
                  )}
                </div>
              )}

              {noteEditId === item.id && (
                <div className="flex flex-wrap gap-2 pt-2">
                  <input
                    type="text"
                    value={noteText}
                    onChange={(e) => setNoteText(e.target.value)}
                    placeholder="Record your team's verification or mitigation plan..."
                    className="flex-1 min-w-[220px] rounded-lg border border-slate-700 bg-[#080B14] px-3 py-1.5 text-xs text-slate-100"
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      await updateAssessment(item.id, { userAssessmentNote: noteText });
                      setNoteEditId(null);
                    }}
                    className="rounded-lg bg-violet-600 px-3 py-1.5 text-xs font-medium text-white cursor-pointer"
                  >
                    Save Note
                  </button>
                  <button
                    type="button"
                    onClick={() => setNoteEditId(null)}
                    className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs text-slate-300 cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              )}
            </div>
          ))
        )}
      </div>

      <ConfirmDialog
        open={Boolean(dismissTarget)}
        title="Dismiss Regret Warning?"
        description={`Dismissing "${dismissTarget?.proposalTitle}" marks the risk warning reviewed and dismissed.`}
        confirmLabel="Dismiss Warning"
        onConfirm={async () => {
          if (dismissTarget) {
            await updateAssessment(dismissTarget.id, { status: 'Dismissed' });
            setDismissTarget(null);
          }
        }}
        onCancel={() => setDismissTarget(null)}
      />
    </div>
  );
};
