import { ArrowRight, Bot, CheckCircle2, CircleAlert, MessageSquare, Radio, RefreshCw, ShieldCheck, Workflow } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Button } from '../components/ui/button'
import { getAgents } from '../services/api'
import type { AnalyticsOverview, AgentDescriptor, HealthResponse } from '../types/chat'
import type { Page } from '../components/Sidebar'

interface OverviewPageProps {
  health: HealthResponse | null
  healthError: string | null
  healthLoading: boolean
  messageCount: number
  analytics: AnalyticsOverview | null
  onRefresh: () => void
  onNavigate: (page: Page) => void
}

export function OverviewPage({
  health,
  healthError,
  healthLoading,
  messageCount,
  analytics,
  onRefresh,
  onNavigate,
}: OverviewPageProps) {
  const [agents, setAgents] = useState<AgentDescriptor[]>([])
  const [agentsLoading, setAgentsLoading] = useState(true)
  const [agentsError, setAgentsError] = useState(false)
  useEffect(() => {
    void Promise.resolve()
      .then(getAgents)
      .then((result) => {
        if (!Array.isArray(result)) throw new Error('Agent status API returned an invalid response.')
        setAgents(result)
      })
      .catch(() => setAgentsError(true))
      .finally(() => setAgentsLoading(false))
  }, [])
  const recentRuns = analytics?.recent_runs ?? []
  return (
    <main className="page-content overview-page">
      <header className="page-heading">
        <div>
          <p className="eyebrow">YOUR WORKSPACE</p>
          <h1>Good to have you here.</h1>
          <p className="page-subtitle">
            Your agent workspace is ready. Start a conversation to explore an idea.
          </p>
        </div>
        <div className="overview-header-actions">
          <Button
            className="secondary-button"
            onClick={onRefresh}
            disabled={healthLoading}
          >
            <RefreshCw size={14} className={healthLoading ? 'refresh-spinning' : ''} />
            Refresh dashboard
          </Button>
          <div className="environment-pill">
            <span className="online-dot" />
            Development workspace
          </div>
        </div>
      </header>

      <section className="welcome-panel">
        <div className="welcome-copy">
          <div className="welcome-tag"><SparkleMark /> AGENT COORDINATION</div>
          <h2>Four specialists.<br />One clear decision.</h2>
          <p>
            Planning, research, analysis, and decision agents collaborate on
            your request and share their evidence.
          </p>
          <Button className="primary-button" onClick={() => onNavigate('chat')}>
            Start a conversation <ArrowRight size={16} />
          </Button>
        </div>
        <div className="welcome-status">
          <div className="welcome-agent">
            <span className="welcome-agent-icon"><Bot size={21} /></span>
            <span>
              <small>YOUR AGENTS</small>
              <strong>Coordinated workflow</strong>
            </span>
          </div>
          <div className="welcome-status-row">
            <span>API connection</span>
            <strong className={health ? 'welcome-connected' : 'welcome-disconnected'}>
              <span className="online-dot" />
              {healthLoading ? 'Checking' : health ? 'Connected' : 'Unavailable'}
            </strong>
          </div>
          <div className="welcome-status-row">
            <span>Response mode</span>
            <strong>{health?.provider === 'mock' ? 'Mock · no key required' : health?.provider ?? '—'}</strong>
          </div>
          <div className="welcome-links">
            <Button className="welcome-chat-link" onClick={() => onNavigate('chat')}>
              Open agent chat <ArrowRight size={14} />
            </Button>
            <Button className="welcome-chat-link" onClick={() => onNavigate('tools')}>
              Explore tools <ArrowRight size={14} />
            </Button>
          </div>
        </div>
      </section>

      <section className="metrics-grid" aria-label="Workspace status">
        <article className="metric-card">
          <div className="metric-top">
            <span className="metric-icon purple"><Bot size={18} /></span>
            <span className="metric-label">TOTAL WORKFLOW RUNS</span>
          </div>
          <strong className="metric-value">{analytics?.workflow_runs ?? '—'}</strong>
          <span className="metric-note">Persisted multi-agent workflow runs</span>
        </article>
        <article className="metric-card">
          <div className="metric-top">
            <span className="metric-icon blue"><MessageSquare size={18} /></span>
            <span className="metric-label">SUCCESSFUL WORKFLOWS</span>
          </div>
          <strong className="metric-value">{analytics?.successful_workflows ?? '—'}</strong>
          <span className="metric-note">{messageCount} chat messages in this session</span>
        </article>
        <article className="metric-card">
          <div className="metric-top">
            <span className="metric-icon green"><Radio size={18} /></span>
            <span className="metric-label">FAILED WORKFLOWS</span>
          </div>
          <strong className={`metric-value metric-status ${health ? 'status-ok' : ''}`}>
            {analytics?.failed_workflows ?? '—'}
          </strong>
          <span className="metric-note">
            {healthError ?? 'Persisted failed workflow runs'}
          </span>
          {!health && (
            <button className="text-button" onClick={onRefresh} disabled={healthLoading}>
              Retry connection
            </button>
          )}
        </article>
        <article className="metric-card">
          <div className="metric-top">
            <span className="metric-icon amber"><ShieldCheck size={18} /></span>
            <span className="metric-label">ACTIVE AGENTS</span>
          </div>
          <strong className="metric-value provider-value">
            {agentsLoading || agentsError ? '—' : agents.filter((agent) => agent.status === 'active').length}
          </strong>
          <span className="metric-note">
            {agentsError ? 'Agent status is unavailable.' : 'Planning · Research · Analysis · Decision'}
          </span>
        </article>
      </section>

      <section className="surface-card overview-recent">
        <header className="section-title-row">
          <div><p className="eyebrow">LIVE APPLICATION DATA</p><h2>Recent workflow activity</h2></div>
          <Button className="text-button" onClick={() => onNavigate('history')}>View history <ArrowRight size={13} /></Button>
        </header>
        {recentRuns.length ? recentRuns.slice(0, 5).map((run) => (
          <div className="overview-activity-row" key={run.id}>
            {run.status === 'completed' ? <CheckCircle2 size={15} /> : run.status === 'failed' ? <CircleAlert size={15} /> : <Workflow size={15} />}
            <span><strong>{run.workflow_type.replaceAll('_', ' ')}</strong><small>{run.objective}</small></span>
            <em>{run.status.replaceAll('_', ' ')}</em>
          </div>
        )) : <div className="empty-panel">{healthError ? 'Workflow analytics are unavailable.' : 'No workflow activity has been recorded yet.'}</div>}
      </section>

      <section className="foundation-note">
        <div className="note-icon"><ShieldCheck size={19} /></div>
        <div>
          <strong>Built to start safely</strong>
          <p>
            Mock mode is enabled by default. Responses are clearly identified as
            demo output. Only explicitly selected, validated tools are run, and
            each execution is recorded in the tool history.
          </p>
          <Button className="overview-tools-link" onClick={() => onNavigate('tools')}>
            Manage tool integrations <ArrowRight size={14} />
          </Button>
          <Button className="overview-tools-link" onClick={() => onNavigate('agents')}>
            Monitor agent activity <ArrowRight size={14} />
          </Button>
          <Button className="overview-tools-link" onClick={() => onNavigate('memory')}>
            Review saved memory <ArrowRight size={14} />
          </Button>
        </div>
      </section>
    </main>
  )
}

function SparkleMark() {
  return <span aria-hidden="true">✦</span>
}
