import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Eye,
  GitMerge,
  Plus,
  Sparkles,
  X,
} from 'lucide-react';
import { apiRequest } from '../lib/api';
import { CitationChips } from '../components/CitationChips';
import type {
  AssistantStructuredAnswer,
  ConsequenceRecord,
  ConsequenceStage,
  EchoDocument,
  UserRole,
} from '../types';

interface ConsequenceMemoryViewProps {
  workspaceId: string;
  userRole: UserRole;
  onOpenCitation: (docId: string, chunkId?: string) => void;
}

const STAGES: ConsequenceStage[] = [
  'Proposed',
  'Reviewed',
  'Accepted',
  'Rejected',
  'Modified',
  'Implemented',
  'Outcome Recorded',
  'Lesson Preserved',
];

export const ConsequenceMemoryView: React.FC<ConsequenceMemoryViewProps> = ({
  workspaceId,
  userRole,
  onOpenCitation,
}) => {
  const [items, setItems] = useState<ConsequenceRecord[]>([]);
  const [docs, setDocs] = useState<EchoDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [stageFilter, setStageFilter] = useState<'All' | ConsequenceStage>('All');

  // Create decision state
  const [showNewForm, setShowNewForm] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newProject, setNewProject] = useState('Project Beta');
  const [newDept, setNewDept] = useState('Product Engineering');
  const [newDesc, setNewDesc] = useState('');

  // Record outcome modal state (Admin / Manager only)
  const [outcomeTarget, setOutcomeTarget] = useState<ConsequenceRecord | null>(null);
  const [result, setResult] = useState<'Success' | 'Mixed' | 'Failure' | 'Unknown'>('Mixed');
  const [evidenceType, setEvidenceType] = useState<'correlation observed' | 'causation believed' | 'unknown'>('correlation observed');
  const [measurableResults, setMeasurableResults] = useState('');
  const [advantages, setAdvantages] = useState('');
  const [disadvantages, setDisadvantages] = useState('');
  const [unexpectedConsequences, setUnexpectedConsequences] = useState('');
  const [lessonsLearned, setLessonsLearned] = useState('');
  const [supportingDocIds, setSupportingDocIds] = useState<string[]>([]);
  const [preserveLesson, setPreserveLesson] = useState(true);
  const [savingOutcome, setSavingOutcome] = useState(false);
  const [outcomeError, setOutcomeError] = useState<string | null>(null);

  // See the Effect (Before vs After Demo Moment)
  const [effectTarget, setEffectTarget] = useState<ConsequenceRecord | null>(null);
  const [effectQuestion, setEffectQuestion] = useState('');
  const [effectLoading, setEffectLoading] = useState(false);
  const [effectError, setEffectError] = useState<string | null>(null);
  const [effectData, setEffectData] = useState<{
    question: string;
    before: AssistantStructuredAnswer;
    after: AssistantStructuredAnswer;
  } | null>(null);

  const canRecordOutcome = userRole === 'Admin' || userRole === 'Manager';
  const canModify = userRole !== 'Viewer';

  const loadData = async () => {
    setLoading(true);
    try {
      const [cRes, dRes] = await Promise.all([
        apiRequest<{ items: ConsequenceRecord[] }>('/api/consequences'),
        apiRequest<{ documents: EchoDocument[] }>('/api/documents'),
      ]);
      setItems(cRes.items);
      setDocs(dRes.documents);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [workspaceId]);

  const handleCreateDecision = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiRequest('/api/consequences', {
      method: 'POST',
      body: JSON.stringify({
        title: newTitle,
        project: newProject,
        department: newDept,
        description: newDesc,
      }),
    });
    setNewTitle('');
    setNewDesc('');
    setShowNewForm(false);
    await loadData();
  };

  const handleStageChange = async (id: string, lifecycleStage: ConsequenceStage) => {
    await apiRequest(`/api/consequences/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify({ lifecycleStage }),
    });
    await loadData();
  };

  const openOutcomeForm = (rec: ConsequenceRecord) => {
    setOutcomeTarget(rec);
    setResult(rec.outcome?.result || 'Mixed');
    setEvidenceType(rec.outcome?.evidenceType || 'correlation observed');
    setMeasurableResults(rec.outcome?.measurableResults || '');
    setAdvantages(rec.outcome?.advantages || '');
    setDisadvantages(rec.outcome?.disadvantages || '');
    setUnexpectedConsequences(rec.outcome?.unexpectedConsequences || '');
    setLessonsLearned(rec.outcome?.lessonsLearned || '');
    setSupportingDocIds(rec.outcome?.supportingDocIds || (rec.sourceDocId ? [rec.sourceDocId] : []));
    setOutcomeError(null);
  };

  const handleSaveOutcome = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!outcomeTarget) return;
    setSavingOutcome(true);
    setOutcomeError(null);
    try {
      const res = await apiRequest<{ item: ConsequenceRecord }>(
        `/api/consequences/${encodeURIComponent(outcomeTarget.id)}/outcome`,
        {
          method: 'POST',
          body: JSON.stringify({
            result,
            evidenceType,
            measurableResults,
            advantages,
            disadvantages,
            unexpectedConsequences,
            lessonsLearned,
            supportingDocIds,
            preserveLesson,
          }),
        }
      );
      setOutcomeTarget(null);
      await loadData();
      // Immediately offer the "See the effect" demo modal on the saved record
      openSeeEffect(res.item);
    } catch (err) {
      setOutcomeError(err instanceof Error ? err.message : 'Failed to save outcome.');
    } finally {
      setSavingOutcome(false);
    }
  };

  const openSeeEffect = (rec: ConsequenceRecord) => {
    const defaultQ =
      rec.project === 'Project Delta' || rec.title.toLowerCase().includes('testing')
        ? 'Should we implement 100% automated browser E2E testing in Project Beta?'
        : `Based on past outcomes, what should we do regarding ${rec.title} in ${rec.project}?`;
    setEffectTarget(rec);
    setEffectQuestion(defaultQ);
    setEffectData(null);
    setEffectError(null);
    runSeeEffect(rec.id, defaultQ);
  };

  const runSeeEffect = async (id: string, q: string) => {
    setEffectLoading(true);
    setEffectError(null);
    try {
      const res = await apiRequest<{
        question: string;
        before: AssistantStructuredAnswer;
        after: AssistantStructuredAnswer;
      }>(`/api/consequences/${encodeURIComponent(id)}/see-effect`, {
        method: 'POST',
        body: JSON.stringify({ question: q }),
      });
      setEffectData(res);
    } catch (err) {
      setEffectError(err instanceof Error ? err.message : 'Failed to compare before/after effect.');
    } finally {
      setEffectLoading(false);
    }
  };

  const outcomeRecords = items.filter((i) => Boolean(i.outcome));
  const stats = {
    total: items.length,
    withOutcomes: outcomeRecords.length,
    success: outcomeRecords.filter((i) => i.outcome?.result === 'Success').length,
    mixed: outcomeRecords.filter((i) => i.outcome?.result === 'Mixed').length,
    failure: outcomeRecords.filter((i) => i.outcome?.result === 'Failure').length,
    lessons: items.filter((i) => i.lifecycleStage === 'Lesson Preserved').length,
  };

  const filtered = stageFilter === 'All' ? items : items.filter((i) => i.lifecycleStage === stageFilter);

  return (
    <div className="space-y-6">
      {/* Header + Action */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-lg font-semibold text-slate-100">
            Consequence Memory Engine
          </h2>
          <p className="text-xs text-slate-400">
            Track decisions from proposal to user-confirmed outcomes. Recorded outcomes are embedded into organizational memory so future AI answers learn from real consequences without retraining.
          </p>
        </div>
        {canModify && (
          <button
            type="button"
            onClick={() => setShowNewForm((v) => !v)}
            className="inline-flex items-center gap-2 rounded-lg bg-violet-600 px-4 py-2 text-xs font-semibold text-white hover:bg-violet-500 transition-colors cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            Log New Decision
          </button>
        )}
      </div>

      {/* Live Consequence Stats */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <div className="rounded-xl border border-slate-800 bg-[#0E1322] p-3.5">
          <p className="text-xs text-slate-400">Tracked Decisions</p>
          <p className="mt-1 font-mono-tabular text-xl font-semibold text-slate-100">{stats.total}</p>
        </div>
        <div className="rounded-xl border border-slate-800 bg-[#0E1322] p-3.5">
          <p className="text-xs text-slate-400">Outcomes Confirmed</p>
          <p className="mt-1 font-mono-tabular text-xl font-semibold text-cyan-400">{stats.withOutcomes}</p>
        </div>
        <div className="rounded-xl border border-slate-800 bg-[#0E1322] p-3.5">
          <p className="text-xs text-slate-400">Success</p>
          <p className="mt-1 font-mono-tabular text-xl font-semibold text-emerald-400">{stats.success}</p>
        </div>
        <div className="rounded-xl border border-slate-800 bg-[#0E1322] p-3.5">
          <p className="text-xs text-slate-400">Mixed</p>
          <p className="mt-1 font-mono-tabular text-xl font-semibold text-amber-400">{stats.mixed}</p>
        </div>
        <div className="rounded-xl border border-slate-800 bg-[#0E1322] p-3.5">
          <p className="text-xs text-slate-400">Failure</p>
          <p className="mt-1 font-mono-tabular text-xl font-semibold text-red-400">{stats.failure}</p>
        </div>
        <div className="rounded-xl border border-slate-800 bg-[#0E1322] p-3.5">
          <p className="text-xs text-slate-400">Lessons Preserved</p>
          <p className="mt-1 font-mono-tabular text-xl font-semibold text-violet-300">{stats.lessons}</p>
        </div>
      </div>

      {/* Create Decision Form */}
      {showNewForm && (
        <form
          onSubmit={handleCreateDecision}
          className="rounded-xl border border-violet-500/40 bg-[#0E1322] p-5 space-y-3"
        >
          <h3 className="text-sm font-semibold text-slate-100">Log New Organizational Decision</h3>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <input
              type="text"
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder="Decision title..."
              className="rounded-lg border border-slate-700 bg-[#080B14] px-3 py-2 text-xs text-slate-100"
              required
            />
            <input
              type="text"
              value={newProject}
              onChange={(e) => setNewProject(e.target.value)}
              placeholder="Project..."
              className="rounded-lg border border-slate-700 bg-[#080B14] px-3 py-2 text-xs text-slate-100"
              required
            />
            <input
              type="text"
              value={newDept}
              onChange={(e) => setNewDept(e.target.value)}
              placeholder="Department..."
              className="rounded-lg border border-slate-700 bg-[#080B14] px-3 py-2 text-xs text-slate-100"
              required
            />
          </div>
          <textarea
            rows={2}
            value={newDesc}
            onChange={(e) => setNewDesc(e.target.value)}
            placeholder="Describe the decision context and expected impact..."
            className="w-full rounded-lg border border-slate-700 bg-[#080B14] px-3 py-2 text-xs text-slate-100"
            required
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowNewForm(false)}
              className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs text-slate-300 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-lg bg-violet-600 px-4 py-1.5 text-xs font-medium text-white hover:bg-violet-500 cursor-pointer"
            >
              Save Decision
            </button>
          </div>
        </form>
      )}

      {/* Lifecycle Stage Filter */}
      <div className="flex flex-wrap items-center gap-1 rounded-lg border border-slate-800 bg-[#0E1322] p-1 w-fit">
        <button
          type="button"
          onClick={() => setStageFilter('All')}
          className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
            stageFilter === 'All' ? 'bg-violet-600 text-white' : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          All ({items.length})
        </button>
        {STAGES.map((st) => (
          <button
            key={st}
            type="button"
            onClick={() => setStageFilter(st)}
            className={`rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
              stageFilter === st ? 'bg-violet-600 text-white' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            {st}
          </button>
        ))}
      </div>

      {/* Decision & Consequence Cards */}
      {loading ? (
        <div className="space-y-4">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="h-40 animate-pulse rounded-xl border border-slate-800 bg-[#0E1322]" />
          ))}
        </div>
      ) : (
        <div className="space-y-4">
          {filtered.map((rec) => (
            <div
              key={rec.id}
              className="rounded-xl border border-slate-800 bg-[#0E1322] p-6 space-y-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-slate-400">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium text-cyan-300">{rec.project}</span>
                  <span aria-hidden="true">·</span>
                  <span>{rec.department}</span>
                  <span aria-hidden="true">·</span>
                  <span>{rec.decisionType}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono-tabular">{rec.proposedDate}</span>
                  {rec.isSimulatedDemo && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono-tabular text-amber-300">SIMULATED SAMPLE DATA</span>
                    </>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <span className="text-slate-300 font-medium">Stage:</span>
                  {canModify ? (
                    <select
                      value={rec.lifecycleStage}
                      onChange={(e) => handleStageChange(rec.id, e.target.value as ConsequenceStage)}
                      className="rounded-md border border-slate-700 bg-[#080B14] px-2.5 py-1 text-xs text-slate-100"
                    >
                      {STAGES.map((st) => (
                        <option key={st} value={st}>
                          {st}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <span className="text-violet-300 font-medium">{rec.lifecycleStage}</span>
                  )}
                </div>
              </div>

              <div>
                <h3 className="text-base font-semibold text-slate-100">{rec.title}</h3>
                <p className="mt-1 text-xs text-slate-300 leading-relaxed">{rec.description}</p>
              </div>

              {rec.outcome ? (
                <div className="rounded-xl border border-slate-800 bg-[#080B14]/80 p-4 space-y-3 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span
                      className={`font-semibold ${
                        rec.outcome.result === 'Success'
                          ? 'text-emerald-400'
                          : rec.outcome.result === 'Mixed'
                          ? 'text-amber-400'
                          : rec.outcome.result === 'Failure'
                          ? 'text-red-400'
                          : 'text-slate-300'
                      }`}
                    >
                      User-Confirmed Outcome: {rec.outcome.result}
                    </span>
                    <span className="text-slate-400">
                      Evidence: <strong className="text-slate-200">{rec.outcome.evidenceType}</strong> · Confirmed by {rec.outcome.confirmedBy}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div>
                      <p className="text-slate-400 font-medium">Measurable Results</p>
                      <p className="mt-0.5 text-slate-200">{rec.outcome.measurableResults}</p>
                    </div>
                    <div>
                      <p className="text-violet-300 font-medium">Lesson Preserved</p>
                      <p className="mt-0.5 text-slate-200">{rec.outcome.lessonsLearned}</p>
                    </div>
                    {rec.outcome.advantages && (
                      <div>
                        <p className="text-emerald-300 font-medium">Advantages</p>
                        <p className="mt-0.5 text-slate-300">{rec.outcome.advantages}</p>
                      </div>
                    )}
                    {rec.outcome.disadvantages && (
                      <div>
                        <p className="text-amber-300 font-medium">Disadvantages & Unexpected Effects</p>
                        <p className="mt-0.5 text-slate-300">
                          {rec.outcome.disadvantages}
                          {rec.outcome.unexpectedConsequences
                            ? ` · Unexpected: ${rec.outcome.unexpectedConsequences}`
                            : ''}
                        </p>
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                <div className="rounded-lg border border-dashed border-slate-800 px-4 py-3 text-xs text-slate-400">
                  No user-confirmed outcome recorded yet. Record an outcome once implemented to feed Consequence Memory.
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1 text-xs">
                <span className="text-slate-400">Owner / Role: {rec.ownerRole}</span>
                <div className="flex flex-wrap items-center gap-2">
                  {rec.sourceDocId && (
                    <button
                      type="button"
                      onClick={() => onOpenCitation(rec.sourceDocId!, rec.sourceChunkIds?.[0])}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 font-medium text-slate-200 hover:border-cyan-500/50 cursor-pointer"
                    >
                      <Eye className="h-3.5 w-3.5" />
                      Source Record
                    </button>
                  )}

                  {canRecordOutcome && (
                    <button
                      type="button"
                      onClick={() => openOutcomeForm(rec)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-violet-500/40 bg-violet-600/20 px-3 py-1.5 font-medium text-violet-200 hover:bg-violet-600/30 cursor-pointer"
                    >
                      <BookOpen className="h-3.5 w-3.5" />
                      {rec.outcome ? 'Update Confirmed Outcome' : 'Record Outcome'}
                    </button>
                  )}

                  {rec.outcome && (
                    <button
                      type="button"
                      onClick={() => openSeeEffect(rec)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-600 px-3.5 py-1.5 font-semibold text-white hover:bg-cyan-500 transition-colors cursor-pointer"
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      See the Effect (Before vs After)
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Record User-Confirmed Outcome Modal */}
      {outcomeTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-slate-800 bg-[#0E1322] shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 px-6 py-4">
              <div>
                <h3 className="text-base font-semibold text-slate-100">
                  Record User-Confirmed Outcome
                </h3>
                <p className="text-xs text-slate-400">{outcomeTarget.title}</p>
              </div>
              <button
                type="button"
                onClick={() => setOutcomeTarget(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveOutcome} className="flex-1 overflow-y-auto p-6 space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-300 mb-1">Outcome Result</label>
                  <select
                    value={result}
                    onChange={(e) => setResult(e.target.value as typeof result)}
                    className="w-full rounded-lg border border-slate-700 bg-[#080B14] px-3 py-2 text-slate-100"
                  >
                    <option value="Success">Success</option>
                    <option value="Mixed">Mixed</option>
                    <option value="Failure">Failure</option>
                    <option value="Unknown">Unknown</option>
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-300 mb-1">
                    Evidence Type (Causation Guardrail)
                  </label>
                  <select
                    value={evidenceType}
                    onChange={(e) => setEvidenceType(e.target.value as typeof evidenceType)}
                    className="w-full rounded-lg border border-slate-700 bg-[#080B14] px-3 py-2 text-slate-100"
                  >
                    <option value="correlation observed">Correlation observed</option>
                    <option value="causation believed">Causation believed</option>
                    <option value="unknown">Unknown</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-medium text-slate-300 mb-1">
                  Measurable Results *
                </label>
                <textarea
                  rows={2}
                  value={measurableResults}
                  onChange={(e) => setMeasurableResults(e.target.value)}
                  placeholder="e.g., Regression time cut by 52%, but CI maintenance grew +34%..."
                  className="w-full rounded-lg border border-slate-700 bg-[#080B14] px-3 py-2 text-slate-100"
                  required
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-300 mb-1">Advantages</label>
                  <textarea
                    rows={2}
                    value={advantages}
                    onChange={(e) => setAdvantages(e.target.value)}
                    className="w-full rounded-lg border border-slate-700 bg-[#080B14] px-3 py-2 text-slate-100"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-300 mb-1">Disadvantages</label>
                  <textarea
                    rows={2}
                    value={disadvantages}
                    onChange={(e) => setDisadvantages(e.target.value)}
                    className="w-full rounded-lg border border-slate-700 bg-[#080B14] px-3 py-2 text-slate-100"
                  />
                </div>
              </div>

              <div>
                <label className="block font-medium text-slate-300 mb-1">
                  Unexpected Consequences
                </label>
                <input
                  type="text"
                  value={unexpectedConsequences}
                  onChange={(e) => setUnexpectedConsequences(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-[#080B14] px-3 py-2 text-slate-100"
                />
              </div>

              <div>
                <label className="block font-medium text-slate-300 mb-1">
                  Lessons Learned (Embedded into RAG Memory) *
                </label>
                <textarea
                  rows={2}
                  value={lessonsLearned}
                  onChange={(e) => setLessonsLearned(e.target.value)}
                  placeholder="Key takeaway for future projects..."
                  className="w-full rounded-lg border border-slate-700 bg-[#080B14] px-3 py-2 text-slate-100"
                  required
                />
              </div>

              {docs.length > 0 && (
                <div>
                  <label className="block font-medium text-slate-300 mb-1">
                    Supporting Documents
                  </label>
                  <div className="max-h-24 overflow-y-auto rounded-lg border border-slate-800 bg-[#080B14] p-2 space-y-1">
                    {docs.map((d) => (
                      <label key={d.id} className="flex items-center gap-2 text-slate-300 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={supportingDocIds.includes(d.id)}
                          onChange={(e) =>
                            setSupportingDocIds((prev) =>
                              e.target.checked ? [...prev, d.id] : prev.filter((x) => x !== d.id)
                            )
                          }
                        />
                        <span className="truncate">{d.title}</span>
                      </label>
                    ))}
                  </div>
                </div>
              )}

              <label className="flex items-center gap-2 text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={preserveLesson}
                  onChange={(e) => setPreserveLesson(e.target.checked)}
                />
                Advance lifecycle directly to “Lesson Preserved”
              </label>

              {outcomeError && (
                <div className="rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-red-300">
                  {outcomeError}
                </div>
              )}

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setOutcomeTarget(null)}
                  className="rounded-lg border border-slate-700 px-4 py-2 text-slate-300 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingOutcome}
                  className="rounded-lg bg-violet-600 px-4 py-2 font-semibold text-white hover:bg-violet-500 disabled:opacity-50 cursor-pointer"
                >
                  {savingOutcome ? 'Embedding Outcome...' : 'Confirm & Embed Outcome'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* See the Effect: Before vs After Modal */}
      {effectTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="flex max-h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-xl border border-slate-800 bg-[#0E1322] shadow-2xl">
            <div className="flex items-start justify-between gap-4 border-b border-slate-800 px-6 py-4">
              <div>
                <div className="flex items-center gap-2 text-xs text-cyan-300 font-medium">
                  <GitMerge className="h-4 w-4" />
                  <span>Consequence Memory Effect — Live Before vs After Comparison</span>
                </div>
                <h3 className="mt-1 text-base font-semibold text-slate-100">
                  How recording “{effectTarget.title}” evolves Echo’s future guidance
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setEffectTarget(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-5">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  runSeeEffect(effectTarget.id, effectQuestion);
                }}
                className="flex flex-wrap gap-2"
              >
                <input
                  type="text"
                  value={effectQuestion}
                  onChange={(e) => setEffectQuestion(e.target.value)}
                  className="flex-1 min-w-[260px] rounded-lg border border-slate-700 bg-[#080B14] px-3.5 py-2 text-sm text-slate-100"
                />
                <button
                  type="submit"
                  disabled={effectLoading}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-600 px-4 py-2 text-xs font-semibold text-white hover:bg-cyan-500 disabled:opacity-50 cursor-pointer"
                >
                  Re-run Comparison
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </form>

              {effectLoading && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="h-64 animate-pulse rounded-xl bg-slate-900" />
                  <div className="h-64 animate-pulse rounded-xl bg-slate-900" />
                </div>
              )}

              {effectError && (
                <div className="rounded-lg border border-red-500/30 bg-red-500/10 p-4 text-xs text-red-300">
                  {effectError}
                </div>
              )}

              {!effectLoading && effectData && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-5 items-stretch">
                  {/* BEFORE */}
                  <div className="rounded-xl border border-slate-800 bg-[#080B14]/80 p-5 flex flex-col justify-between space-y-4">
                    <div className="space-y-3">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-slate-400">
                          BEFORE Outcome Recorded
                        </span>
                        <span className="font-mono-tabular text-slate-500">
                          Evidence: {effectData.before.evidenceLevel}
                        </span>
                      </div>
                      <p className="text-sm text-slate-200 leading-relaxed">
                        {effectData.before.answer}
                      </p>
                      <div className="rounded-lg border border-slate-800 bg-[#0E1322] p-3 text-xs">
                        <p className="font-medium text-slate-400">Recommendation Without Outcome</p>
                        <p className="mt-1 text-slate-300 leading-relaxed">
                          {effectData.before.recommendation}
                        </p>
                      </div>
                    </div>
                    <CitationChips
                      citations={effectData.before.citations}
                      onOpenCitation={(docId, chunkId) => {
                        setEffectTarget(null);
                        onOpenCitation(docId, chunkId);
                      }}
                    />
                  </div>

                  {/* AFTER */}
                  <div className="rounded-xl border border-cyan-500/50 bg-cyan-950/15 p-5 flex flex-col justify-between space-y-4">
                    <div className="space-y-3">
                      <div className="flex items-center justify-between text-xs">
                        <span className="inline-flex items-center gap-1.5 font-semibold text-cyan-300">
                          <CheckCircle2 className="h-4 w-4" />
                          AFTER Outcome Embedded
                        </span>
                        <span className="font-mono-tabular text-cyan-200">
                          Evidence: {effectData.after.evidenceLevel}
                        </span>
                      </div>
                      <p className="text-sm text-slate-100 leading-relaxed">
                        {effectData.after.answer}
                      </p>

                      {effectData.after.userConfirmedOutcomes.length > 0 && (
                        <div className="rounded-lg border border-emerald-500/30 bg-emerald-950/20 p-3 text-xs">
                          <p className="font-semibold text-emerald-300">
                            New Outcome Retrieved from Consequence Memory
                          </p>
                          <ul className="mt-1 list-disc pl-4 space-y-1 text-slate-200">
                            {effectData.after.userConfirmedOutcomes.map((o, i) => (
                              <li key={i}>{o}</li>
                            ))}
                          </ul>
                        </div>
                      )}

                      <div className="rounded-lg border border-cyan-500/30 bg-[#0E1322] p-3 text-xs">
                        <p className="font-semibold text-cyan-300">Evolved Recommendation</p>
                        <p className="mt-1 text-slate-100 leading-relaxed">
                          {effectData.after.recommendation}
                        </p>
                      </div>
                    </div>
                    <CitationChips
                      citations={effectData.after.citations}
                      onOpenCitation={(docId, chunkId) => {
                        setEffectTarget(null);
                        onOpenCitation(docId, chunkId);
                      }}
                    />
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
