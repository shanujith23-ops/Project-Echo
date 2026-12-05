import React from 'react';
import { CheckCircle2, Cloud, Database, Info, Shield } from 'lucide-react';
import type { SessionUser, SystemStatus } from '../types';

interface SettingsViewProps {
  systemStatus: SystemStatus | null;
  user: SessionUser;
  onLoadDemo: () => Promise<void>;
  demoLoading: boolean;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  systemStatus,
  user,
  onLoadDemo,
  demoLoading,
}) => {
  return (
    <div className="max-w-4xl space-y-6">
      <div>
        <h2 className="font-display text-lg font-semibold text-slate-100">
          Workspace & Platform Settings
        </h2>
        <p className="text-xs text-slate-400">
          Live runtime configuration status, AI model bindings, and deployment setup instructions.
        </p>
      </div>

      {/* Gemini AI Status */}
      <div className="rounded-xl border border-slate-800 bg-[#0E1322] p-6 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Shield className="h-5 w-5 text-violet-400" />
            <h3 className="text-sm font-semibold text-slate-100">Server-Side Gemini AI Configuration</h3>
          </div>
          <span
            className={`inline-flex items-center gap-1.5 text-xs font-medium ${
              systemStatus?.geminiConfigured ? 'text-emerald-400' : 'text-amber-400'
            }`}
          >
            <CheckCircle2 className="h-3.5 w-3.5" />
            {systemStatus?.geminiConfigured ? 'Active' : 'Missing Key'}
          </span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs pt-1">
          <div className="rounded-lg border border-slate-800 bg-[#080B14] p-3">
            <p className="text-slate-400">Reasoning & Structured Extraction Model</p>
            <p className="mt-1 font-mono-tabular text-slate-100">{systemStatus?.geminiModel || 'gemini-4-hydrogen'}</p>
          </div>
          <div className="rounded-lg border border-slate-800 bg-[#080B14] p-3">
            <p className="text-slate-400">Embedding Model</p>
            <p className="mt-1 font-mono-tabular text-slate-100">{systemStatus?.geminiEmbedModel || 'gemini-embedding-2'}</p>
          </div>
        </div>
      </div>

      {/* AI Evaluation & Adaptation Engine Status */}
      <div className="rounded-xl border border-slate-800 bg-[#0E1322] p-6 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Shield className="h-5 w-5 text-cyan-400" />
            <h3 className="text-sm font-semibold text-slate-100">AI Evaluation & Adaptation Engine</h3>
          </div>
          <span
            className={`inline-flex items-center gap-1.5 text-xs font-medium ${
              systemStatus?.geminiConfigured ? 'text-emerald-400' : 'text-amber-400'
            }`}
          >
            {systemStatus?.geminiConfigured ? (
              <CheckCircle2 className="h-3.5 w-3.5" />
            ) : (
              <Info className="h-3.5 w-3.5" />
            )}
            {systemStatus?.geminiConfigured ? 'Active' : 'Missing Key'}
          </span>
        </div>
        <p className="text-xs text-slate-300 leading-relaxed">
          {systemStatus?.geminiConfigured
            ? 'Connected to the server-side Gemini AI engine. No separate Adaptation API key is required—AI Adaptation directly analyzes evaluation results and assistant feedback to tune retrieval and response strategies.'
            : 'Configure GEMINI_API_KEY on the Express backend to enable AI Evaluation and feedback-driven AI Adaptation.'}
        </p>
      </div>

      {/* Firebase Integration Status (Honest Not-Configured State) */}
      <div className="rounded-xl border border-slate-800 bg-[#0E1322] p-6 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Database className="h-5 w-5 text-cyan-400" />
            <h3 className="text-sm font-semibold text-slate-100">
              Firebase Auth & Cloud Firestore Integration
            </h3>
          </div>
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-400">
            <Info className="h-3.5 w-3.5" />
            {systemStatus?.firebaseConfigured ? 'Configured' : 'Not Configured'}
          </span>
        </div>
        <p className="text-xs text-slate-300 leading-relaxed">
          {systemStatus?.firebaseConfigured
            ? 'Firebase client configuration detected.'
            : 'Firebase provisioning was not enabled for this workspace. Project Echo is actively persisting all documents, embeddings, consequences, and evaluations via its server-side persistent store with signed session RBAC.'}
        </p>
        {!systemStatus?.firebaseConfigured && (
          <div className="rounded-lg border border-slate-800 bg-[#080B14] p-4 text-xs text-slate-400 space-y-1.5">
            <p className="font-semibold text-slate-200">Setup Steps to Connect Firebase:</p>
            <ol className="list-decimal pl-4 space-y-1">
              <li>Create a Firebase project and enable Google Sign-In and Cloud Firestore.</li>
              <li>Populate the <code className="text-cyan-300">VITE_FIREBASE_*</code> variables listed in <code className="text-cyan-300">.env.example</code>.</li>
              <li>Deploy the hardened rules file <code className="text-cyan-300">firestore.rules</code> via <code className="text-cyan-300">firebase deploy --only firestore:rules</code>.</li>
            </ol>
          </div>
        )}
      </div>

      {/* Cloud Run & Demo Reset */}
      <div className="rounded-xl border border-slate-800 bg-[#0E1322] p-6 space-y-4">
        <div className="flex items-center gap-2.5">
          <Cloud className="h-5 w-5 text-slate-300" />
          <h3 className="text-sm font-semibold text-slate-100">
            Cloud Run Deployment & Demo Controls
          </h3>
        </div>
        <p className="text-xs text-slate-400 leading-relaxed">
          Active session: <strong className="text-slate-200">{user.displayName}</strong> · Role:{' '}
          <strong className="text-cyan-300">{user.role}</strong> · Workspace ID:{' '}
          <span className="font-mono-tabular text-slate-300">{user.workspaceId}</span>
        </p>
        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            disabled={demoLoading}
            onClick={onLoadDemo}
            className="rounded-lg bg-violet-600 px-4 py-2 text-xs font-semibold text-white hover:bg-violet-500 disabled:opacity-50 transition-colors cursor-pointer"
          >
            {demoLoading ? 'Reloading Nexora Demo...' : 'Reload Nexora Technologies Demo Workspace'}
          </button>
        </div>
      </div>
    </div>
  );
};
