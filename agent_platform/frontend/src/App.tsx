import { useEffect, useState } from 'react'
import { AlertCircle, LogOut, ShieldCheck } from 'lucide-react'
import type { User } from 'oidc-client-ts'
import { Sidebar, type Page } from './components/Sidebar'
import { ChatPage } from './pages/ChatPage'
import { OverviewPage } from './pages/OverviewPage'
import { ToolsPage } from './pages/ToolsPage'
import { AgentsPage } from './pages/AgentsPage'
import { CollaborationPage } from './pages/CollaborationPage'
import { MemoryPage } from './pages/MemoryPage'
import { WorkflowsPage } from './pages/WorkflowsPage'
import { DecisionsPage } from './pages/DecisionsPage'
import { ExecutionHistoryPage } from './pages/ExecutionHistoryPage'
import { MonitoringPage } from './pages/MonitoringPage'
import { SettingsPage } from './pages/SettingsPage'
import { ApprovalInboxPage } from './pages/ApprovalInboxPage'
import { getAnalytics, getHealth } from './services/api'
import type { ChatMessage, HealthResponse } from './types/chat'
import type { AnalyticsOverview } from './types/chat'
import {
  beginLogin,
  beginLogout,
  getSignedInName,
  hasApproverRole,
  initializeAuthentication,
  oidcConfigurationError,
  oidcEnabled,
} from './services/auth'

export default function App() {
  const [authUser, setAuthUser] = useState<User | null>(null)
  const [authLoading, setAuthLoading] = useState(oidcEnabled)
  const [authError, setAuthError] = useState<string | null>(oidcConfigurationError)
  const [activePage, setActivePage] = useState<Page>('overview')
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [conversationId, setConversationId] = useState<string | null>(null)
  const [health, setHealth] = useState<HealthResponse | null>(null)
  const [healthError, setHealthError] = useState<string | null>(null)
  const [healthLoading, setHealthLoading] = useState(true)
  const [analytics, setAnalytics] = useState<AnalyticsOverview | null>(null)

  async function refreshHealth() {
    setHealthLoading(true)
    setHealthError(null)
    try {
      try {
        setHealth(await getHealth())
      } catch (error) {
        setHealth(null)
        setAnalytics(null)
        setHealthError(
          error instanceof Error ? error.message : 'Health check failed. Please retry.',
        )
        return
      }
      try {
        const result = await getAnalytics()
        setAnalytics(
          result && Array.isArray(result.recent_runs) &&
          typeof result.workflow_runs === 'number'
            ? result
            : null,
        )
      } catch {
        setAnalytics(null)
      }
    } finally {
      setHealthLoading(false)
    }
  }

  useEffect(() => {
    let active = true
    void initializeAuthentication()
      .then((user) => {
        if (active) setAuthUser(user)
      })
      .catch((error: unknown) => {
        if (active) {
          setAuthError(error instanceof Error ? error.message : 'Sign-in could not be completed.')
        }
      })
      .finally(() => {
        if (active) setAuthLoading(false)
      })
    return () => { active = false }
  }, [])

  useEffect(() => {
    if (!authLoading && (!oidcEnabled || authUser)) void refreshHealth()
  }, [authLoading, authUser])

  async function signIn() {
    setAuthError(null)
    try { await beginLogin() }
    catch (error) { setAuthError(error instanceof Error ? error.message : 'Sign-in could not be started.') }
  }

  async function signOut() {
    setAuthError(null)
    try { await beginLogout() }
    catch (error) { setAuthError(error instanceof Error ? error.message : 'Sign-out could not be started.') }
  }

  if (authLoading) {
    return <main className="auth-wall"><div className="surface-card auth-card">Checking sign-in session…</div></main>
  }
  if (oidcConfigurationError || (oidcEnabled && !authUser)) {
    return (
      <main className="auth-wall">
        <section className="surface-card auth-card">
          <span className="auth-mark"><ShieldCheck size={23} /></span>
          <p className="eyebrow">SECURE WORKSPACE</p>
          <h1>Sign in to continue</h1>
          <p className="page-subtitle">
            {oidcConfigurationError
              ? 'OIDC is partially configured. Set the authority and public client ID together before continuing.'
              : 'Use your organization identity provider to access tenant-scoped agent data.'}
          </p>
          {authError && <div className="page-alert" role="alert"><AlertCircle size={16} />{authError}</div>}
          {!oidcConfigurationError && <button className="primary-button" onClick={() => void signIn()}>Continue with organization sign-in</button>}
        </section>
      </main>
    )
  }

  return (
    <div className="app-shell">
      <Sidebar activePage={activePage} onNavigate={setActivePage} />
      <div className="main-shell">
        <div className="topbar">
          <div className="breadcrumb">
            <span>Workspace</span><span className="breadcrumb-separator">/</span>
            <strong>
              {pageLabels[activePage]}
            </strong>
          </div>
          <div className="profile-chip">
            <span className="profile-avatar">{oidcEnabled ? getSignedInName(authUser).slice(0, 1).toUpperCase() : 'L'}</span>
            <span>{oidcEnabled ? getSignedInName(authUser) : 'Local development'}</span>
            {oidcEnabled && <button className="icon-button" aria-label="Sign out" onClick={() => void signOut()}><LogOut size={15} /></button>}
          </div>
        </div>
        {activePage === 'overview' ? (
          <OverviewPage
            health={health}
            healthError={healthError}
            healthLoading={healthLoading}
            messageCount={messages.length}
            analytics={analytics}
            onRefresh={() => void refreshHealth()}
            onNavigate={setActivePage}
          />
        ) : activePage === 'chat' ? (
          <ChatPage
            messages={messages}
            onMessagesChange={setMessages}
            conversationId={conversationId}
            onConversationIdChange={setConversationId}
            canApprove={hasApproverRole(authUser)}
          />
        ) : activePage === 'tools' ? (
          <ToolsPage canApprove={hasApproverRole(authUser)} />
        ) : activePage === 'agents' ? (
          <AgentsPage />
        ) : activePage === 'collaboration' ? (
          <CollaborationPage />
        ) : activePage === 'workflows' ? (
          <WorkflowsPage canApprove={hasApproverRole(authUser)} />
        ) : activePage === 'approvals' ? (
          <ApprovalInboxPage canApprove={hasApproverRole(authUser)} />
        ) : activePage === 'decisions' ? (
          <DecisionsPage />
        ) : activePage === 'history' ? (
          <ExecutionHistoryPage />
        ) : activePage === 'monitoring' ? (
          <MonitoringPage />
        ) : activePage === 'settings' ? (
          <SettingsPage />
        ) : (
          <MemoryPage />
        )}
      </div>
    </div>
  )
}

const pageLabels: Record<Page, string> = {
  overview: 'Overview',
  chat: 'AI Agent Chat',
  tools: 'Tool Integration',
  agents: 'Agent Management',
  collaboration: 'Collaboration',
  memory: 'Memory Management',
  workflows: 'Workflow Automation',
  approvals: 'Approval Inbox',
  decisions: 'Decision Intelligence',
  history: 'Execution History',
  monitoring: 'Monitoring & Analytics',
  settings: 'Settings',
}
