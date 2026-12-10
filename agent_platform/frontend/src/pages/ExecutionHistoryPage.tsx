import { AlertCircle, RefreshCw, Search } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Button } from '../components/ui/button'
import { getToolExecutions, getWorkflowRuns } from '../services/api'
import type { ToolExecution, WorkflowRun } from '../types/chat'

export function ExecutionHistoryPage() {
  const [runs, setRuns] = useState<WorkflowRun[]>([])
  const [tools, setTools] = useState<ToolExecution[]>([])
  const [query, setQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')
  const [kind, setKind] = useState('all')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const refresh = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const [workflowRows, toolRows] = await Promise.all([getWorkflowRuns(100), getToolExecutions(100)])
      setRuns(workflowRows)
      setTools(toolRows)
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not load executions.') }
    finally { setLoading(false) }
  }, [])
  useEffect(() => { void refresh() }, [refresh])
  const statuses = [...new Set([...runs.map((run) => run.status), ...tools.map((tool) => tool.status)])]
  const rows = useMemo(() => [
    ...(kind === 'all' || kind === 'workflow' ? runs.map((run) => ({
      id: run.id, kind: 'workflow', label: run.workflow_type.replaceAll('_', ' '), status: run.status, detail: run.objective, created: run.created_at, duration: run.steps.reduce((total, step) => total + (step.duration_ms ?? 0), 0),
    })) : []),
    ...(kind === 'all' || kind === 'tool' ? tools.map((tool) => ({
      id: tool.id, kind: 'tool', label: tool.tool_name.replaceAll('_', ' '), status: tool.status, detail: tool.error ?? JSON.stringify(tool.input), created: tool.created_at, duration: tool.duration_ms,
    })) : []),
  ].filter((item) =>
    (statusFilter === 'all' || item.status === statusFilter) &&
    `${item.label} ${item.detail}`.toLowerCase().includes(query.toLowerCase()),
  ).sort((a, b) => Date.parse(b.created) - Date.parse(a.created)), [kind, query, runs, statusFilter, tools])

  return (
    <main className="page-content history-page">
      <header className="page-heading"><div><p className="eyebrow">OPERATIONS / AUDIT TRAIL</p><h1>Execution History</h1><p className="page-subtitle">Filter persisted workflow and tool executions, including failures and approval-gated actions.</p></div><Button className="secondary-button" onClick={() => void refresh()} disabled={loading}><RefreshCw size={14} /> Refresh</Button></header>
      {error && <div className="page-alert" role="alert"><AlertCircle size={16} />{error}</div>}
      <section className="surface-card history-filter-panel" aria-label="Execution filters">
        <label className="history-search"><Search size={15} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search objectives, tools, or errors" /></label>
        <label>Type<select value={kind} onChange={(event) => setKind(event.target.value)}><option value="all">All executions</option><option value="workflow">Workflows</option><option value="tool">Tools</option></select></label>
        <label>Status<select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}><option value="all">All statuses</option>{statuses.map((status) => <option key={status}>{status}</option>)}</select></label>
        <span className="history-count">{rows.length} results</span>
      </section>
      <section className="surface-card history-table">
        {loading && rows.length === 0 ? <div className="empty-panel">Loading execution records…</div> :
          rows.length === 0 ? <div className="empty-panel">No records match these filters.</div> :
            <div className="history-table-list">{rows.map((row) => <article className="history-table-row" key={`${row.kind}:${row.id}`}>
              <span className={`history-status-dot history-${row.status}`} />
              <div><strong>{row.label}</strong><p>{row.detail}</p><small>{row.kind} · {new Date(row.created).toLocaleString()} · {row.id.slice(0, 8)}</small></div>
              <span className={`status-pill status-${row.status}`}>{row.status.replaceAll('_', ' ')}</span>
              <strong className="execution-duration">{row.duration} ms</strong>
            </article>)}</div>}
      </section>
    </main>
  )
}
