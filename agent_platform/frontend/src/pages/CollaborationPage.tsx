import { ArrowDown, RefreshCw, Workflow } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Button } from '../components/ui/button'
import { getWorkflowExecutions } from '../services/api'
import type { AgentActivity, WorkflowExecution } from '../types/chat'

export function CollaborationPage() {
  const [executions, setExecutions] = useState<WorkflowExecution[]>([])
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const selected = useMemo(
    () => executions.find((execution) => execution.id === selectedId) ?? executions[0] ?? null,
    [executions, selectedId],
  )

  async function refresh() {
    setLoading(true)
    setError(null)
    try {
      const records = await getWorkflowExecutions()
      setExecutions(records)
      if (selectedId && !records.some((record) => record.id === selectedId)) {
        setSelectedId(null)
      }
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Workflow activity could not be loaded.')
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
          <p className="eyebrow">WORKSPACE / ORCHESTRATION</p>
          <h1>Agent Collaboration</h1>
          <p className="page-subtitle">Inspect LangGraph execution order, handoffs, shared context, and final decisions.</p>
        </div>
        <Button className="secondary-button" onClick={() => void refresh()} disabled={loading}>
          <RefreshCw size={15} /> Refresh
        </Button>
      </header>

      {error && <div className="error-banner" role="alert">{error}</div>}
      {loading && <div className="coordination-state" role="status">Loading workflow history…</div>}
      {!loading && executions.length === 0 && !error && (
        <div className="coordination-empty collaboration-empty">
          <Workflow size={25} />
          <h2>No collaborative runs yet</h2>
          <p>Send a request in AI Agent Chat to create a traceable four-agent execution.</p>
        </div>
      )}

      {executions.length > 0 && (
        <div className="collaboration-layout">
          <aside className="workflow-list" aria-label="Workflow executions">
            <h2>Recent executions</h2>
            {executions.map((execution) => (
              <button
                key={execution.id}
                className={`workflow-choice ${selected?.id === execution.id ? 'selected' : ''}`}
                onClick={() => setSelectedId(execution.id)}
              >
                <strong>{execution.objective}</strong>
                <span>{new Date(execution.started_at).toLocaleString()}</span>
                <small className={`agent-step-status ${execution.status}`}>{execution.status.replaceAll('_', ' ')}</small>
              </button>
            ))}
          </aside>

          {selected && (
            <section className="workflow-detail">
              <div className="coordination-section-heading">
                <div>
                  <p className="eyebrow">EXECUTION TRACE</p>
                  <h2>{selected.objective}</h2>
                </div>
                <span className={`agent-step-status ${selected.status}`}>{selected.status.replaceAll('_', ' ')}</span>
              </div>
              <p className="workflow-id">Run {selected.id} · {new Date(selected.started_at).toLocaleString()}</p>
              {selected.error && <div className="error-banner" role="alert">{selected.error}</div>}
              <div className="workflow-timeline">
                {selected.activities.map((item, index) => (
                  <WorkflowStep key={item.id} activity={item} isLast={index === selected.activities.length - 1} />
                ))}
              </div>
              {selected.activities.length === 0 && (
                <div className="coordination-empty">No agent steps were recorded for this execution.</div>
              )}
            </section>
          )}
        </div>
      )}
    </main>
  )
}

function WorkflowStep({ activity, isLast }: { activity: AgentActivity; isLast: boolean }) {
  const result = activity.output
  const structuredOutput = result?.output
  return (
    <article className="workflow-step">
      <div className="workflow-step-rail">
        <span className={`workflow-node ${activity.status}`} />
        {!isLast && <span className="workflow-connector" />}
      </div>
      <div className="workflow-step-content">
        <div className="workflow-step-heading">
          <h3>{typeof result?.agent_name === 'string' ? result.agent_name : activity.agent_id}</h3>
          <span className={`agent-step-status ${activity.status}`}>{activity.status}</span>
          <small>{new Date(activity.started_at).toLocaleTimeString()}</small>
        </div>
        <p>{activity.error ?? (typeof result?.summary === 'string' ? result.summary : 'Agent step completed.')}</p>
        {Array.isArray(result?.handoff_to) && result.handoff_to.length > 0 && (
          <div className="workflow-handoff"><ArrowDown size={13} /> Handoff to {result.handoff_to.join(', ')}</div>
        )}
        {Boolean(structuredOutput) && (
          <details className="workflow-output">
            <summary>View intermediate output</summary>
            <pre>{JSON.stringify(structuredOutput, null, 2)}</pre>
          </details>
        )}
      </div>
    </article>
  )
}
