import React, { useEffect, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { apiRequest } from '../lib/api';

interface AnalyticsPayload {
  filters: { projects: string[]; departments: string[] };
  summary: {
    unresolvedCount: number;
    revivedIdeasCount: number;
    repeatedProblemsCount: number;
  };
  knowledgeGrowth: Array<{ month: string; added: number; total: number }>;
  decisionsByStatus: Array<{ status: string; count: number }>;
  outcomesByCategory: Array<{ category: string; count: number }>;
  risksByProject: Array<{ project: string; High: number; Medium: number; Low: number }>;
  knowledgeByDepartment: Array<{ department: string; count: number }>;
  projectHealth: Array<{
    project: string;
    docs: number;
    retrievals: number;
    decisionsWithoutOutcome: number;
  }>;
  mostRetrievedDocs: Array<{ id: string; title: string; project: string; retrievalCount: number }>;
  unusedDocs: Array<{ id: string; title: string; project: string; department: string }>;
}

const CHART_COLORS = ['#8B5CF6', '#22D3EE', '#10B981', '#F59E0B', '#EF4444', '#6366F1'];

interface AnalyticsViewProps {
  workspaceId: string;
  onOpenDocument: (docId: string) => void;
}

export const AnalyticsView: React.FC<AnalyticsViewProps> = ({
  workspaceId,
  onOpenDocument,
}) => {
  const [project, setProject] = useState('All');
  const [department, setDepartment] = useState('All');
  const [data, setData] = useState<AnalyticsPayload | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    apiRequest<AnalyticsPayload>(
      `/api/analytics?project=${encodeURIComponent(project)}&department=${encodeURIComponent(department)}`
    )
      .then(setData)
      .finally(() => setLoading(false));
  }, [workspaceId, project, department]);

  if (loading || !data) {
    return (
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="h-72 animate-pulse rounded-xl border border-slate-800 bg-[#0E1322]" />
        ))}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header & Filters */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-lg font-semibold text-slate-100">
            Organizational Memory Analytics
          </h2>
          <p className="text-xs text-slate-400">
            Real-time metrics computed directly from workspace documents, decisions, outcomes, and retrieval counts.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={project}
            onChange={(e) => setProject(e.target.value)}
            className="rounded-lg border border-slate-700 bg-[#0E1322] px-3 py-1.5 text-xs text-slate-200"
          >
            {data.filters.projects.map((p) => (
              <option key={p} value={p}>
                Project: {p}
              </option>
            ))}
          </select>
          <select
            value={department}
            onChange={(e) => setDepartment(e.target.value)}
            className="rounded-lg border border-slate-700 bg-[#0E1322] px-3 py-1.5 text-xs text-slate-200"
          >
            {data.filters.departments.map((d) => (
              <option key={d} value={d}>
                Dept: {d}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Summary Row */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="rounded-xl border border-slate-800 bg-[#0E1322] p-4">
          <p className="text-xs text-slate-400">Unresolved Decisions</p>
          <p className="mt-1 font-mono-tabular text-2xl font-semibold text-amber-400">
            {data.summary.unresolvedCount}
          </p>
        </div>
        <div className="rounded-xl border border-slate-800 bg-[#0E1322] p-4">
          <p className="text-xs text-slate-400">Flagged / Revived Ideas</p>
          <p className="mt-1 font-mono-tabular text-2xl font-semibold text-cyan-400">
            {data.summary.revivedIdeasCount}
          </p>
        </div>
        <div className="rounded-xl border border-slate-800 bg-[#0E1322] p-4">
          <p className="text-xs text-slate-400">Documented Problems Tracked</p>
          <p className="mt-1 font-mono-tabular text-2xl font-semibold text-violet-300">
            {data.summary.repeatedProblemsCount}
          </p>
        </div>
      </div>

      {/* Charts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-xl border border-slate-800 bg-[#0E1322] p-5">
          <h3 className="text-sm font-semibold text-slate-100">Knowledge Growth Over Time</h3>
          <div className="mt-4 h-60">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={data.knowledgeGrowth}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" />
                <XAxis dataKey="month" stroke="#94A3B8" fontSize={11} />
                <YAxis stroke="#94A3B8" fontSize={11} allowDecimals={false} />
                <Tooltip
                  contentStyle={{ backgroundColor: '#080B14', borderColor: '#334155', fontSize: 12 }}
                />
                <Area type="monotone" dataKey="total" stroke="#8B5CF6" fill="#8B5CF6" fillOpacity={0.25} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#0E1322] p-5">
          <h3 className="text-sm font-semibold text-slate-100">Decisions by Lifecycle Stage</h3>
          <div className="mt-4 h-60">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.decisionsByStatus}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" />
                <XAxis dataKey="status" stroke="#94A3B8" fontSize={10} />
                <YAxis stroke="#94A3B8" fontSize={11} allowDecimals={false} />
                <Tooltip
                  contentStyle={{ backgroundColor: '#080B14', borderColor: '#334155', fontSize: 12 }}
                />
                <Bar dataKey="count" fill="#22D3EE" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#0E1322] p-5">
          <h3 className="text-sm font-semibold text-slate-100">Confirmed Outcomes by Category</h3>
          <div className="mt-4 h-60">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={data.outcomesByCategory.filter((o) => o.count > 0)}
                  dataKey="count"
                  nameKey="category"
                  cx="50%"
                  cy="50%"
                  innerRadius={50}
                  outerRadius={80}
                  label={({ name, value }) => `${name}: ${value}`}
                >
                  {data.outcomesByCategory.map((_, i) => (
                    <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip
                  contentStyle={{ backgroundColor: '#080B14', borderColor: '#334155', fontSize: 12 }}
                />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#0E1322] p-5">
          <h3 className="text-sm font-semibold text-slate-100">Knowledge by Department</h3>
          <div className="mt-4 h-60">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.knowledgeByDepartment} layout="vertical">
                <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" />
                <XAxis type="number" stroke="#94A3B8" fontSize={11} allowDecimals={false} />
                <YAxis type="category" dataKey="department" stroke="#94A3B8" fontSize={11} width={130} />
                <Tooltip
                  contentStyle={{ backgroundColor: '#080B14', borderColor: '#334155', fontSize: 12 }}
                />
                <Bar dataKey="count" fill="#8B5CF6" radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Knowledge Usage & Knowledge Gaps */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-xl border border-slate-800 bg-[#0E1322] p-5">
          <h3 className="text-sm font-semibold text-slate-100">Most Retrieved Knowledge</h3>
          <div className="mt-3 divide-y divide-slate-800/80 text-xs">
            {data.mostRetrievedDocs.map((d) => (
              <div key={d.id} className="py-2.5 flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => onOpenDocument(d.id)}
                  className="text-left font-medium text-slate-200 hover:text-cyan-300 truncate cursor-pointer"
                >
                  {d.title}
                </button>
                <span className="font-mono-tabular shrink-0 text-cyan-300">
                  {d.retrievalCount} retrievals
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#0E1322] p-5">
          <h3 className="text-sm font-semibold text-slate-100">
            Unused Knowledge (0 Retrievals) & Project Gaps
          </h3>
          {data.unusedDocs.length === 0 ? (
            <p className="mt-3 text-xs text-emerald-400">
              All visible workspace documents have been retrieved at least once.
            </p>
          ) : (
            <div className="mt-3 divide-y divide-slate-800/80 text-xs">
              {data.unusedDocs.map((d) => (
                <div key={d.id} className="py-2.5 flex items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => onOpenDocument(d.id)}
                    className="text-left font-medium text-slate-300 hover:text-cyan-300 truncate cursor-pointer"
                  >
                    {d.title}
                  </button>
                  <span className="text-slate-500 shrink-0">{d.project}</span>
                </div>
              ))}
            </div>
          )}

          <div className="mt-5 pt-4 border-t border-slate-800">
            <h4 className="text-xs font-semibold text-slate-300">Project Coverage & Outcome Gaps</h4>
            <div className="mt-2 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="text-slate-400 border-b border-slate-800">
                    <th className="py-1.5">Project</th>
                    <th className="py-1.5 text-right">Docs</th>
                    <th className="py-1.5 text-right">Retrievals</th>
                    <th className="py-1.5 text-right">Decisions Missing Outcome</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60 font-mono-tabular">
                  {data.projectHealth.map((row) => (
                    <tr key={row.project}>
                      <td className="py-2 font-sans text-slate-200">{row.project}</td>
                      <td className="py-2 text-right text-slate-300">{row.docs}</td>
                      <td className="py-2 text-right text-cyan-300">{row.retrievals}</td>
                      <td className="py-2 text-right text-amber-300">{row.decisionsWithoutOutcome}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
