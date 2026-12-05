import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Bell,
  Bot,
  ChevronLeft,
  ChevronRight,
  Clock,
  FolderKanban,
  GitBranch,
  History,
  Layers,
  LayoutDashboard,
  LogOut,
  Menu,
  Network,
  Plus,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  User,
  X,
} from 'lucide-react';
import { apiRequest, setAuthToken } from './lib/api';
import { EchoLogo } from './components/EchoLogo';
import { SignInScreen } from './components/SignInScreen';
import { DocumentViewerModal } from './components/DocumentViewerModal';
import { OverviewView, type NavSection } from './views/OverviewView';
import { AssistantView } from './views/AssistantView';
import { KnowledgeLibraryView } from './views/KnowledgeLibraryView';
import { UnmadeDecisionsView } from './views/UnmadeDecisionsView';
import { ResurrectionView } from './views/ResurrectionView';
import { RegretPredictorView } from './views/RegretPredictorView';
import { ConsequenceMemoryView } from './views/ConsequenceMemoryView';
import { KnowledgeGraphView } from './views/KnowledgeGraphView';
import { AnalyticsView } from './views/AnalyticsView';
import { EvaluationView } from './views/EvaluationView';
import { AdaptionView } from './views/AdaptionView';
import { SettingsView } from './views/SettingsView';
import type {
  NotificationItem,
  SessionUser,
  SystemStatus,
  UserRole,
  Workspace,
} from './types';

const NAV_ITEMS: Array<{ id: NavSection; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'assistant', label: 'AI Knowledge Assistant', icon: Bot },
  { id: 'library', label: 'Knowledge Library', icon: FolderKanban },
  { id: 'unmade', label: 'Unmade Decisions', icon: Clock },
  { id: 'resurrection', label: 'Knowledge Resurrection', icon: History },
  { id: 'regret', label: 'Regret Predictor', icon: AlertTriangle },
  { id: 'consequence', label: 'Consequence Memory', icon: GitBranch },
  { id: 'graph', label: 'Knowledge Graph', icon: Network },
  { id: 'analytics', label: 'Analytics', icon: BarChart3 },
  { id: 'evaluation', label: 'AI Evaluation', icon: ShieldCheck },
  { id: 'adaption', label: 'AI Adaptation', icon: Layers },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export default function App() {
  const [systemStatus, setSystemStatus] = useState<SystemStatus | null>(null);
  const [user, setUser] = useState<SessionUser | null>(null);
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [activeSection, setActiveSection] = useState<NavSection>('overview');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [demoLoading, setDemoLoading] = useState(false);

  // Global citation / document viewer modal
  const [viewerDocId, setViewerDocId] = useState<string | null>(null);
  const [viewerChunkId, setViewerChunkId] = useState<string | undefined>(undefined);

  // Topbar popovers
  const [searchTerm, setSearchTerm] = useState('');
  const [searchResults, setSearchResults] = useState<{
    documents: Array<{ id: string; title: string; project: string }>;
    entities: Array<{ id: string; name: string; type: string; sourceDocId: string }>;
    decisions: Array<{ id: string; title: string; project: string }>;
    consequences: Array<{ id: string; title: string; project: string }>;
  } | null>(null);

  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [showNotifications, setShowNotifications] = useState(false);
  const [showProfileMenu, setShowProfileMenu] = useState(false);
  const [showNewWorkspaceModal, setShowNewWorkspaceModal] = useState(false);
  const [newWsName, setNewWsName] = useState('');
  const [newWsDesc, setNewWsDesc] = useState('');
  const [toastError, setToastError] = useState<string | null>(null);

  useEffect(() => {
    fetch('/api/system/status')
      .then((r) => r.json())
      .then(setSystemStatus)
      .catch(() => {});
  }, []);

  const refreshWorkspacesAndNotifs = async () => {
    const [wsRes, ovRes] = await Promise.all([
      apiRequest<{ workspaces: Workspace[] }>('/api/workspaces'),
      apiRequest<{ notifications: NotificationItem[] }>('/api/overview'),
    ]);
    setWorkspaces(wsRes.workspaces);
    setNotifications(ovRes.notifications);
  };

  const handleDemoJudgeLogin = async (role: UserRole, loadDemo: boolean) => {
    setAuthLoading(true);
    setAuthError(null);
    try {
      const authRes = await apiRequest<{ user: SessionUser; token: string }>('/api/auth/demo-judge', {
        method: 'POST',
        body: JSON.stringify({
          role,
          workspaceId: loadDemo ? 'ws-nexora-demo' : 'ws-default',
        }),
      });
      setAuthToken(authRes.token);
      let activeUser = authRes.user;

      if (loadDemo) {
        const demoRes = await apiRequest<{ user: SessionUser; token: string }>('/api/demo/load', {
          method: 'POST',
        });
        setAuthToken(demoRes.token);
        activeUser = demoRes.user;
      }

      setUser(activeUser);
      await refreshWorkspacesAndNotifs();
    } catch (err) {
      setAuthToken(null);
      setAuthError(err instanceof Error ? err.message : 'Sign-in failed.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleLoadDemo = async () => {
    setDemoLoading(true);
    setToastError(null);
    try {
      const res = await apiRequest<{ user: SessionUser; token: string }>('/api/demo/load', {
        method: 'POST',
      });
      setAuthToken(res.token);
      setUser(res.user);
      await refreshWorkspacesAndNotifs();
      setActiveSection('overview');
    } catch (err) {
      setToastError(err instanceof Error ? err.message : 'Failed to load Nexora Demo Workspace.');
    } finally {
      setDemoLoading(false);
    }
  };

  const handleSwitchContext = async (next: { workspaceId?: string; role?: UserRole }) => {
    try {
      const res = await apiRequest<{ user: SessionUser; token: string }>('/api/auth/switch-context', {
        method: 'POST',
        body: JSON.stringify(next),
      });
      setAuthToken(res.token);
      setUser(res.user);
      setShowProfileMenu(false);
      await refreshWorkspacesAndNotifs();
    } catch (err) {
      setToastError(err instanceof Error ? err.message : 'Failed to switch context.');
    }
  };

  const handleCreateWorkspace = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiRequest<{ workspace: Workspace }>('/api/workspaces', {
        method: 'POST',
        body: JSON.stringify({ name: newWsName, description: newWsDesc }),
      });
      setNewWsName('');
      setNewWsDesc('');
      setShowNewWorkspaceModal(false);
      await handleSwitchContext({ workspaceId: res.workspace.id });
    } catch (err) {
      setToastError(err instanceof Error ? err.message : 'Failed to create workspace.');
    }
  };

  // Debounced global search
  useEffect(() => {
    if (!user || !searchTerm.trim()) {
      setSearchResults(null);
      return;
    }
    const timer = setTimeout(() => {
      apiRequest<typeof searchResults>(`/api/search?q=${encodeURIComponent(searchTerm.trim())}`)
        .then(setSearchResults)
        .catch(() => {});
    }, 200);
    return () => clearTimeout(timer);
  }, [searchTerm, user]);

  const openCitation = (docId: string, chunkId?: string) => {
    setViewerDocId(docId);
    setViewerChunkId(chunkId);
  };

  if (!user) {
    return (
      <SignInScreen
        systemStatus={systemStatus}
        loading={authLoading}
        error={authError}
        onDemoJudgeLogin={handleDemoJudgeLogin}
      />
    );
  }

  const unreadCount = notifications.filter((n) => !n.read).length;

  return (
    <div className="min-h-screen bg-[#080B14] text-slate-100 flex">
      {/* Mobile Sidebar Backdrop */}
      {mobileNavOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/70 lg:hidden"
          onClick={() => setMobileNavOpen(false)}
        />
      )}

      {/* Collapsible Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 flex flex-col border-r border-slate-800/80 bg-[#0B0F1C] transition-transform duration-200 lg:static lg:translate-x-0 ${
          mobileNavOpen ? 'translate-x-0' : '-translate-x-full'
        } ${sidebarCollapsed ? 'w-[72px]' : 'w-[252px]'}`}
      >
        <div className="flex h-16 items-center justify-between border-b border-slate-800/80 px-4">
          <div className="flex items-center gap-2.5 overflow-hidden">
            <EchoLogo size={32} className="shrink-0" />
            {!sidebarCollapsed && (
              <span className="font-display text-sm font-semibold tracking-tight text-slate-100 whitespace-nowrap">
                Project Echo
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={() => setSidebarCollapsed((c) => !c)}
            className="hidden lg:inline-flex rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-slate-100 cursor-pointer"
            aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {sidebarCollapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
          </button>
          <button
            type="button"
            onClick={() => setMobileNavOpen(false)}
            className="lg:hidden rounded-lg p-1.5 text-slate-400 hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-2.5 py-4 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveSection(item.id);
                  setMobileNavOpen(false);
                }}
                title={sidebarCollapsed ? item.label : undefined}
                className={`w-full flex items-center gap-3 rounded-lg px-3 py-2 text-xs font-medium transition-colors cursor-pointer ${
                  active
                    ? 'bg-violet-600/20 text-violet-200 border border-violet-500/30'
                    : 'text-slate-400 hover:bg-slate-900 hover:text-slate-100 border border-transparent'
                }`}
              >
                <Icon className={`h-4 w-4 shrink-0 ${active ? 'text-cyan-400' : 'text-slate-400'}`} />
                {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
              </button>
            );
          })}
        </nav>

        {!sidebarCollapsed && (
          <div className="border-t border-slate-800/80 p-3">
            <button
              type="button"
              disabled={demoLoading}
              onClick={handleLoadDemo}
              className="w-full flex items-center justify-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900/70 px-3 py-2 text-xs font-medium text-slate-200 hover:border-cyan-500/40 transition-colors cursor-pointer"
            >
              <Sparkles className="h-3.5 w-3.5 text-cyan-400" />
              {demoLoading ? 'Reloading Demo...' : 'Load Nexora Demo'}
            </button>
          </div>
        )}
      </aside>

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar */}
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-4 border-b border-slate-800/80 bg-[#080B14]/90 backdrop-blur-md px-4 lg:px-6">
          <div className="flex items-center gap-3 flex-1 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              className="lg:hidden rounded-lg p-2 text-slate-300 hover:bg-slate-800"
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>

            {/* Global Search */}
            <div className="relative flex-1 max-w-md">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-500" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search documents, entities, decisions..."
                className="w-full rounded-lg border border-slate-800 bg-[#0E1322] pl-9 pr-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-violet-500 focus:outline-none"
              />

              {searchResults && (
                <div className="absolute left-0 right-0 top-11 z-50 max-h-80 overflow-y-auto rounded-xl border border-slate-800 bg-[#0E1322] p-3 shadow-2xl space-y-3 text-xs">
                  <div className="flex items-center justify-between text-slate-400">
                    <span>Search Results</span>
                    <button
                      type="button"
                      onClick={() => {
                        setSearchTerm('');
                        setSearchResults(null);
                      }}
                      className="text-slate-400 hover:text-slate-200"
                    >
                      Close
                    </button>
                  </div>
                  {searchResults.documents.length === 0 &&
                  searchResults.entities.length === 0 &&
                  searchResults.decisions.length === 0 &&
                  searchResults.consequences.length === 0 ? (
                    <p className="text-slate-500 py-2">No matching records found.</p>
                  ) : (
                    <>
                      {searchResults.documents.map((d) => (
                        <button
                          key={d.id}
                          type="button"
                          onClick={() => {
                            openCitation(d.id);
                            setSearchTerm('');
                            setSearchResults(null);
                          }}
                          className="w-full text-left rounded-lg px-2.5 py-1.5 hover:bg-slate-800 flex items-center justify-between gap-2 cursor-pointer"
                        >
                          <span className="truncate text-slate-100">{d.title}</span>
                          <span className="text-cyan-400 shrink-0">Doc · {d.project}</span>
                        </button>
                      ))}
                      {searchResults.entities.map((e) => (
                        <button
                          key={e.id}
                          type="button"
                          onClick={() => {
                            openCitation(e.sourceDocId);
                            setSearchTerm('');
                            setSearchResults(null);
                          }}
                          className="w-full text-left rounded-lg px-2.5 py-1.5 hover:bg-slate-800 flex items-center justify-between gap-2 cursor-pointer"
                        >
                          <span className="truncate text-slate-200">{e.name}</span>
                          <span className="text-violet-300 capitalize shrink-0">{e.type}</span>
                        </button>
                      ))}
                      {searchResults.decisions.map((u) => (
                        <button
                          key={u.id}
                          type="button"
                          onClick={() => {
                            setActiveSection('unmade');
                            setSearchTerm('');
                            setSearchResults(null);
                          }}
                          className="w-full text-left rounded-lg px-2.5 py-1.5 hover:bg-slate-800 flex items-center justify-between gap-2 cursor-pointer"
                        >
                          <span className="truncate text-slate-200">{u.title}</span>
                          <span className="text-amber-300 shrink-0">Unmade</span>
                        </button>
                      ))}
                      {searchResults.consequences.map((c) => (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => {
                            setActiveSection('consequence');
                            setSearchTerm('');
                            setSearchResults(null);
                          }}
                          className="w-full text-left rounded-lg px-2.5 py-1.5 hover:bg-slate-800 flex items-center justify-between gap-2 cursor-pointer"
                        >
                          <span className="truncate text-slate-200">{c.title}</span>
                          <span className="text-emerald-300 shrink-0">Consequence</span>
                        </button>
                      ))}
                    </>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Right Controls: Workspace Selector, Notifications, Profile */}
          <div className="flex items-center gap-2.5 shrink-0">
            {/* Workspace Selector */}
            <div className="hidden sm:flex items-center gap-1.5">
              <select
                value={user.workspaceId}
                onChange={(e) => handleSwitchContext({ workspaceId: e.target.value })}
                className="rounded-lg border border-slate-800 bg-[#0E1322] px-3 py-1.5 text-xs text-slate-200 focus:border-violet-500 focus:outline-none max-w-[200px]"
                aria-label="Select workspace"
              >
                {workspaces.map((ws) => (
                  <option key={ws.id} value={ws.id}>
                    {ws.name}
                  </option>
                ))}
              </select>
              {(user.role === 'Admin' || user.role === 'Manager') && (
                <button
                  type="button"
                  onClick={() => setShowNewWorkspaceModal(true)}
                  className="rounded-lg border border-slate-800 bg-[#0E1322] p-1.5 text-slate-300 hover:border-slate-700 cursor-pointer"
                  title="Create workspace"
                  aria-label="Create workspace"
                >
                  <Plus className="h-4 w-4" />
                </button>
              )}
            </div>

            {/* Notifications */}
            <div className="relative">
              <button
                type="button"
                onClick={async () => {
                  const next = !showNotifications;
                  setShowNotifications(next);
                  setShowProfileMenu(false);
                  if (next && unreadCount > 0) {
                    await apiRequest('/api/notifications/read-all', { method: 'POST' });
                    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
                  }
                }}
                className="relative rounded-lg border border-slate-800 bg-[#0E1322] p-2 text-slate-300 hover:border-slate-700 cursor-pointer"
                aria-label="Notifications"
              >
                <Bell className="h-4 w-4" />
                {unreadCount > 0 && (
                  <span className="absolute -top-1 -right-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-cyan-500 px-1 font-mono-tabular text-[10px] font-semibold text-slate-950">
                    {unreadCount}
                  </span>
                )}
              </button>

              {showNotifications && (
                <div className="absolute right-0 top-11 z-50 w-80 rounded-xl border border-slate-800 bg-[#0E1322] p-4 shadow-2xl space-y-3">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-100">Intelligence Notifications</span>
                    <button
                      type="button"
                      onClick={() => setShowNotifications(false)}
                      className="text-slate-400 hover:text-slate-200"
                    >
                      Close
                    </button>
                  </div>
                  {notifications.length === 0 ? (
                    <p className="text-xs text-slate-400 py-3">No alerts yet.</p>
                  ) : (
                    <div className="max-h-72 overflow-y-auto divide-y divide-slate-800/80 text-xs">
                      {notifications.map((n) => (
                        <div key={n.id} className="py-2.5 first:pt-0 last:pb-0">
                          <div className="flex items-center justify-between text-[11px] text-cyan-400">
                            <span>{n.module}</span>
                            <span className="font-mono-tabular text-slate-500">{n.createdAt.slice(11, 16)}</span>
                          </div>
                          <p className="mt-0.5 font-medium text-slate-100">{n.title}</p>
                          <p className="mt-0.5 text-slate-400">{n.detail}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Profile & Role Switcher */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setShowProfileMenu((v) => !v);
                  setShowNotifications(false);
                }}
                className="flex items-center gap-2 rounded-lg border border-slate-800 bg-[#0E1322] px-3 py-1.5 text-xs hover:border-slate-700 cursor-pointer whitespace-nowrap"
              >
                <User className="h-3.5 w-3.5 text-violet-400" />
                <span className="font-medium text-slate-100">{user.displayName}</span>
                <span className="text-slate-500">·</span>
                <span className="text-cyan-300 font-medium">{user.role}</span>
              </button>

              {showProfileMenu && (
                <div className="absolute right-0 top-11 z-50 w-64 rounded-xl border border-slate-800 bg-[#0E1322] p-4 shadow-2xl space-y-3 text-xs">
                  <div>
                    <p className="font-semibold text-slate-100">{user.displayName}</p>
                    <p className="text-slate-400 truncate">{user.email}</p>
                  </div>

                  {user.isDemoJudge && (
                    <div className="pt-2 border-t border-slate-800">
                      <label className="block text-[11px] text-slate-400 mb-1">
                        Switch Role (Test RBAC)
                      </label>
                      <select
                        value={user.role}
                        onChange={(e) => handleSwitchContext({ role: e.target.value as UserRole })}
                        className="w-full rounded-lg border border-slate-700 bg-[#080B14] px-2.5 py-1.5 text-xs text-slate-100"
                      >
                        <option value="Admin">Admin</option>
                        <option value="Manager">Manager</option>
                        <option value="Member">Member</option>
                        <option value="Viewer">Viewer (hides restricted docs)</option>
                      </select>
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      setAuthToken(null);
                      setUser(null);
                      setShowProfileMenu(false);
                    }}
                    className="w-full flex items-center gap-2 rounded-lg border border-slate-800 px-3 py-2 text-slate-300 hover:bg-slate-800 hover:text-white cursor-pointer"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    Sign Out
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        {toastError && (
          <div className="mx-6 mt-4 flex items-center justify-between rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-2.5 text-xs text-red-300">
            <span>{toastError}</span>
            <button type="button" onClick={() => setToastError(null)} className="text-red-200 underline">
              Dismiss
            </button>
          </div>
        )}

        {/* Active Module Viewport */}
        <main className="flex-1 p-4 lg:p-6 max-w-[1440px] w-full mx-auto">
          {activeSection === 'overview' && (
            <OverviewView
              workspaceId={user.workspaceId}
              onNavigate={setActiveSection}
              onOpenCitation={openCitation}
              onLoadDemo={handleLoadDemo}
              demoLoading={demoLoading}
            />
          )}
          {activeSection === 'assistant' && (
            <AssistantView workspaceId={user.workspaceId} onOpenCitation={openCitation} />
          )}
          {activeSection === 'library' && (
            <KnowledgeLibraryView
              workspaceId={user.workspaceId}
              userRole={user.role}
              onOpenDocument={openCitation}
            />
          )}
          {activeSection === 'unmade' && (
            <UnmadeDecisionsView
              workspaceId={user.workspaceId}
              userRole={user.role}
              onOpenCitation={openCitation}
            />
          )}
          {activeSection === 'resurrection' && (
            <ResurrectionView
              workspaceId={user.workspaceId}
              userRole={user.role}
              onOpenCitation={openCitation}
              onNavigateToConsequence={() => setActiveSection('consequence')}
            />
          )}
          {activeSection === 'regret' && (
            <RegretPredictorView
              workspaceId={user.workspaceId}
              userRole={user.role}
              onOpenCitation={openCitation}
            />
          )}
          {activeSection === 'consequence' && (
            <ConsequenceMemoryView
              workspaceId={user.workspaceId}
              userRole={user.role}
              onOpenCitation={openCitation}
            />
          )}
          {activeSection === 'graph' && (
            <KnowledgeGraphView workspaceId={user.workspaceId} onOpenDocument={openCitation} />
          )}
          {activeSection === 'analytics' && (
            <AnalyticsView workspaceId={user.workspaceId} onOpenDocument={openCitation} />
          )}
          {activeSection === 'evaluation' && <EvaluationView workspaceId={user.workspaceId} />}
          {activeSection === 'adaption' && (
            <AdaptionView
              workspaceId={user.workspaceId}
              userRole={user.role}
              systemStatus={systemStatus}
              onOpenCitation={openCitation}
              onNavigate={setActiveSection}
            />
          )}
          {activeSection === 'settings' && (
            <SettingsView
              systemStatus={systemStatus}
              user={user}
              onLoadDemo={handleLoadDemo}
              demoLoading={demoLoading}
            />
          )}
        </main>
      </div>

      {/* Create Workspace Modal */}
      {showNewWorkspaceModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleCreateWorkspace}
            className="w-full max-w-md rounded-xl border border-slate-800 bg-[#0E1322] p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-100">Create Workspace</h3>
              <button
                type="button"
                onClick={() => setShowNewWorkspaceModal(false)}
                className="text-slate-400 hover:text-slate-200"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Workspace Name</label>
              <input
                type="text"
                value={newWsName}
                onChange={(e) => setNewWsName(e.target.value)}
                placeholder="e.g., Acme Product Engineering"
                className="w-full rounded-lg border border-slate-700 bg-[#080B14] px-3 py-2 text-sm text-slate-100"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Description</label>
              <input
                type="text"
                value={newWsDesc}
                onChange={(e) => setNewWsDesc(e.target.value)}
                placeholder="Optional description..."
                className="w-full rounded-lg border border-slate-700 bg-[#080B14] px-3 py-2 text-sm text-slate-100"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowNewWorkspaceModal(false)}
                className="rounded-lg border border-slate-700 px-3 py-2 text-xs text-slate-300"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-lg bg-violet-600 px-4 py-2 text-xs font-semibold text-white hover:bg-violet-500"
              >
                Create Workspace
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Global Source Document Viewer */}
      <DocumentViewerModal
        docId={viewerDocId}
        highlightChunkId={viewerChunkId}
        onClose={() => {
          setViewerDocId(null);
          setViewerChunkId(undefined);
        }}
      />
    </div>
  );
}
