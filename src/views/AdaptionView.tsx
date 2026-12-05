import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  History,
  Info,
  Loader2,
  Play,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Sliders,
  Sparkles,
  ThumbsDown,
  ThumbsUp,
} from 'lucide-react';
import { apiRequest } from '../lib/api';
import type { NavSection } from './OverviewView';
import type {
  AdaptationHistoryEntry,
  AdaptationStrategyConfig,
  EvalRun,
  SystemStatus,
  UserRole,
} from '../types';

interface AdaptionViewProps {
  workspaceId: string;
  userRole: UserRole;
  systemStatus: SystemStatus | null;
  onOpenCitation: (docId: string) => void;
  onNavigate?: (section: NavSection) => void;
}

interface AdaptationStateResponse {
  configured: boolean;
  geminiModel: string;
  activeStrategy: AdaptationStrategyConfig;
  baselineStrategy: AdaptationStrategyConfig;
  latestEvaluation: EvalRun | null;
  evalRuns: EvalRun[];
  feedbackSummary: {
    totalRated: number;
    up: number;
    down: number;
    recentNegativeExamples: Array<{
      id: string;
      createdAt: string;
      snippet: string;
      evidenceLevel: string;
    }>;
  };
  history: AdaptationHistoryEntry[];
}

interface AnalyzeResponse {
  adapted: boolean;
  emptyEvaluation: boolean;
  message?: string;
  entry?: AdaptationHistoryEntry;
  state: AdaptationStateResponse;
}

function pct(val: number | undefined | null): string {
  if (typeof val !== 'number' || Number.isNaN(val)) return '—';
  return `${Math.round(val * 100)}%`;
}

function deltaLabel(before: number | undefined | null, after: number | undefined | null): string | null {
  if (typeof before !== 'number' || typeof after !== 'number') return null;
  const diff = Math.round((after - before) * 100);
  if (diff === 0) return '0%';
  return diff > 0 ? `+${diff}%` : `${diff}%`;
}

export const AdaptionView: React.FC<AdaptionViewProps> = ({
  workspaceId,
  systemStatus,
  onNavigate,
}) => {
  const [state, setState] = useState<AdaptationStateResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyAction, setBusyAction] = useState<'analyze' | 'baseline-analyze' | 'verify' | 'reset' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ kind: 'success' | 'info'; text: string } | null>(null);

  const loadState = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<AdaptationStateResponse>('/api/adaption/state');
      setState(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load AI Adaptation state.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setNotice(null);
    loadState();
  }, [workspaceId]);

  const handleAnalyzeAndAdapt = async (runBaselineIfEmpty: boolean) => {
    setBusyAction(runBaselineIfEmpty ? 'baseline-analyze' : 'analyze');
    setError(null);
    setNotice(null);
    try {
      const res = await apiRequest<AnalyzeResponse>('/api/adaption/analyze', {
        method: 'POST',
        body: JSON.stringify({ runBaselineIfEmpty }),
      });
      if (res?.state) {
        setState(res.state);
      } else {
        await loadState();
      }
      if (res?.emptyEvaluation) {
        setNotice({
          kind: 'info',
          text:
            res.message ||
            'No AI Evaluation results or negative feedback exist in this workspace yet. Run AI Evaluation first so adaptation has real telemetry to analyze.',
        });
      } else if (res?.adapted && res.entry) {
        const changesCount = Array.isArray(res.entry.changesApplied) ? res.entry.changesApplied.length : 0;
        const weakCount = Array.isArray(res.entry.weaknessesIdentified)
          ? res.entry.weaknessesIdentified.length
          : 0;
        setNotice({
          kind: 'success',
          text: `Strategy updated to v${res.entry.afterStrategy?.version ?? '?'}: identified ${weakCount} weakness(es) and applied ${changesCount} retrieval/response improvement(s). Click "Re-Evaluate AI to Measure Impact" to record before/after scores.`,
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'AI Adaptation failed.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleVerifyImpact = async () => {
    setBusyAction('verify');
    setError(null);
    setNotice(null);
    try {
      const res = await apiRequest<{ evalRun?: EvalRun; state?: AdaptationStateResponse }>(
        '/api/adaption/verify',
        { method: 'POST' }
      );
      if (res?.state) {
        setState(res.state);
      } else {
        await loadState();
      }
      if (res?.evalRun) {
        setNotice({
          kind: 'success',
          text: `Post-adaptation evaluation complete (${res.evalRun.strategyLabel || 'Active Strategy'}) — Retrieval Hit ${pct(
            res.evalRun.retrievalHitRate
          )}, Citation Validity ${pct(res.evalRun.citationValidityRate)}, Groundedness ${pct(
            res.evalRun.groundednessRate
          )}, Refusal ${pct(res.evalRun.refusalAccuracyRate)}.`,
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Verification evaluation failed.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleResetBaseline = async () => {
    setBusyAction('reset');
    setError(null);
    setNotice(null);
    try {
      const res = await apiRequest<{ state?: AdaptationStateResponse }>('/api/adaption/reset', {
        method: 'POST',
      });
      if (res?.state) {
        setState(res.state);
      } else {
        await loadState();
      }
      setNotice({
        kind: 'info',
        text: 'Workspace retrieval and response generation strategy reset to Baseline v1 defaults.',
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to reset strategy.');
    } finally {
      setBusyAction(null);
    }
  };

  if (loading && !state) {
    return (
      <div className="space-y-4">
        <div className="h-24 animate-pulse rounded-xl border border-slate-800 bg-[#0E1322]" />
        <div className="h-72 animate-pulse rounded-xl border border-slate-800 bg-[#0E1322]" />
      </div>
    );
  }

  if (!state) {
    return (
      <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-6 space-y-3">
        <div className="flex items-center gap-2 text-sm font-semibold text-red-300">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>Unable to load AI Adaptation</span>
        </div>
        <p className="text-xs text-red-200">{error || 'Unexpected response from server.'}</p>
        <button
          type="button"
          onClick={loadState}
          className="inline-flex items-center gap-1.5 rounded-lg border border-red-400/30 bg-[#080B14] px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-red-400/60 cursor-pointer"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Retry
        </button>
      </div>
    );
  }

  const configured = state.configured ?? systemStatus?.geminiConfigured ?? false;
  const geminiModel = state.geminiModel || systemStatus?.geminiModel || 'gemini-4-hydrogen';
  const latestEval = state.latestEvaluation ?? null;
  const activeStrategy = state.activeStrategy;
  const baselineStrategy = state.baselineStrategy;
  const directives = Array.isArray(activeStrategy?.responseDirectives)
    ? activeStrategy.responseDirectives
    : [];
  const history = Array.isArray(state.history) ? state.history : [];
  const feedbackUp = state.feedbackSummary?.up ?? 0;
  const feedbackDown = state.feedbackSummary?.down ?? 0;
  const negativeExamples = Array.isArray(state.feedbackSummary?.recentNegativeExamples)
    ? state.feedbackSummary.recentNegativeExamples
    : [];

  return (
    <div className="space-y-6">
      {/* Header & Gemini Connection Status */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="font-display text-lg font-semibold text-slate-100">
            AI Adaptation — Feedback-Driven Strategy Optimization
          </h2>
          <p className="mt-0.5 text-xs text-slate-400 max-w-2xl leading-relaxed">
            Analyzes AI Evaluation scores and Assistant feedback to diagnose retrieval misses, unsupported claims, and refusal errors, then updates live vector-search thresholds, hybrid lexical boosting, and prompt grounding directives.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <div className="text-right text-xs">
            <p className="text-slate-400">Adaptation Engine ({geminiModel})</p>
            <p
              className={`font-medium inline-flex items-center gap-1.5 ${
                configured ? 'text-emerald-400' : 'text-amber-400'
              }`}
            >
              {configured ? (
                <>
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Active · Server-Side Gemini AI
                </>
              ) : (
                <>
                  <Info className="h-3.5 w-3.5" />
                  GEMINI_API_KEY Not Configured
                </>
              )}
            </p>
          </div>
          <button
            type="button"
            disabled={loading || Boolean(busyAction)}
            onClick={loadState}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#0E1322] px-3 py-2 text-xs font-medium text-slate-200 hover:border-cyan-500/40 disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {/* Busy Progress Banner */}
      {busyAction && (
        <div className="rounded-xl border border-violet-500/30 bg-violet-500/10 p-4 text-xs text-violet-200 flex items-center gap-3">
          <Loader2 className="h-4 w-4 animate-spin text-violet-300 shrink-0" />
          <span>
            {busyAction === 'analyze' &&
              'Analyzing evaluation results and assistant feedback with Gemini to diagnose weaknesses and adapt strategy...'}
            {busyAction === 'baseline-analyze' &&
              'Running baseline AI Evaluation first, then diagnosing weaknesses and updating retrieval & response strategy...'}
            {busyAction === 'verify' &&
              'Re-evaluating AI across workspace documents with the active adapted strategy to measure real before/after impact...'}
            {busyAction === 'reset' && 'Restoring baseline retrieval and response strategy...'}
          </span>
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-xs text-red-300 flex items-start justify-between gap-3">
          <div className="flex items-start gap-2">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={() => setError(null)}
            className="text-red-200 underline shrink-0 cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {notice && !busyAction && (
        <div
          className={`rounded-xl border p-4 text-xs flex items-start justify-between gap-3 ${
            notice.kind === 'success'
              ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
              : 'border-cyan-500/30 bg-cyan-500/10 text-cyan-200'
          }`}
        >
          <div className="flex items-start gap-2">
            {notice.kind === 'success' ? (
              <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
            ) : (
              <Info className="h-4 w-4 shrink-0 mt-0.5" />
            )}
            <span>{notice.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="underline shrink-0 cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Step 1: Evaluation & Feedback Inputs + Adaptation Controls */}
      <div className="rounded-xl border border-slate-800 bg-[#0E1322] p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-cyan-400" />
            <h3 className="text-sm font-semibold text-slate-100">
              Connected AI Evaluation Telemetry & Human Feedback
            </h3>
          </div>
          <span className="font-mono-tabular text-xs text-slate-400">
            Active Strategy: <strong className="text-cyan-300">v{activeStrategy?.version ?? 1}</strong>
          </span>
        </div>

        {latestEval ? (
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
            <div className="rounded-lg border border-slate-800 bg-[#080B14] p-3.5">
              <p className="text-[11px] text-slate-400">Retrieval Hit Rate</p>
              <p className="mt-1 font-mono-tabular text-xl font-semibold text-cyan-400">
                {pct(latestEval.retrievalHitRate)}
              </p>
            </div>
            <div className="rounded-lg border border-slate-800 bg-[#080B14] p-3.5">
              <p className="text-[11px] text-slate-400">Citation Validity</p>
              <p className="mt-1 font-mono-tabular text-xl font-semibold text-emerald-400">
                {pct(latestEval.citationValidityRate)}
              </p>
            </div>
            <div className="rounded-lg border border-slate-800 bg-[#080B14] p-3.5">
              <p className="text-[11px] text-slate-400">Claim Groundedness</p>
              <p className="mt-1 font-mono-tabular text-xl font-semibold text-violet-300">
                {pct(latestEval.groundednessRate)}
              </p>
            </div>
            <div className="rounded-lg border border-slate-800 bg-[#080B14] p-3.5">
              <p className="text-[11px] text-slate-400">Refusal Accuracy</p>
              <p className="mt-1 font-mono-tabular text-xl font-semibold text-slate-100">
                {pct(latestEval.refusalAccuracyRate)}
              </p>
            </div>
            <div className="rounded-lg border border-slate-800 bg-[#080B14] p-3.5">
              <p className="text-[11px] text-slate-400">Assistant Feedback</p>
              <div className="mt-1.5 flex items-center gap-3 font-mono-tabular text-sm">
                <span className="inline-flex items-center gap-1 text-emerald-400">
                  <ThumbsUp className="h-3.5 w-3.5" /> {feedbackUp}
                </span>
                <span className="inline-flex items-center gap-1 text-red-400">
                  <ThumbsDown className="h-3.5 w-3.5" /> {feedbackDown}
                </span>
              </div>
            </div>
          </div>
        ) : (
          <div className="rounded-lg border border-dashed border-slate-700 bg-[#080B14]/80 p-5 space-y-2 text-xs">
            <div className="flex items-center gap-2 font-semibold text-slate-200">
              <AlertTriangle className="h-4 w-4 text-amber-400" />
              <span>No AI Evaluation Run Found Yet</span>
            </div>
            <p className="text-slate-400 leading-relaxed">
              This workspace currently has {feedbackDown} negative feedback signal(s) and no evaluation benchmark run. You can run AI Evaluation first or click <strong className="text-slate-200">Run Baseline Eval & Adapt</strong> to generate real telemetry before optimizing.
            </p>
          </div>
        )}

        {negativeExamples.length > 0 && (
          <div className="rounded-lg border border-slate-800 bg-[#080B14] p-3.5 space-y-2 text-xs">
            <p className="font-medium text-slate-300">Recent Negative Assistant Feedback Signals</p>
            <div className="space-y-1.5">
              {negativeExamples.map((ex) => (
                <div key={ex.id} className="flex items-start justify-between gap-3 text-[11px] text-slate-400">
                  <span className="truncate text-slate-300">"{ex.snippet}..."</span>
                  <span className="font-mono-tabular text-amber-300 shrink-0">
                    evidence: {ex.evidenceLevel}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Action Buttons */}
        <div className="flex flex-wrap items-center gap-3 pt-1">
          <button
            type="button"
            disabled={!configured || Boolean(busyAction)}
            onClick={() => handleAnalyzeAndAdapt(false)}
            className="inline-flex items-center gap-2 rounded-lg bg-violet-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-violet-500 disabled:opacity-50 transition-colors cursor-pointer"
          >
            <Sparkles className="h-3.5 w-3.5" />
            Analyze Evaluation & Adapt Strategy
          </button>

          {!latestEval && (
            <button
              type="button"
              disabled={!configured || Boolean(busyAction)}
              onClick={() => handleAnalyzeAndAdapt(true)}
              className="inline-flex items-center gap-2 rounded-lg border border-cyan-500/40 bg-cyan-500/10 px-4 py-2.5 text-xs font-semibold text-cyan-200 hover:bg-cyan-500/20 disabled:opacity-50 transition-colors cursor-pointer"
            >
              <Play className="h-3.5 w-3.5" />
              Run Baseline Eval & Adapt
            </button>
          )}

          {latestEval && (
            <button
              type="button"
              disabled={!configured || Boolean(busyAction)}
              onClick={handleVerifyImpact}
              className="inline-flex items-center gap-2 rounded-lg border border-cyan-500/40 bg-cyan-500/10 px-4 py-2.5 text-xs font-semibold text-cyan-200 hover:bg-cyan-500/20 disabled:opacity-50 transition-colors cursor-pointer"
            >
              <Play className="h-3.5 w-3.5" />
              Re-Evaluate AI to Measure Impact
            </button>
          )}

          {onNavigate && (
            <button
              type="button"
              onClick={() => onNavigate('evaluation')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#080B14] px-3.5 py-2.5 text-xs font-medium text-slate-300 hover:border-slate-500 cursor-pointer"
            >
              Open AI Evaluation
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          )}

          {(activeStrategy?.version ?? 1) > 1 && (
            <button
              type="button"
              disabled={Boolean(busyAction)}
              onClick={handleResetBaseline}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#080B14] px-3.5 py-2.5 text-xs font-medium text-slate-300 hover:border-amber-500/40 hover:text-amber-200 disabled:opacity-50 cursor-pointer ml-auto"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset to Baseline
            </button>
          )}
        </div>
      </div>

      {/* Step 2: Live Retrieval & Response Generation Strategy Comparison */}
      <div className="rounded-xl border border-slate-800 bg-[#0E1322] p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Sliders className="h-4 w-4 text-violet-400" />
            <h3 className="text-sm font-semibold text-slate-100">
              Live Retrieval & Response Strategy Configuration
            </h3>
          </div>
          <span className="font-mono-tabular text-xs text-slate-400">
            Applied automatically by AI Knowledge Assistant & AI Evaluation
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-800 text-slate-400">
                <th className="py-2.5 pr-4">Strategy Parameter</th>
                <th className="px-4 py-2.5">Baseline (v1)</th>
                <th className="px-4 py-2.5">Active (v{activeStrategy?.version ?? 1})</th>
                <th className="pl-4 py-2.5">Effect on Pipeline</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              <tr>
                <td className="py-2.5 pr-4 font-medium text-slate-200">Similarity Threshold</td>
                <td className="px-4 py-2.5 font-mono-tabular text-slate-400">
                  {baselineStrategy?.similarityThreshold?.toFixed(2) ?? '0.30'}
                </td>
                <td className="px-4 py-2.5 font-mono-tabular text-cyan-300 font-semibold">
                  {activeStrategy?.similarityThreshold?.toFixed(2) ?? '0.30'}
                </td>
                <td className="pl-4 py-2.5 text-slate-400">
                  Minimum semantic + lexical score required before a chunk enters prompt context
                </td>
              </tr>
              <tr>
                <td className="py-2.5 pr-4 font-medium text-slate-200">Document Chunks Top-K</td>
                <td className="px-4 py-2.5 font-mono-tabular text-slate-400">
                  {baselineStrategy?.retrievalTopK ?? 6}
                </td>
                <td className="px-4 py-2.5 font-mono-tabular text-cyan-300 font-semibold">
                  {activeStrategy?.retrievalTopK ?? 6}
                </td>
                <td className="pl-4 py-2.5 text-slate-400">
                  Maximum evidence chunks passed per query
                </td>
              </tr>
              <tr>
                <td className="py-2.5 pr-4 font-medium text-slate-200">Consequence Outcomes Top-K</td>
                <td className="px-4 py-2.5 font-mono-tabular text-slate-400">
                  {baselineStrategy?.outcomeTopK ?? 3}
                </td>
                <td className="px-4 py-2.5 font-mono-tabular text-cyan-300 font-semibold">
                  {activeStrategy?.outcomeTopK ?? 3}
                </td>
                <td className="pl-4 py-2.5 text-slate-400">
                  Confirmed historical decision outcomes injected alongside document chunks
                </td>
              </tr>
              <tr>
                <td className="py-2.5 pr-4 font-medium text-slate-200">Hybrid Lexical Boost</td>
                <td className="px-4 py-2.5 font-mono-tabular text-slate-400">
                  {(baselineStrategy?.lexicalBoostWeight ?? 0).toFixed(2)}
                </td>
                <td className="px-4 py-2.5 font-mono-tabular text-cyan-300 font-semibold">
                  {(activeStrategy?.lexicalBoostWeight ?? 0).toFixed(2)}
                </td>
                <td className="pl-4 py-2.5 text-slate-400">
                  Boosts exact project names, entities, and keywords during retrieval ranking
                </td>
              </tr>
              <tr>
                <td className="py-2.5 pr-4 font-medium text-slate-200">Semantic Query Expansion</td>
                <td className="px-4 py-2.5 font-mono-tabular text-slate-400">
                  {baselineStrategy?.queryExpansionEnabled ? 'Enabled' : 'Disabled'}
                </td>
                <td className="px-4 py-2.5 font-mono-tabular text-cyan-300 font-semibold">
                  {activeStrategy?.queryExpansionEnabled ? 'Enabled' : 'Disabled'}
                </td>
                <td className="pl-4 py-2.5 text-slate-400">
                  Expands queries with synonyms/project terms prior to embedding lookup
                </td>
              </tr>
              <tr>
                <td className="py-2.5 pr-4 font-medium text-slate-200">Strict Grounding Mode</td>
                <td className="px-4 py-2.5 font-mono-tabular text-slate-400">
                  {baselineStrategy?.strictGroundingMode ? 'Enabled' : 'Disabled'}
                </td>
                <td className="px-4 py-2.5 font-mono-tabular text-cyan-300 font-semibold">
                  {activeStrategy?.strictGroundingMode ? 'Enabled' : 'Disabled'}
                </td>
                <td className="pl-4 py-2.5 text-slate-400">
                  Enforces literal chunk-backed facts and immediate refusal when evidence is absent
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <div className="border-t border-slate-800 pt-4 space-y-2">
          <p className="text-xs font-semibold text-slate-200">
            Active Prompt Grounding Directives ({directives.length})
          </p>
          {directives.length === 0 ? (
            <p className="text-xs text-slate-400">
              No custom adaptation directives active (using Baseline v1 prompt behavior).
            </p>
          ) : (
            <ul className="space-y-1.5 text-xs text-slate-300 list-disc pl-4">
              {directives.map((d, idx) => (
                <li key={idx}>{d}</li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {/* Step 3: Adaptation History (What Was Improved & Why) */}
      <div className="rounded-xl border border-slate-800 bg-[#0E1322] p-6 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <History className="h-4 w-4 text-cyan-400" />
            <h3 className="text-sm font-semibold text-slate-100">
              Adaptation History & Diagnostic Audit Log
            </h3>
          </div>
          <span className="font-mono-tabular text-xs text-slate-400">{history.length} cycle(s)</span>
        </div>

        {history.length === 0 ? (
          <div className="rounded-lg border border-dashed border-slate-800 bg-[#080B14]/60 p-8 text-center space-y-1.5">
            <p className="text-xs font-medium text-slate-200">No adaptation cycles recorded yet</p>
            <p className="text-xs text-slate-400">
              Click "Analyze Evaluation & Adapt Strategy" above to inspect evaluation results and log your first feedback-driven optimization cycle.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {history.map((entry) => {
              const weaknesses = Array.isArray(entry.weaknessesIdentified)
                ? entry.weaknessesIdentified
                : [];
              const strategies = Array.isArray(entry.improvementStrategies)
                ? entry.improvementStrategies
                : [];
              const changes = Array.isArray(entry.changesApplied) ? entry.changesApplied : [];
              const baseM = entry.baselineMetrics;
              const postM = entry.postAdaptationMetrics;

              return (
                <div
                  key={entry.id}
                  className="rounded-xl border border-slate-800 bg-[#080B14] p-5 space-y-4 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/80 pb-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono-tabular font-semibold text-cyan-300">
                        v{entry.beforeStrategy?.version ?? 1} → v{entry.afterStrategy?.version ?? 1}
                      </span>
                      <span aria-hidden="true" className="text-slate-600">·</span>
                      <span className="font-medium text-slate-100">
                        {entry.triggerType === 'reset_baseline'
                          ? 'Baseline Reset'
                          : 'Feedback-Based Adaptation'}
                      </span>
                    </div>
                    <span className="font-mono-tabular text-slate-400">
                      {entry.createdAt?.slice(0, 19).replace('T', ' ') || ''}
                    </span>
                  </div>

                  <p className="text-slate-200 leading-relaxed">{entry.rationaleSummary}</p>

                  {/* Weaknesses Identified */}
                  {weaknesses.length > 0 && (
                    <div className="space-y-2">
                      <p className="font-semibold text-amber-300">Weaknesses Diagnosed</p>
                      <div className="space-y-2">
                        {weaknesses.map((w, idx) => {
                          const affected = Array.isArray(w.affectedQuestions) ? w.affectedQuestions : [];
                          return (
                            <div
                              key={idx}
                              className="rounded-lg border border-slate-800 bg-[#0E1322] p-3 space-y-1"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-medium text-slate-100">
                                  [{w.severity}] {w.category.replace(/_/g, ' ')}
                                </span>
                                <span className="font-mono-tabular text-slate-400">
                                  {w.evidenceCount} signal(s)
                                </span>
                              </div>
                              <p className="text-slate-300">{w.summary}</p>
                              {affected.length > 0 && (
                                <p className="text-[11px] text-slate-400">
                                  Affected: {affected.join(' · ')}
                                </p>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Improvement Strategies */}
                  {strategies.length > 0 && (
                    <div className="space-y-1.5">
                      <p className="font-semibold text-violet-300">Improvement Strategies Generated</p>
                      <ul className="list-disc pl-4 space-y-1 text-slate-300">
                        {strategies.map((s, idx) => (
                          <li key={idx}>{s}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {/* Concrete Parameter & Prompt Changes */}
                  {changes.length > 0 && (
                    <div className="space-y-2">
                      <p className="font-semibold text-emerald-300">What Changed & Why</p>
                      <div className="divide-y divide-slate-800/70 rounded-lg border border-slate-800 bg-[#0E1322]">
                        {changes.map((c, idx) => (
                          <div key={idx} className="p-3 space-y-1">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="font-medium text-slate-100">{c.parameter}</span>
                              <span className="font-mono-tabular text-cyan-300">
                                {c.before} → {c.after}
                              </span>
                            </div>
                            <p className="text-slate-400">{c.reason}</p>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Before vs After Evaluation Impact */}
                  {baseM && entry.triggerType === 'feedback_adaptation' && (
                    <div className="rounded-lg border border-slate-800 bg-[#0E1322] p-3.5 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold text-slate-200">
                          Measured Evaluation Impact (Before vs. After)
                        </span>
                        {!postM && (
                          <span className="text-[11px] text-amber-300">
                            Pending re-evaluation — click "Re-Evaluate AI to Measure Impact"
                          </span>
                        )}
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 font-mono-tabular">
                        <div>
                          <p className="font-sans text-[11px] text-slate-400">Retrieval Hit</p>
                          <p className="text-slate-200">
                            {pct(baseM.retrievalHitRate)}
                            {postM ? (
                              <>
                                {' → '}
                                <span className="text-cyan-300">{pct(postM.retrievalHitRate)}</span>{' '}
                                <span className="text-emerald-400">
                                  ({deltaLabel(baseM.retrievalHitRate, postM.retrievalHitRate)})
                                </span>
                              </>
                            ) : (
                              ' → Pending'
                            )}
                          </p>
                        </div>
                        <div>
                          <p className="font-sans text-[11px] text-slate-400">Citation Validity</p>
                          <p className="text-slate-200">
                            {pct(baseM.citationValidityRate)}
                            {postM ? (
                              <>
                                {' → '}
                                <span className="text-cyan-300">{pct(postM.citationValidityRate)}</span>{' '}
                                <span className="text-emerald-400">
                                  ({deltaLabel(baseM.citationValidityRate, postM.citationValidityRate)})
                                </span>
                              </>
                            ) : (
                              ' → Pending'
                            )}
                          </p>
                        </div>
                        <div>
                          <p className="font-sans text-[11px] text-slate-400">Groundedness</p>
                          <p className="text-slate-200">
                            {pct(baseM.groundednessRate)}
                            {postM ? (
                              <>
                                {' → '}
                                <span className="text-cyan-300">{pct(postM.groundednessRate)}</span>{' '}
                                <span className="text-emerald-400">
                                  ({deltaLabel(baseM.groundednessRate, postM.groundednessRate)})
                                </span>
                              </>
                            ) : (
                              ' → Pending'
                            )}
                          </p>
                        </div>
                        <div>
                          <p className="font-sans text-[11px] text-slate-400">Refusal Accuracy</p>
                          <p className="text-slate-200">
                            {pct(baseM.refusalAccuracyRate)}
                            {postM ? (
                              <>
                                {' → '}
                                <span className="text-cyan-300">{pct(postM.refusalAccuracyRate)}</span>{' '}
                                <span className="text-emerald-400">
                                  ({deltaLabel(baseM.refusalAccuracyRate, postM.refusalAccuracyRate)})
                                </span>
                              </>
                            ) : (
                              ' → Pending'
                            )}
                          </p>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
