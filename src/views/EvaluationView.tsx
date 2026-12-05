import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Loader2,
  Play,
  RefreshCw,
  ShieldCheck,
  ThumbsDown,
  ThumbsUp,
  XCircle,
} from 'lucide-react';
import { apiRequest } from '../lib/api';
import type { AdaptationStrategyConfig, EvalRun } from '../types';

interface EvaluationResponse {
  testSet: Array<{
    id: string;
    question: string;
    category: 'in_scope' | 'out_of_scope';
    expectedDocTitle?: string;
  }>;
  latestRun: EvalRun | null;
  runs?: EvalRun[];
  feedbackSummary: { totalRated: number; up: number; down: number };
  activeStrategy?: AdaptationStrategyConfig;
  workspaceDocsCount?: number;
  geminiConfigured?: boolean;
}

interface EvaluationViewProps {
  workspaceId: string;
}

export const EvaluationView: React.FC<EvaluationViewProps> = ({ workspaceId }) => {
  const [data, setData] = useState<EvaluationResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const loadEval = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<EvaluationResponse>('/api/evaluation');
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load AI evaluation data.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setSuccessMessage(null);
    loadEval();
  }, [workspaceId]);

  const handleRunEval = async () => {
    setRunning(true);
    setError(null);
    setSuccessMessage(null);
    try {
      const res = await apiRequest<{ evalRun?: EvalRun; latestRun?: EvalRun }>('/api/evaluation/run', {
        method: 'POST',
      });
      await loadEval();
      const completed = res?.latestRun || res?.evalRun;
      if (completed) {
        setSuccessMessage(
          `AI Evaluation completed (${completed.strategyLabel || 'Active Strategy'}) — Retrieval Hit ${Math.round(
            (completed.retrievalHitRate ?? 0) * 100
          )}%, Citation Validity ${Math.round(
            (completed.citationValidityRate ?? 0) * 100
          )}%, Claim Groundedness ${Math.round(
            (completed.groundednessRate ?? 0) * 100
          )}%, Refusal Accuracy ${Math.round((completed.refusalAccuracyRate ?? 0) * 100)}%.`
        );
      } else {
        setSuccessMessage('AI Evaluation completed successfully.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'AI Evaluation run failed.');
    } finally {
      setRunning(false);
    }
  };

  if (loading && !data) {
    return <div className="h-64 animate-pulse rounded-xl border border-slate-800 bg-[#0E1322]" />;
  }

  if (!data) {
    return (
      <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-6 space-y-3">
        <div className="flex items-center gap-2 text-sm font-semibold text-red-300">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>Unable to load AI Evaluation</span>
        </div>
        <p className="text-xs text-red-200">{error || 'Unexpected response from server.'}</p>
        <button
          type="button"
          onClick={loadEval}
          className="inline-flex items-center gap-1.5 rounded-lg border border-red-400/30 bg-[#080B14] px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-red-400/60 cursor-pointer"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Retry
        </button>
      </div>
    );
  }

  const run = data.latestRun ?? null;
  const runsList = Array.isArray(data.runs) ? data.runs : [];
  const testSet = Array.isArray(data.testSet) ? data.testSet : [];
  const runResults = Array.isArray(run?.results) ? run.results : [];
  const feedbackUp = data.feedbackSummary?.up ?? 0;
  const feedbackDown = data.feedbackSummary?.down ?? 0;
  const activeStrategyLabel = data.activeStrategy
    ? data.activeStrategy.version <= 1
      ? 'Baseline Strategy (v1)'
      : `Adapted Strategy (v${data.activeStrategy.version})`
    : 'Baseline Strategy (v1)';

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-lg font-semibold text-slate-100">
            AI Groundedness & RAG Evaluation Suite
          </h2>
          <p className="text-xs text-slate-400">
            Measures real retrieval hit rate, server citation validity, second-pass Gemini claim groundedness, and out-of-scope refusal accuracy using{' '}
            <span className="text-cyan-300 font-medium">{activeStrategyLabel}</span>.
          </p>
        </div>

        <button
          type="button"
          disabled={running}
          onClick={handleRunEval}
          className="inline-flex items-center gap-2 rounded-lg bg-violet-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-violet-500 disabled:opacity-50 transition-colors cursor-pointer"
        >
          {running ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Play className="h-3.5 w-3.5" />
          )}
          {running ? 'Evaluating AI...' : 'Evaluate AI'}
        </button>
      </div>

      {running && (
        <div className="rounded-xl border border-violet-500/30 bg-violet-500/10 p-4 text-xs text-violet-200 flex items-center gap-3">
          <Loader2 className="h-4 w-4 animate-spin text-violet-300 shrink-0" />
          <span>
            Running live Gemini evaluation across workspace documents, computing vector + lexical retrieval hits, validating citations, and checking claim groundedness...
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

      {successMessage && !running && (
        <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-xs text-emerald-300 flex items-start justify-between gap-3">
          <div className="flex items-start gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{successMessage}</span>
          </div>
          <button
            type="button"
            onClick={() => setSuccessMessage(null)}
            className="text-emerald-200 underline shrink-0 cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Computed Metrics + Human Feedback */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="rounded-xl border border-slate-800 bg-[#0E1322] p-4">
          <p className="text-xs text-slate-400">Retrieval Hit Rate</p>
          <p className="mt-1.5 font-mono-tabular text-2xl font-semibold text-cyan-400">
            {run ? `${Math.round((run.retrievalHitRate ?? 0) * 100)}%` : '—'}
          </p>
        </div>
        <div className="rounded-xl border border-slate-800 bg-[#0E1322] p-4">
          <p className="text-xs text-slate-400">Citation Validity Rate</p>
          <p className="mt-1.5 font-mono-tabular text-2xl font-semibold text-emerald-400">
            {run ? `${Math.round((run.citationValidityRate ?? 0) * 100)}%` : '—'}
          </p>
        </div>
        <div className="rounded-xl border border-slate-800 bg-[#0E1322] p-4">
          <p className="text-xs text-slate-400">Claim Groundedness</p>
          <p className="mt-1.5 font-mono-tabular text-2xl font-semibold text-violet-300">
            {run ? `${Math.round((run.groundednessRate ?? 0) * 100)}%` : '—'}
          </p>
        </div>
        <div className="rounded-xl border border-slate-800 bg-[#0E1322] p-4">
          <p className="text-xs text-slate-400">No-Evidence Refusal</p>
          <p className="mt-1.5 font-mono-tabular text-2xl font-semibold text-slate-100">
            {run ? `${Math.round((run.refusalAccuracyRate ?? 0) * 100)}%` : '—'}
          </p>
        </div>
        <div className="rounded-xl border border-slate-800 bg-[#0E1322] p-4">
          <p className="text-xs text-slate-400">Assistant Feedback</p>
          <div className="mt-2 flex items-center gap-3 font-mono-tabular text-sm">
            <span className="inline-flex items-center gap-1 text-emerald-400">
              <ThumbsUp className="h-3.5 w-3.5" /> {feedbackUp}
            </span>
            <span className="inline-flex items-center gap-1 text-red-400">
              <ThumbsDown className="h-3.5 w-3.5" /> {feedbackDown}
            </span>
          </div>
        </div>
      </div>

      {/* Results Table or Pending Benchmark Set */}
      <div className="rounded-xl border border-slate-800 bg-[#0E1322] overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 px-6 py-4">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-100">
            <ShieldCheck className="h-4 w-4 text-cyan-400" />
            <span>
              {run
                ? `Latest Run (${run.runAt.slice(0, 19).replace('T', ' ')} · ${run.model})`
                : `Benchmark Test Set (${testSet.length} Questions — Click Evaluate AI)`}
            </span>
          </div>
          {run && (
            <span className="font-mono-tabular text-xs text-cyan-300">
              {run.strategyLabel || `Strategy v${run.strategyVersion ?? 1}`}
            </span>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-800 text-slate-400">
                <th className="px-5 py-3">Question</th>
                <th className="px-4 py-3">Scope</th>
                <th className="px-4 py-3">Retrieval Hit</th>
                <th className="px-4 py-3">Citation Valid</th>
                <th className="px-4 py-3">Groundedness</th>
                <th className="px-4 py-3">Refusal Check</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {run && runResults.length > 0
                ? runResults.map((r) => {
                    const claims = Array.isArray(r.claimsChecked) ? r.claimsChecked : [];
                    return (
                      <tr key={r.id} className="hover:bg-slate-900/40">
                        <td className="px-5 py-3.5 max-w-md">
                          <p className="font-medium text-slate-100">{r.question}</p>
                          <p className="mt-1 text-slate-400 truncate">{r.answerSnippet}</p>
                          {claims.length > 0 && (
                            <div className="mt-2 space-y-1">
                              {claims.map((c, idx) => (
                                <div key={idx} className="flex items-center gap-1.5 text-[11px]">
                                  {c.supported ? (
                                    <CheckCircle2 className="h-3 w-3 text-emerald-400 shrink-0" />
                                  ) : (
                                    <XCircle className="h-3 w-3 text-red-400 shrink-0" />
                                  )}
                                  <span className={c.supported ? 'text-slate-300' : 'text-red-300'}>
                                    {c.claim}
                                  </span>
                                </div>
                              ))}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3.5 whitespace-nowrap text-slate-300">
                          {r.category === 'in_scope' ? 'In-Scope' : 'Out-of-Scope'}
                        </td>
                        <td className="px-4 py-3.5 font-mono-tabular">
                          {r.retrievalHit ? (
                            <span className="text-emerald-400">Hit</span>
                          ) : (
                            <span className="text-red-400">Miss</span>
                          )}
                        </td>
                        <td className="px-4 py-3.5 font-mono-tabular text-slate-200">
                          {Math.round((r.citationValidityRate ?? 0) * 100)}%
                        </td>
                        <td className="px-4 py-3.5 font-mono-tabular text-slate-200">
                          {r.category === 'out_of_scope'
                            ? 'N/A'
                            : `${Math.round((r.groundednessRate ?? 0) * 100)}%`}
                        </td>
                        <td className="px-4 py-3.5 font-mono-tabular">
                          {r.refusalAccurate ? (
                            <span className="text-emerald-400">Pass</span>
                          ) : (
                            <span className="text-red-400">Fail</span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                : testSet.map((q) => (
                    <tr key={q.id}>
                      <td className="px-5 py-3 text-slate-200">{q.question}</td>
                      <td className="px-4 py-3 text-slate-400">
                        {q.category === 'in_scope' ? 'In-Scope' : 'Out-of-Scope'}
                      </td>
                      <td className="px-4 py-3 text-slate-500">—</td>
                      <td className="px-4 py-3 text-slate-500">—</td>
                      <td className="px-4 py-3 text-slate-500">—</td>
                      <td className="px-4 py-3 text-slate-500">—</td>
                    </tr>
                  ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Previous Evaluation Runs Comparison */}
      {runsList.length > 1 && (
        <div className="rounded-xl border border-slate-800 bg-[#0E1322] overflow-hidden">
          <div className="border-b border-slate-800 px-6 py-3.5 flex items-center justify-between">
            <h3 className="text-xs font-semibold text-slate-200">Evaluation Run History</h3>
            <span className="font-mono-tabular text-xs text-slate-400">{runsList.length} runs</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-slate-400">
                  <th className="px-5 py-2.5">Timestamp</th>
                  <th className="px-4 py-2.5">Strategy</th>
                  <th className="px-4 py-2.5">Retrieval Hit</th>
                  <th className="px-4 py-2.5">Citation Valid</th>
                  <th className="px-4 py-2.5">Groundedness</th>
                  <th className="px-4 py-2.5">Refusal</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70 font-mono-tabular">
                {runsList.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-900/40">
                    <td className="px-5 py-2.5 text-slate-300">
                      {item.runAt.slice(0, 19).replace('T', ' ')}
                    </td>
                    <td className="px-4 py-2.5 font-sans text-cyan-300">
                      {item.strategyLabel || `Strategy v${item.strategyVersion ?? 1}`}
                    </td>
                    <td className="px-4 py-2.5 text-cyan-400">
                      {Math.round((item.retrievalHitRate ?? 0) * 100)}%
                    </td>
                    <td className="px-4 py-2.5 text-emerald-400">
                      {Math.round((item.citationValidityRate ?? 0) * 100)}%
                    </td>
                    <td className="px-4 py-2.5 text-violet-300">
                      {Math.round((item.groundednessRate ?? 0) * 100)}%
                    </td>
                    <td className="px-4 py-2.5 text-slate-200">
                      {Math.round((item.refusalAccuracyRate ?? 0) * 100)}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
