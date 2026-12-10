import { AlertCircle, Check, RefreshCw, ShieldCheck, X } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { Button } from '../components/ui/button'
import {
  approveToolExecution,
  decideWorkflow,
  getToolExecutions,
  getWorkflowRuns,
} from '../services/api'
import type { ToolExecution, WorkflowRun } from '../types/chat'

interface ApprovalInboxPageProps {
  canApprove: boolean
}

export function ApprovalInboxPage({ canApprove }: ApprovalInboxPageProps) {
  const [workflows, setWorkflows] = useState<WorkflowRun[]>([])
  const [toolExecutions, setToolExecutions] = useState<ToolExecution[]>([])
  const [loading, setLoading] = useState(true)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const refresh = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const [workflowRuns, executions] = await Promise.all([
        getWorkflowRuns(100),
        getToolExecutions(100),
      ])
      setWorkflows(workflowRuns.filter((run) => run.status === 'awaiting_approval'))
      setToolExecutions(
        executions.filter((execution) => execution.status === 'pending_approval'),
      )
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not load pending approvals.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { void refresh() }, [refresh])

  async function resolveWorkflow(id: string, decision: 'approve' | 'reject') {
    setBusyId(id)
    setError(null)
    try {
      const updated = await decideWorkflow(id, decision)
      setWorkflows((current) => current.filter((run) => run.id !== updated.id))
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not resolve workflow approval.')
    } finally {
      setBusyId(null)
    }
  }

  async function resolveTool(id: string, decision: 'approve' | 'reject') {
    setBusyId(id)
    setError(null)
    try {
      await approveToolExecution(id, decision)
      setToolExecutions((current) => current.filter((execution) => execution.id !== id))
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not resolve tool approval.')
    } finally {
      setBusyId(null)
    }
  }

  const total = workflows.length + toolExecutions.length
  return (
    <main className="page-content approval-inbox-page">
      <header className="page-heading">
        <div>
          <p className="eyebrow">GOVERNANCE / HUMAN REVIEW</p>
          <h1>Approval Inbox</h1>
          <p className="page-subtitle">Review proposed task mutations before they execute.</p>
        </div>
        <Button className="secondary-button" onClick={() => void refresh()} disabled={loading}>
          <RefreshCw size={14} className={loading ? 'refresh-spinning' : ''} />
          Refresh
        </Button>
      </header>

      {error && <div className="page-alert" role="alert"><AlertCircle size={16} />{error}</div>}
      {!canApprove && (
        <div className="approval-notice">
          <ShieldCheck size={16} /> You can review pending items, but a verified approver role is required to decide them.
        </div>
      )}
      {loading && total === 0 ? (
        <div className="empty-panel" role="status">Loading pending approvals…</div>
      ) : total === 0 ? (
        <div className="empty-panel">No pending approvals. Proposed mutations remain blocked until an approver decides them.</div>
      ) : (
        <section className="surface-card approval-inbox-list" aria-label="Pending approvals">
          <header className="section-title-row">
            <div><p className="eyebrow">PENDING DECISIONS</p><h2>{total} item{total === 1 ? '' : 's'} awaiting review</h2></div>
          </header>
          {workflows.map((run) => (
            <article className="approval-inbox-item" key={`workflow-${run.id}`}>
              <div>
                <p className="eyebrow">WORKFLOW TASK</p>
                <h3>{run.task_title ?? run.objective}</h3>
                <p>{run.objective}</p>
                <small>{run.workflow_type.replaceAll('_', ' ')} · {new Date(run.created_at).toLocaleString()}</small>
              </div>
              <ApprovalActions
                busy={busyId === run.id}
                canApprove={canApprove}
                onDecision={(decision) => void resolveWorkflow(run.id, decision)}
              />
            </article>
          ))}
          {toolExecutions.map((execution) => (
            <article className="approval-inbox-item" key={`tool-${execution.id}`}>
              <div>
                <p className="eyebrow">TOOL TASK</p>
                <h3>{String(execution.input.title ?? 'Proposed task mutation')}</h3>
                <p>{execution.tool_name.replaceAll('_', ' ')}</p>
                <small>{new Date(execution.created_at).toLocaleString()}</small>
              </div>
              <ApprovalActions
                busy={busyId === execution.id}
                canApprove={canApprove}
                onDecision={(decision) => void resolveTool(execution.id, decision)}
              />
            </article>
          ))}
        </section>
      )}
    </main>
  )
}

function ApprovalActions({
  busy,
  canApprove,
  onDecision,
}: {
  busy: boolean
  canApprove: boolean
  onDecision: (decision: 'approve' | 'reject') => void
}) {
  if (!canApprove) return <span className="approval-notice">Approver role required</span>
  return (
    <div className="approval-actions">
      <Button className="secondary-button" onClick={() => onDecision('reject')} disabled={busy}>
        <X size={14} /> Reject
      </Button>
      <Button className="primary-button" onClick={() => onDecision('approve')} disabled={busy}>
        {busy ? <span className="button-spinner" /> : <Check size={14} />} Approve
      </Button>
    </div>
  )
}
