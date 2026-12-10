import { Activity, Bot, RefreshCw } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Button } from '../components/ui/button'
import { getAgentActivity, getAgents } from '../services/api'
import type { AgentActivity, AgentDescriptor } from '../types/chat'

export function AgentsPage() {
  const [agents, setAgents] = useState<AgentDescriptor[]>([])
  const [activity, setActivity] = useState<AgentActivity[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  async function refresh() {
    setLoading(true)
    setError(null)
    try {
      const [registeredAgents, recentActivity] = await Promise.all([
        getAgents(),
        getAgentActivity(30),
      ])
      setAgents(registeredAgents)
      setActivity(recentActivity)
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Agent activity could not be loaded.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void refresh()
  }, [])

  return (
    <main className="page-content coordination-page">
      <header className="page-heading">
        <div>
          <p className="eyebrow">WORKSPACE / OPERATIONS</p>
          <h1>Agent Management</h1>
          <p className="page-subtitle">Review each specialist’s responsibility and recorded execution activity.</p>
        </div>
        <Button className="secondary-button" onClick={() => void refresh()} disabled={loading}>
          <RefreshCw size={15} /> Refresh
        </Button>
      </header>

      {error && <div className="error-banner" role="alert">{error}</div>}
      {loading && <div className="coordination-state" role="status">Loading agent registry…</div>}
      {!loading && !error && agents.length === 0 && (
        <div className="coordination-state">No agents are currently registered.</div>
      )}

      <section className="agent-grid" aria-label="Specialized agents">
        {agents.map((agent) => (
          <article className="agent-card" key={agent.id}>
            <div className="agent-card-top">
              <span className="agent-card-icon"><Bot size={19} /></span>
              <span className={`agent-status ${agent.status}`}>
                <i /> {agent.status}
              </span>
            </div>
            <h2>{agent.name}</h2>
            <p>{agent.responsibility}</p>
            <div className="agent-card-metrics">
              <span><strong>{agent.execution_count}</strong> executions</span>
              <span>{agent.last_activity ? new Date(agent.last_activity).toLocaleString() : 'No activity yet'}</span>
            </div>
          </article>
        ))}
      </section>

      <section className="coordination-panel">
        <div className="coordination-section-heading">
          <div>
            <p className="eyebrow">MONITORING</p>
            <h2>Recent agent activity</h2>
          </div>
          <span>{activity.length} events</span>
        </div>
        {activity.length === 0 && !loading ? (
          <div className="coordination-empty"><Activity size={20} /> Agent activity appears here after a chat request.</div>
        ) : (
          <div className="activity-list">
            {activity.map((item) => {
              const output = item.output
              const summary = typeof output?.summary === 'string' ? output.summary : null
              return (
                <article className="activity-row" key={item.id}>
                  <span className={`activity-dot ${item.status}`} />
                  <div className="activity-row-main">
                    <strong>{agentName(item.agent_id)}</strong>
                    <p>{item.error ?? summary ?? 'Agent step recorded.'}</p>
                    <small>{new Date(item.started_at).toLocaleString()}</small>
                  </div>
                  <span className={`agent-step-status ${item.status}`}>{item.status}</span>
                </article>
              )
            })}
          </div>
        )}
      </section>
    </main>
  )
}

function agentName(id: string) {
  return id.split('_').map((part) => part[0]?.toUpperCase() + part.slice(1)).join(' ')
}
