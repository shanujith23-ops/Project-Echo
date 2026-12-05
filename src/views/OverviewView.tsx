import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Compass,
  Database,
  FileSearch,
  GitBranch,
  Lightbulb,
  Sparkles,
  X,
} from 'lucide-react';
import { apiRequest } from '../lib/api';
import { CitationChips } from '../components/CitationChips';
import type {
  ProactiveDiscoveryResult,
  UnifiedInsightReport,
} from '../types';

export type NavSection =
  | 'overview'
  | 'assistant'
  | 'library'
  | 'unmade'
  | 'resurrection'
  | 'regret'
  | 'consequence'
  | 'graph'
  | 'analytics'
  | 'evaluation'
  | 'adaption'
  | 'settings';

interface OverviewViewProps {
  workspaceId: string;
  onNavigate: (section: NavSection) => void;
  onOpenCitation: (docId: string, chunkId?: string) => void;
  onLoadDemo: () => Promise<void>;
  demoLoading: boolean;
}

interface OverviewResponse {
  metrics: {
    documentsCount: number;
    chunksCount: number;
    unmadePendingCount: number;
    flaggedResurrectionsCount: number;
    consequencesCount: number;
    outcomesRecordedCount: number;
    openConflictsCount: number;
  };
  insights: UnifiedInsightReport[];
  discoveries: ProactiveDiscoveryResult[];
  projects: string[];
}

export const OverviewView: React.FC<OverviewViewProps> = ({
  workspaceId,
  onNavigate,
  onOpenCitation,
  onLoadDemo,
  demoLoading,
}) => {
  const [data, setData] = useState<OverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showOnboarding, setShowOnboarding] = useState(true);

  // Proactive Forgotten Knowledge Discovery form
  const [currentProject, setCurrentProject] = useState('Project Beta');
  const [currentIssue, setCurrentIssue] = useState(
    'Staging load tests on our low-cost single-region architecture show database connection exhaustion, worker thread starvation, and 504 gateway timeouts during partner webhook bursts.'
  );
  const [discovering, setDiscovering] = useState(false);
  const [discoveryError, setDiscoveryError] = useState<string | null>(null);
  const [activeDiscovery, setActiveDiscovery] = useState<ProactiveDiscoveryResult | null>(null);

  // Selected Unified Insight Report drawer/modal
  const [selectedInsight, setSelectedInsight] = useState<UnifiedInsightReport | null>(null);

  const loadOverview = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<OverviewResponse>('/api/overview');
      setData(res);
      if (res.discoveries.length > 0 && !activeDiscovery) {
        setActiveDiscovery(res.discoveries[0]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load overview.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setActiveDiscovery(null);
    setSelectedInsight(null);
    loadOverview();
  }, [workspaceId]);

  const handleDiscover = async (e: React.FormEvent) => {
    e.preventDefault();
    setDiscovering(true);
    setDiscoveryError(null);
    try {
      const res = await apiRequest<{ discovery: ProactiveDiscoveryResult }>('/api/discovery/check', {
        method: 'POST',
        body: JSON.stringify({
          project: currentProject,
          issue: currentIssue,
        }),
      });
      setActiveDiscovery(res.discovery);
      await loadOverview();
    } catch (err) {
      setDiscoveryError(err instanceof Error ? err.message : 'Discovery failed.');
    } finally {
      setDiscovering(false);
    }
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-2 lg:grid-cols-6 gap-4">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="h-24 animate-pulse rounded-xl border border-slate-800 bg-[#0E1322]" />
          ))}
        </div>
        <div className="h-64 animate-pulse rounded-xl border border-slate-800 bg-[#0E1322]" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-6 text-sm text-red-300">
        {error}
      </div>
    );
  }

  const m = data?.metrics;

  return (
    <div className="space-y-8">
      {/* First-Run 3-Step Onboarding */}
      {showOnboarding && (
        <div className="rounded-xl border border-slate-800 bg-[#0E1322] p-5">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="font-display text-sm font-semibold text-slate-100">
                Quick Start Guide — 3 Steps to Organizational Memory
              </h2>
              <p className="mt-0.5 text-xs text-slate-400">
                Follow these steps to evaluate Project Echo end-to-end.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowOnboarding(false)}
              className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-slate-200 transition-colors"
              aria-label="Dismiss quick start"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="mt-4 grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="flex flex-col justify-between rounded-lg border border-slate-800/90 bg-[#080B14]/70 p-4">
              <div>
                <p className="text-xs font-medium text-cyan-400">01. Load or Ingest Memory</p>
                <p className="mt-1 text-xs text-slate-300">
                  {m && m.documentsCount > 0
                    ? `${m.documentsCount} documents (${m.chunksCount} chunks) indexed in this workspace.`
                    : 'Load the simulated Nexora Technologies workspace or upload PDF/DOCX/TXT records.'}
                </p>
              </div>
              <div className="mt-3 flex gap-2">
                {m && m.documentsCount === 0 ? (
                  <button
                    type="button"
                    disabled={demoLoading}
                    onClick={onLoadDemo}
                    className="rounded-md bg-violet-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-violet-500 transition-colors"
                  >
                    {demoLoading ? 'Loading...' : 'Load Demo Workspace'}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => onNavigate('library')}
                    className="text-xs font-medium text-violet-300 hover:text-violet-200 inline-flex items-center gap-1"
                  >
                    Open Knowledge Library <ArrowRight className="h-3 w-3" />
                  </button>
                )}
              </div>
            </div>

            <div className="flex flex-col justify-between rounded-lg border border-slate-800/90 bg-[#080B14]/70 p-4">
              <div>
                <p className="text-xs font-medium text-cyan-400">02. Ask Grounded Questions</p>
                <p className="mt-1 text-xs text-slate-300">
                  Query historical decisions, constraints, and confirmed outcomes with clickable page citations.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('assistant')}
                className="mt-3 text-left text-xs font-medium text-violet-300 hover:text-violet-200 inline-flex items-center gap-1"
              >
                Open AI Assistant <ArrowRight className="h-3 w-3" />
              </button>
            </div>

            <div className="flex flex-col justify-between rounded-lg border border-slate-800/90 bg-[#080B14]/70 p-4">
              <div>
                <p className="text-xs font-medium text-cyan-400">03. Explore Intelligence Modules</p>
                <p className="mt-1 text-xs text-slate-300">
                  Inspect Unmade Decisions, Resurrections, Regret Risks, and Consequence Memory before/after shifts.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('consequence')}
                className="mt-3 text-left text-xs font-medium text-violet-300 hover:text-violet-200 inline-flex items-center gap-1"
              >
                Open Consequence Memory <ArrowRight className="h-3 w-3" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Live Workspace KPIs */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
        <div className="rounded-xl border border-slate-800 bg-[#0E1322] p-4">
          <p className="text-xs text-slate-400">Documents</p>
          <p className="mt-1.5 font-mono-tabular text-2xl font-semibold text-slate-100">
            {m?.documentsCount ?? 0}
          </p>
        </div>
        <div className="rounded-xl border border-slate-800 bg-[#0E1322] p-4">
          <p className="text-xs text-slate-400">Semantic Chunks</p>
          <p className="mt-1.5 font-mono-tabular text-2xl font-semibold text-slate-100">
            {m?.chunksCount ?? 0}
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('unmade')}
          className="text-left rounded-xl border border-slate-800 bg-[#0E1322] p-4 hover:border-amber-500/40 transition-colors cursor-pointer"
        >
          <p className="text-xs text-slate-400">Pending Decisions</p>
          <p className="mt-1.5 font-mono-tabular text-2xl font-semibold text-amber-400">
            {m?.unmadePendingCount ?? 0}
          </p>
        </button>
        <button
          type="button"
          onClick={() => onNavigate('resurrection')}
          className="text-left rounded-xl border border-slate-800 bg-[#0E1322] p-4 hover:border-cyan-500/40 transition-colors cursor-pointer"
        >
          <p className="text-xs text-slate-400">Resurrections Flagged</p>
          <p className="mt-1.5 font-mono-tabular text-2xl font-semibold text-cyan-400">
            {m?.flaggedResurrectionsCount ?? 0}
          </p>
        </button>
        <button
          type="button"
          onClick={() => onNavigate('consequence')}
          className="text-left rounded-xl border border-slate-800 bg-[#0E1322] p-4 hover:border-violet-500/40 transition-colors cursor-pointer"
        >
          <p className="text-xs text-slate-400">Confirmed Outcomes</p>
          <p className="mt-1.5 font-mono-tabular text-2xl font-semibold text-violet-300">
            {m?.outcomesRecordedCount ?? 0}
          </p>
        </button>
        <button
          type="button"
          onClick={() => onNavigate('library')}
          className="text-left rounded-xl border border-slate-800 bg-[#0E1322] p-4 hover:border-red-500/40 transition-colors cursor-pointer"
        >
          <p className="text-xs text-slate-400">Open Conflicts</p>
          <p className="mt-1.5 font-mono-tabular text-2xl font-semibold text-red-400">
            {m?.openConflictsCount ?? 0}
          </p>
        </button>
      </div>

      {/* Main Split: Proactive Forgotten Knowledge Discovery + Cross-Module Intelligence Feed */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Proactive Discovery Box (5 cols) */}
        <div className="lg:col-span-5 rounded-xl border border-slate-800 bg-[#0E1322] p-6">
          <div className="flex items-center gap-2.5">
            <Compass className="h-5 w-5 text-cyan-400" />
            <h2 className="font-display text-base font-semibold text-slate-100">
              Proactive Forgotten Knowledge Discovery
            </h2>
          </div>
          <p className="mt-1.5 text-xs leading-relaxed text-slate-400">
            Describe a current technical or operational issue. Echo searches historical records
            from <span className="text-slate-200 font-medium">other projects</span> to surface
            forgotten fixes and past outcomes.
          </p>

          <form onSubmit={handleDiscover} className="mt-4 space-y-3">
            <div>
              <label htmlFor="issue-project" className="block text-xs font-medium text-slate-300 mb-1">
                Current Project
              </label>
              <input
                id="issue-project"
                type="text"
                value={currentProject}
                onChange={(e) => setCurrentProject(e.target.value)}
                placeholder="e.g., Project Beta"
                className="w-full rounded-lg border border-slate-700 bg-[#080B14] px-3 py-2 text-sm text-slate-100 focus:border-cyan-500 focus:outline-none"
                required
              />
            </div>

            <div>
              <label htmlFor="issue-description" className="block text-xs font-medium text-slate-300 mb-1">
                Current Issue or Technical Challenge
              </label>
              <textarea
                id="issue-description"
                rows={4}
                value={currentIssue}
                onChange={(e) => setCurrentIssue(e.target.value)}
                placeholder="Describe the bottleneck, failure pattern, or architecture challenge..."
                className="w-full rounded-lg border border-slate-700 bg-[#080B14] px-3 py-2 text-sm text-slate-100 focus:border-cyan-500 focus:outline-none"
                required
              />
            </div>

            {discoveryError && (
              <div className="rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-300">
                {discoveryError}
              </div>
            )}

            <button
              type="submit"
              disabled={discovering || (m?.chunksCount ?? 0) === 0}
              className="w-full flex items-center justify-center gap-2 rounded-lg bg-cyan-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-cyan-500 disabled:opacity-50 transition-colors cursor-pointer"
            >
              <Sparkles className="h-4 w-4" />
              {discovering ? 'Searching Cross-Project Memory...' : 'Find Forgotten Knowledge'}
            </button>
          </form>

          {/* Discovery Results */}
          {activeDiscovery && (
            <div className="mt-6 space-y-4 border-t border-slate-800 pt-5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-cyan-300">
                  You may have forgotten this ({activeDiscovery.matches.length})
                </span>
                <span className="font-mono-tabular text-slate-500">
                  Excluded: {activeDiscovery.currentProject}
                </span>
              </div>

              {activeDiscovery.matches.length === 0 ? (
                <p className="text-xs text-slate-400">
                  No relevant cross-project historical matches were found in other projects.
                </p>
              ) : (
                activeDiscovery.matches.map((match, idx) => (
                  <div
                    key={idx}
                    className="rounded-lg border border-slate-800 bg-[#080B14]/80 p-4 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2 text-xs text-slate-400">
                      <span className="font-medium text-cyan-300">{match.historicalProject}</span>
                      <span>Historical Match</span>
                    </div>
                    <h3 className="text-sm font-semibold text-slate-100">{match.title}</h3>
                    <p className="text-xs text-slate-300 leading-relaxed">
                      <span className="text-slate-400 font-medium">Why relevant:</span>{' '}
                      {match.relevanceReason}
                    </p>
                    <p className="text-xs text-slate-300 leading-relaxed">
                      <span className="text-slate-400 font-medium">What was done then:</span>{' '}
                      {match.whatWasDoneThen}
                    </p>
                    <p className="text-xs text-emerald-300 leading-relaxed">
                      <span className="text-slate-400 font-medium">Outcome:</span>{' '}
                      {match.outcomeIfRecorded}
                    </p>
                    <CitationChips citations={match.citations} onOpenCitation={onOpenCitation} />
                  </div>
                ))
              )}
            </div>
          )}
        </div>

        {/* Cross-Module Unified Intelligence Feed (7 cols) */}
        <div className="lg:col-span-7 rounded-xl border border-slate-800 bg-[#0E1322] p-6">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-2.5">
              <Lightbulb className="h-5 w-5 text-violet-400" />
              <h2 className="font-display text-base font-semibold text-slate-100">
                Cross-Module Intelligence Feed
              </h2>
            </div>
            <span className="font-mono-tabular text-xs text-slate-400">
              {data?.insights.length || 0} reports
            </span>
          </div>

          {(!data?.insights || data.insights.length === 0) ? (
            <div className="mt-6 rounded-lg border border-dashed border-slate-800 p-8 text-center">
              <Database className="mx-auto h-8 w-8 text-slate-600" />
              <p className="mt-3 text-sm font-medium text-slate-300">
                No intelligence reports generated yet
              </p>
              <p className="mt-1 text-xs text-slate-400">
                Load the Nexora Technologies Demo Workspace or upload a document in Knowledge Library to trigger automated cross-module synthesis.
              </p>
              <div className="mt-4 flex justify-center gap-3">
                <button
                  type="button"
                  disabled={demoLoading}
                  onClick={onLoadDemo}
                  className="rounded-lg bg-violet-600 px-4 py-2 text-xs font-medium text-white hover:bg-violet-500 transition-colors"
                >
                  {demoLoading ? 'Loading Demo...' : 'Load Nexora Demo'}
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('library')}
                  className="rounded-lg border border-slate-700 bg-slate-900 px-4 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800 transition-colors"
                >
                  Upload Document
                </button>
              </div>
            </div>
          ) : (
            <div className="mt-5 divide-y divide-slate-800/80">
              {data.insights.map((ins) => (
                <div key={ins.id} className="py-4 first:pt-0 last:pb-0">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                    <span className="font-medium text-violet-300">{ins.project}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono-tabular">{ins.createdAt.slice(0, 10)}</span>
                    <span aria-hidden="true">·</span>
                    <span>Confidence: {ins.confidence}</span>
                    {ins.isSimulatedDemo && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono-tabular text-amber-300">SIMULATED SAMPLE DATA</span>
                      </>
                    )}
                  </div>

                  <h3 className="mt-1.5 text-sm font-semibold text-slate-100">
                    {ins.triggerTitle}
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-slate-300">
                    {ins.currentSituation}
                  </p>

                  <div className="mt-2.5 flex flex-wrap items-center gap-4 text-xs text-slate-400">
                    {ins.historicalConnections.length > 0 && (
                      <span className="inline-flex items-center gap-1 text-cyan-300">
                        <GitBranch className="h-3.5 w-3.5" />
                        {ins.historicalConnections.length} historical match(es)
                      </span>
                    )}
                    {ins.potentialRisks.length > 0 && (
                      <span className="inline-flex items-center gap-1 text-amber-300">
                        <AlertTriangle className="h-3.5 w-3.5" />
                        {ins.potentialRisks.length} risk warning(s)
                      </span>
                    )}
                    {ins.recoveredOpportunities.length > 0 && (
                      <span className="inline-flex items-center gap-1 text-emerald-300">
                        <FileSearch className="h-3.5 w-3.5" />
                        {ins.recoveredOpportunities.length} recovered idea(s)
                      </span>
                    )}
                  </div>

                  <div className="mt-3 flex items-center justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => setSelectedInsight(ins)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-violet-500/50 hover:text-white transition-colors cursor-pointer"
                    >
                      View Unified Insight Report
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Unified Insight Report Modal */}
      {selectedInsight && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Unified Insight Report"
        >
          <div className="flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-xl border border-slate-800 bg-[#0E1322] shadow-2xl">
            <div className="flex items-start justify-between gap-4 border-b border-slate-800 px-6 py-4">
              <div>
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                  <span className="text-violet-300 font-medium">{selectedInsight.project}</span>
                  <span aria-hidden="true">·</span>
                  <span>Unified Insight Report</span>
                  <span aria-hidden="true">·</span>
                  <span>Confidence: {selectedInsight.confidence}</span>
                </div>
                <h3 className="mt-1 text-lg font-semibold text-slate-100">
                  {selectedInsight.triggerTitle}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedInsight(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-5 text-sm">
              <div>
                <h4 className="text-xs font-semibold text-slate-400">Current Situation</h4>
                <p className="mt-1 text-slate-200 leading-relaxed">{selectedInsight.currentSituation}</p>
              </div>

              {selectedInsight.historicalConnections.length > 0 && (
                <div>
                  <h4 className="text-xs font-semibold text-cyan-400">Historical Connections</h4>
                  <ul className="mt-1.5 list-disc pl-5 space-y-1 text-slate-300 text-xs leading-relaxed">
                    {selectedInsight.historicalConnections.map((item, i) => (
                      <li key={i}>{item}</li>
                    ))}
                  </ul>
                </div>
              )}

              {selectedInsight.unresolvedDecisions.length > 0 && (
                <div>
                  <h4 className="text-xs font-semibold text-amber-400">Unresolved Decisions</h4>
                  <ul className="mt-1.5 list-disc pl-5 space-y-1 text-slate-300 text-xs leading-relaxed">
                    {selectedInsight.unresolvedDecisions.map((item, i) => (
                      <li key={i}>{item}</li>
                    ))}
                  </ul>
                </div>
              )}

              {selectedInsight.recoveredOpportunities.length > 0 && (
                <div>
                  <h4 className="text-xs font-semibold text-emerald-400">Recovered Opportunities</h4>
                  <ul className="mt-1.5 list-disc pl-5 space-y-1 text-slate-300 text-xs leading-relaxed">
                    {selectedInsight.recoveredOpportunities.map((item, i) => (
                      <li key={i}>{item}</li>
                    ))}
                  </ul>
                </div>
              )}

              {selectedInsight.potentialRisks.length > 0 && (
                <div>
                  <h4 className="text-xs font-semibold text-red-400">Potential Risks</h4>
                  <ul className="mt-1.5 list-disc pl-5 space-y-1 text-slate-300 text-xs leading-relaxed">
                    {selectedInsight.potentialRisks.map((item, i) => (
                      <li key={i}>{item}</li>
                    ))}
                  </ul>
                </div>
              )}

              {selectedInsight.previousOutcomes.length > 0 && (
                <div>
                  <h4 className="text-xs font-semibold text-violet-300">Previous Recorded Outcomes</h4>
                  <ul className="mt-1.5 list-disc pl-5 space-y-1 text-slate-300 text-xs leading-relaxed">
                    {selectedInsight.previousOutcomes.map((item, i) => (
                      <li key={i}>{item}</li>
                    ))}
                  </ul>
                </div>
              )}

              <div>
                <h4 className="text-xs font-semibold text-slate-300">Recommended Next Steps</h4>
                <ul className="mt-1.5 list-disc pl-5 space-y-1 text-slate-200 text-xs leading-relaxed">
                  {selectedInsight.recommendedNextSteps.map((step, i) => (
                    <li key={i}>{step}</li>
                  ))}
                </ul>
              </div>

              <div>
                <h4 className="text-xs font-semibold text-slate-400">Validated Sources</h4>
                <CitationChips
                  citations={selectedInsight.citations}
                  onOpenCitation={(docId, chunkId) => {
                    setSelectedInsight(null);
                    onOpenCitation(docId, chunkId);
                  }}
                />
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
