import React, { useState } from 'react';
import { ArrowRight, CheckCircle2, Info, ShieldCheck, Sparkles } from 'lucide-react';
import { EchoLogo } from './EchoLogo';
import type { SystemStatus, UserRole } from '../types';

interface SignInScreenProps {
  systemStatus: SystemStatus | null;
  loading: boolean;
  error: string | null;
  onDemoJudgeLogin: (role: UserRole, loadDemo: boolean) => void;
}

export const SignInScreen: React.FC<SignInScreenProps> = ({
  systemStatus,
  loading,
  error,
  onDemoJudgeLogin,
}) => {
  const [selectedRole, setSelectedRole] = useState<UserRole>('Admin');
  const [showFirebaseInfo, setShowFirebaseInfo] = useState(false);

  return (
    <div className="min-h-screen bg-[#080B14] text-slate-100 flex flex-col justify-center px-4 py-12">
      <div className="mx-auto w-full max-w-4xl grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
        {/* Left Brand & Value Framing */}
        <div className="lg:col-span-7 flex flex-col justify-between rounded-2xl border border-slate-800/80 bg-[#0E1322] p-8">
          <div>
            <div className="flex items-center gap-3">
              <EchoLogo size={38} />
              <div>
                <span className="font-display text-lg font-semibold tracking-tight text-slate-100">
                  Project Echo
                </span>
                <p className="text-xs text-cyan-400 font-medium">
                  YOUR ORGANIZATION NEVER FORGETS
                </p>
              </div>
            </div>

            <h1 className="mt-8 font-display text-3xl font-semibold tracking-tight text-slate-50 leading-tight">
              Turn forgotten knowledge and past experiences into grounded future intelligence.
            </h1>

            <p className="mt-4 text-sm leading-relaxed text-slate-300">
              Built for TRIVORA 2026. Echo ingests reports, transcripts, and postmortems, detects
              unresolved decisions, resurrects postponed ideas when constraints shift, predicts
              historical regret risks, and tracks real decision consequences.
            </p>

            <div className="mt-8 grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div className="rounded-lg border border-slate-800 bg-[#080B14]/70 p-3.5">
                <p className="font-medium text-slate-100">Validated RAG Citations</p>
                <p className="mt-1 text-slate-400">
                  Server-verified chunk citations with exact page numbers and quote highlighting.
                </p>
              </div>
              <div className="rounded-lg border border-slate-800 bg-[#080B14]/70 p-3.5">
                <p className="font-medium text-slate-100">Consequence Memory Engine</p>
                <p className="mt-1 text-slate-400">
                  Record confirmed outcomes and immediately compare before/after AI recommendations.
                </p>
              </div>
              <div className="rounded-lg border border-slate-800 bg-[#080B14]/70 p-3.5">
                <p className="font-medium text-slate-100">Proactive Discovery</p>
                <p className="mt-1 text-slate-400">
                  Automatically surfaces forgotten solutions from unrelated past projects.
                </p>
              </div>
              <div className="rounded-lg border border-slate-800 bg-[#080B14]/70 p-3.5">
                <p className="font-medium text-slate-100">AI Groundedness Eval</p>
                <p className="mt-1 text-slate-400">
                  10-question benchmark measuring hit rate, citation validity, and refusal accuracy.
                </p>
              </div>
            </div>
          </div>

          <div className="mt-8 pt-5 border-t border-slate-800/80 flex flex-wrap items-center gap-4 text-xs text-slate-400">
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2
                className={`h-3.5 w-3.5 ${
                  systemStatus?.geminiConfigured ? 'text-emerald-400' : 'text-amber-400'
                }`}
              />
              Gemini AI:{' '}
              {systemStatus?.geminiConfigured
                ? `Configured (${systemStatus.geminiModel})`
                : 'API key missing in Secrets'}
            </span>
            <span aria-hidden="true">·</span>
            <span className="inline-flex items-center gap-1.5">
              <Info className="h-3.5 w-3.5 text-slate-400" />
              Firebase Auth:{' '}
              {systemStatus?.firebaseConfigured
                ? 'Configured'
                : 'Not configured (using Demo Judge + Server Store)'}
            </span>
          </div>
        </div>

        {/* Right Sign-in Panel */}
        <div className="lg:col-span-5 flex flex-col justify-center rounded-2xl border border-slate-800/80 bg-[#0E1322] p-8">
          <h2 className="font-display text-xl font-semibold text-slate-100">
            Access Organizational Workspace
          </h2>
          <p className="mt-1.5 text-xs text-slate-400">
            Choose Demo Judge for instant evaluation with the Nexora Technologies workspace.
          </p>

          {error && (
            <div className="mt-4 rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-300">
              {error}
            </div>
          )}

          <div className="mt-6 space-y-4">
            <div>
              <label
                htmlFor="judge-role-select"
                className="block text-xs font-medium text-slate-300 mb-1.5"
              >
                Demo Judge Role (for RBAC verification)
              </label>
              <select
                id="judge-role-select"
                value={selectedRole}
                onChange={(e) => setSelectedRole(e.target.value as UserRole)}
                className="w-full rounded-lg border border-slate-700 bg-[#080B14] px-3 py-2 text-sm text-slate-100 focus:border-violet-500 focus:outline-none"
              >
                <option value="Admin">Admin (Full access, outcome recording, restricted docs)</option>
                <option value="Manager">Manager (Approve outcomes, manage library)</option>
                <option value="Member">Member (Upload docs, ask AI, analyze regret)</option>
                <option value="Viewer">Viewer (Read-only, restricted docs hidden)</option>
              </select>
            </div>

            <button
              type="button"
              disabled={loading}
              onClick={() => onDemoJudgeLogin(selectedRole, true)}
              className="w-full flex items-center justify-center gap-2 rounded-lg bg-violet-600 px-4 py-3 text-sm font-semibold text-white hover:bg-violet-500 disabled:opacity-60 transition-colors cursor-pointer"
            >
              <Sparkles className="h-4 w-4" />
              {loading ? 'Loading Nexora Demo Workspace...' : 'Continue as Demo Judge & Load Nexora Demo'}
              <ArrowRight className="h-4 w-4" />
            </button>

            <button
              type="button"
              disabled={loading}
              onClick={() => onDemoJudgeLogin(selectedRole, false)}
              className="w-full rounded-lg border border-slate-700 bg-slate-900/70 px-4 py-2.5 text-xs font-medium text-slate-200 hover:bg-slate-800 disabled:opacity-60 transition-colors cursor-pointer"
            >
              Continue as Demo Judge (Empty Workspace)
            </button>
          </div>

          <div className="my-6 flex items-center gap-3 text-xs text-slate-500">
            <div className="h-px flex-1 bg-slate-800" />
            <span>Enterprise SSO</span>
            <div className="h-px flex-1 bg-slate-800" />
          </div>

          <button
            type="button"
            onClick={() => setShowFirebaseInfo((v) => !v)}
            className="w-full flex items-center justify-between rounded-lg border border-slate-800 bg-[#080B14] px-4 py-2.5 text-xs font-medium text-slate-300 hover:border-slate-700 transition-colors cursor-pointer"
          >
            <span className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-slate-400" />
              Sign in with Google (Firebase Auth)
            </span>
            <span className="text-amber-400">
              {systemStatus?.firebaseConfigured ? 'Ready' : 'Not Configured'}
            </span>
          </button>

          {showFirebaseInfo && (
            <div className="mt-3 rounded-lg border border-slate-800 bg-[#080B14] p-3.5 text-xs text-slate-400 space-y-2">
              <p className="font-medium text-slate-200">
                Firebase Auth & Firestore Setup Status: Not Configured
              </p>
              <p>
                Firebase provisioning was skipped for this environment. To enable Google Sign-In
                and Cloud Firestore persistence:
              </p>
              <ol className="list-decimal pl-4 space-y-1">
                <li>Create a Firebase project and enable Google Sign-In + Cloud Firestore.</li>
                <li>
                  Add <code className="text-cyan-300">VITE_FIREBASE_*</code> variables to your
                  environment (see <code className="text-cyan-300">.env.example</code>).
                </li>
                <li>
                  Deploy <code className="text-cyan-300">firestore.rules</code> for workspace isolation.
                </li>
              </ol>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
