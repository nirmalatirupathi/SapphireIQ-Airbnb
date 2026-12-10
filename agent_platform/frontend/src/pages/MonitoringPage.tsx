import { AlertCircle, RefreshCw } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { Button } from '../components/ui/button'
import { getAgentActivity, getAgents, getAnalytics, getRequestMetrics, getToolExecutions } from '../services/api'
import type { AgentActivity, AgentDescriptor, AnalyticsOverview, ToolExecution } from '../types/chat'

export function MonitoringPage() {
  const [analytics, setAnalytics] = useState<AnalyticsOverview | null>(null)
  const [agents, setAgents] = useState<AgentDescriptor[]>([])
  const [activity, setActivity] = useState<AgentActivity[]>([])
  const [tools, setTools] = useState<ToolExecution[]>([])
  const [requestMetrics, setRequestMetrics] = useState<{ source: string; sample_count: number; average_duration_ms: number | null } | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const refresh = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const [nextAnalytics, nextAgents, nextActivity, nextTools, nextRequests] = await Promise.all([
        getAnalytics(), getAgents(), getAgentActivity(100), getToolExecutions(100), getRequestMetrics(),
      ])
      setAnalytics(nextAnalytics)
      setAgents(nextAgents)
      setActivity(nextActivity)
      setTools(nextTools)
      setRequestMetrics(nextRequests)
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not load monitoring data.') }
    finally { setLoading(false) }
  }, [])
  useEffect(() => { void refresh() }, [refresh])
  const workflowData = Object.entries(analytics?.workflow_status_counts ?? {}).map(([status, count]) => ({ status: status.replaceAll('_', ' '), count }))
  const toolTotals = Object.values(tools.reduce<Record<string, { tool: string; executions: number }>>((result, execution) => {
    result[execution.tool_name] ??= { tool: execution.tool_name.replaceAll('_', ' '), executions: 0 }
    result[execution.tool_name].executions += 1
    return result
  }, {}))

  return (
    <main className="page-content monitoring-page">
      <header className="page-heading"><div><p className="eyebrow">OPERATIONS / TELEMETRY</p><h1>Monitoring & Analytics</h1><p className="page-subtitle">Live aggregates from persisted workflow, agent, and tool records.</p></div><Button className="secondary-button" onClick={() => void refresh()} disabled={loading}><RefreshCw size={14} className={loading ? 'refresh-spinning' : ''} /> Refresh</Button></header>
      {error && <div className="page-alert" role="alert"><AlertCircle size={16} />{error}</div>}
      <section className="monitor-metrics">
        <Metric label="Workflow runs" value={analytics?.workflow_runs} />
        <Metric label="Successful" value={analytics?.successful_workflows} />
        <Metric label="Failed" value={analytics?.failed_workflows} />
        <Metric label="Active agents" value={agents.filter((agent) => agent.status === 'active').length} />
        <Metric label="Avg. step time" value={analytics?.average_step_duration_ms == null ? '—' : `${analytics.average_step_duration_ms} ms`} />
        <Metric label="API samples" value={requestMetrics?.sample_count} />
      </section>
      {loading && !analytics ? <div className="empty-panel">Loading monitoring aggregates…</div> : (
        <section className="monitor-chart-grid">
          <article className="surface-card chart-card"><h2>Workflow run status</h2>{workflowData.length ? <ResponsiveContainer width="100%" height={250}><BarChart data={workflowData}><CartesianGrid strokeDasharray="3 3" vertical={false} /><XAxis dataKey="status" /><YAxis allowDecimals={false} /><Tooltip /><Bar dataKey="count" fill="#6858df" radius={[5, 5, 0, 0]} /></BarChart></ResponsiveContainer> : <div className="empty-panel">No workflow data has been recorded.</div>}</article>
          <article className="surface-card chart-card"><h2>Tool usage · last 100 records</h2>{toolTotals.length ? <ResponsiveContainer width="100%" height={250}><BarChart data={toolTotals}><CartesianGrid strokeDasharray="3 3" vertical={false} /><XAxis dataKey="tool" /><YAxis allowDecimals={false} /><Tooltip /><Bar dataKey="executions" fill="#3ba87c" radius={[5, 5, 0, 0]} /></BarChart></ResponsiveContainer> : <div className="empty-panel">No tool executions have been recorded.</div>}</article>
        </section>
      )}
      <section className="monitor-lower-grid">
        <article className="surface-card monitor-list"><h2>Agent activity</h2>{activity.slice(0, 12).map((item) => <div className="monitor-row" key={item.id}><span className={`history-status-dot history-${item.status}`} /><span><strong>{item.agent_id}</strong><small>{new Date(item.started_at).toLocaleString()}</small></span><em>{item.status}</em></div>)}{!activity.length && <div className="empty-panel">No agent activity yet.</div>}</article>
        <article className="surface-card monitor-list"><h2>Recent tool activity</h2>{tools.slice(0, 12).map((item) => <div className="monitor-row" key={item.id}><span className={`history-status-dot history-${item.status}`} /><span><strong>{item.tool_name.replaceAll('_', ' ')}</strong><small>{new Date(item.created_at).toLocaleString()} · {item.duration_ms} ms</small></span><em>{item.status}</em></div>)}{!tools.length && <div className="empty-panel">No tool activity yet.</div>}</article>
      </section>
      {requestMetrics && <p className="field-help">API latency: {requestMetrics.average_duration_ms ?? '—'} ms average across {requestMetrics.sample_count} samples. {requestMetrics.source}</p>}
    </main>
  )
}

function Metric({ label, value }: { label: string; value: string | number | undefined }) {
  return <article className="surface-card monitor-metric"><small>{label}</small><strong>{value ?? '—'}</strong></article>
}
