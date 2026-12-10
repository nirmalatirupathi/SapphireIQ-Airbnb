import { AlertCircle, Check, CircleX, Play, RefreshCw, ShieldCheck } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { Button } from '../components/ui/button'
import {
  cancelWorkflow,
  createWorkflowRun,
  decideWorkflow,
  getWorkflowRuns,
  getWorkflowTemplates,
  retryWorkflow,
} from '../services/api'
import type { WorkflowRun, WorkflowTemplate, WorkflowType } from '../types/chat'

export function WorkflowsPage({ canApprove = true }: { canApprove?: boolean }) {
  const [templates, setTemplates] = useState<WorkflowTemplate[]>([])
  const [runs, setRuns] = useState<WorkflowRun[]>([])
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [workflowType, setWorkflowType] = useState<WorkflowType>('business_research')
  const [objective, setObjective] = useState('')
  const [taskTitle, setTaskTitle] = useState('')
  const [taskDescription, setTaskDescription] = useState('')
  const [loading, setLoading] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const selected = useMemo(
    () => runs.find((run) => run.id === selectedId) ?? runs[0] ?? null,
    [runs, selectedId],
  )

  const refresh = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const [nextTemplates, nextRuns] = await Promise.all([
        getWorkflowTemplates(),
        getWorkflowRuns(),
      ])
      setTemplates(nextTemplates)
      setRuns(nextRuns)
      setSelectedId((id) => id ?? nextRuns[0]?.id ?? null)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not load workflow data.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { void refresh() }, [refresh])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSubmitting(true)
    setError(null)
    try {
      const run = await createWorkflowRun({
        workflow_type: workflowType,
        objective,
        ...(workflowType === 'task_planning_execution'
          ? { task_title: taskTitle, task_description: taskDescription }
          : {}),
        idempotency_key: crypto.randomUUID(),
      })
      setRuns((current) => [run, ...current.filter((item) => item.id !== run.id)])
      setSelectedId(run.id)
      setObjective('')
      setTaskTitle('')
      setTaskDescription('')
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not submit the workflow.')
    } finally {
      setSubmitting(false)
    }
  }

  async function updateRun(action: 'approve' | 'reject' | 'cancel' | 'retry') {
    if (!selected) return
    setSubmitting(true)
    setError(null)
    try {
      const result =
        action === 'approve' || action === 'reject'
          ? await decideWorkflow(selected.id, action)
          : action === 'cancel'
            ? await cancelWorkflow(selected.id)
            : await retryWorkflow(selected.id)
      setRuns((current) => current.map((item) => item.id === result.id ? result : item))
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'The workflow action failed.')
    } finally {
      setSubmitting(false)
    }
  }

  const currentTemplate = templates.find((item) => item.id === workflowType)

  return (
    <main className="page-content workflow-page">
      <header className="page-heading">
        <div>
          <p className="eyebrow">AUTOMATION / ORCHESTRATION</p>
          <h1>Workflow Automation</h1>
          <p className="page-subtitle">Run persisted, multi-agent business workflows. Mutations stop for human approval.</p>
        </div>
        <Button className="secondary-button" onClick={() => void refresh()} disabled={loading}>
          <RefreshCw size={14} className={loading ? 'refresh-spinning' : ''} /> Refresh
        </Button>
      </header>

      {error && <div className="page-alert" role="alert"><AlertCircle size={16} />{error}</div>}

      <section className="automation-layout">
        <article className="surface-card automation-form-card">
          <p className="eyebrow">NEW RUN</p>
          <h2>Start a workflow</h2>
          <form className="automation-form" onSubmit={(event) => void submit(event)}>
            <label>
              Workflow type
              <select value={workflowType} onChange={(event) => setWorkflowType(event.target.value as WorkflowType)}>
                {templates.map((template) => (
                  <option value={template.id} key={template.id}>{template.name}</option>
                ))}
              </select>
            </label>
            {currentTemplate && <p className="field-help">{currentTemplate.description}</p>}
            <label>
              Business objective
              <textarea value={objective} onChange={(event) => setObjective(event.target.value)} minLength={8} maxLength={4000} required rows={4} placeholder="Describe the decision or outcome you need." />
            </label>
            {workflowType === 'task_planning_execution' && (
              <>
                <label>Proposed task title<input value={taskTitle} onChange={(event) => setTaskTitle(event.target.value)} maxLength={200} required /></label>
                <label>Task details<textarea value={taskDescription} onChange={(event) => setTaskDescription(event.target.value)} maxLength={2000} rows={3} /></label>
                <p className="approval-notice"><ShieldCheck size={15} /> Task creation is held until an authorized reviewer approves this run.</p>
              </>
            )}
            <Button className="primary-button" type="submit" disabled={submitting || loading}>
              {submitting ? <span className="button-spinner" /> : <Play size={14} />}
              {submitting ? 'Running…' : 'Submit workflow'}
            </Button>
          </form>
        </article>

        <article className="surface-card workflow-history-card">
          <header className="section-title-row">
            <div><p className="eyebrow">PERSISTED EXECUTIONS</p><h2>Recent workflow runs</h2></div>
            <span className="history-count">{runs.length}</span>
          </header>
          {loading && runs.length === 0 ? <div className="empty-panel">Loading workflow history…</div> :
            runs.length === 0 ? <div className="empty-panel">No workflow runs yet. Submit an objective to begin.</div> :
              <div className="automation-run-list">
                {runs.map((run) => (
                  <button className={`automation-run-choice ${selected?.id === run.id ? 'selected' : ''}`} key={run.id} onClick={() => setSelectedId(run.id)}>
                    <span><strong>{run.objective}</strong><small>{run.workflow_type.replaceAll('_', ' ')} · {new Date(run.created_at).toLocaleString()}</small></span>
                    <span className={`status-pill status-${run.status}`}>{run.status.replaceAll('_', ' ')}</span>
                  </button>
                ))}
              </div>}
        </article>
      </section>

      {selected && <WorkflowRunDetail run={selected} busy={submitting} canApprove={canApprove} onAction={(action) => void updateRun(action)} />}
    </main>
  )
}

function WorkflowRunDetail({
  run,
  busy,
  canApprove,
  onAction,
}: {
  run: WorkflowRun
  busy: boolean
  canApprove: boolean
  onAction: (action: 'approve' | 'reject' | 'cancel' | 'retry') => void
}) {
  const result = run.result ?? {}
  const recommendation = result.recommendation as Record<string, unknown> | undefined
  const taskExecution = result.task_execution as Record<string, unknown> | undefined
  return (
    <section className="surface-card workflow-run-detail">
      <header className="section-title-row">
        <div><p className="eyebrow">RUN DETAIL · v{run.definition_version}</p><h2>{run.objective}</h2></div>
        <span className={`status-pill status-${run.status}`}>{run.status.replaceAll('_', ' ')}</span>
      </header>
      {run.error && <p className="page-alert"><AlertCircle size={15} />{run.error}</p>}
      <div className="workflow-agent-steps">
        {run.steps.map((step) => (
          <article className="workflow-agent-step" key={step.id}>
            <div className="step-bullet">{step.status === 'completed' ? <Check size={13} /> : <CircleX size={13} />}</div>
            <div>
              <div className="step-title"><strong>{step.step_key.replaceAll('_', ' ')}</strong><span className={`status-pill status-${step.status}`}>{step.status}</span></div>
              <small>{step.duration_ms ?? '—'} ms · attempt {step.attempt}</small>
              {step.error && <p className="error-copy">{step.error}</p>}
              {step.output && <details><summary>Intermediate output</summary><pre>{JSON.stringify(step.output, null, 2)}</pre></details>}
            </div>
          </article>
        ))}
      </div>
      {recommendation && (
        <div className="decision-summary">
          <p className="eyebrow">DECISION INTELLIGENCE · {String(recommendation.confidence ?? '—')} confidence</p>
          <h3>{String(recommendation.recommendation ?? 'No recommendation available')}</h3>
          <p>{String(recommendation.final_response ?? '')}</p>
          {Array.isArray(recommendation.risks) && recommendation.risks.length > 0 && <p><strong>Risks:</strong> {recommendation.risks.join(' ')}</p>}
          {Array.isArray(recommendation.alternatives) && (
            <div className="alternative-grid">{recommendation.alternatives.map((item, index) => {
              const alternative = item as Record<string, unknown>
              return <article key={index}><strong>{String(alternative.option)}</strong><p>{String(alternative.basis)}</p></article>
            })}</div>
          )}
        </div>
      )}
      {taskExecution && <div className="success-panel"><Check size={16} /> Approved task action completed and recorded.</div>}
      <div className="workflow-action-row">
        {run.status === 'awaiting_approval' && canApprove && <>
          <Button className="primary-button" onClick={() => onAction('approve')} disabled={busy}><ShieldCheck size={14} /> Approve & execute</Button>
          <Button className="secondary-button" onClick={() => onAction('reject')} disabled={busy}>Reject</Button>
        </>}
        {run.status === 'awaiting_approval' && !canApprove && <p className="approval-notice">Approval requires the configured approver role.</p>}
        {['queued', 'running', 'awaiting_approval'].includes(run.status) && <Button className="secondary-button" onClick={() => onAction('cancel')} disabled={busy}>Cancel</Button>}
        {['failed', 'interrupted'].includes(run.status) && <Button className="secondary-button" onClick={() => onAction('retry')} disabled={busy}><RefreshCw size={14} /> Retry</Button>}
      </div>
    </section>
  )
}
