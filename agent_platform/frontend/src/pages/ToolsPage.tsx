import { AlertCircle, Check, Clock3, Play, Plug, RefreshCw, Wrench } from 'lucide-react'
import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Button } from '../components/ui/button'
import { approveToolExecution, executeTool, getToolExecutions, getTools } from '../services/api'
import type { ToolDefinition, ToolExecution } from '../types/chat'

interface ToolPageState {
  tools: ToolDefinition[]
  executions: ToolExecution[]
  loading: boolean
  error: string | null
}

export function ToolsPage({ canApprove = true }: { canApprove?: boolean }) {
  const [state, setState] = useState<ToolPageState>({
    tools: [],
    executions: [],
    loading: true,
    error: null,
  })

  const refresh = useCallback(async () => {
    setState((current) => ({ ...current, loading: true, error: null }))
    try {
      const [tools, executions] = await Promise.all([getTools(), getToolExecutions()])
      setState({ tools, executions, loading: false, error: null })
    } catch (error) {
      setState((current) => ({
        ...current,
        loading: false,
        error: error instanceof Error ? error.message : 'Could not load tools.',
      }))
    }
  }, [])

  useEffect(() => {
    void refresh()
  }, [refresh])

  function onExecuted(execution: ToolExecution) {
    setState((current) => ({
      ...current,
      executions: [execution, ...current.executions.filter((item) => item.id !== execution.id)],
    }))
  }

  return (
    <main className="page-content tools-page">
      <header className="page-heading">
        <div>
          <p className="eyebrow">WORKSPACE / INTEGRATIONS</p>
          <h1>Tool Integration</h1>
          <p className="page-subtitle">
            Run validated tools, inspect results, and review execution activity.
          </p>
        </div>
        <Button
          className="secondary-button tools-refresh"
          onClick={() => void refresh()}
          disabled={state.loading}
          aria-label="Refresh tools"
        >
          <RefreshCw size={15} className={state.loading ? 'refresh-spinning' : ''} />
          Refresh
        </Button>
      </header>

      {state.error && (
        <div className="tools-error" role="alert">
          <AlertCircle size={17} />
          <span>{state.error}</span>
          <Button className="text-button" onClick={() => void refresh()}>Retry</Button>
        </div>
      )}

      {state.loading && state.tools.length === 0 ? (
        <section className="tools-loading" role="status">
          <span className="button-spinner" />
          Loading tool registry…
        </section>
      ) : state.tools.length === 0 && !state.error ? (
        <section className="tools-empty">
          <Wrench size={24} />
          <strong>No tools are registered.</strong>
          <span>Refresh to check the backend tool registry.</span>
        </section>
      ) : (
        <>
          <section className="tool-grid" aria-label="Available tools">
            {state.tools.map((tool) => (
              <ToolCard
                key={tool.name}
                tool={tool}
                disabled={state.loading}
                onExecuted={onExecuted}
                canApprove={canApprove}
              />
            ))}
          </section>

          <section className="execution-history">
            <header className="history-heading">
              <div>
                <p className="eyebrow">MONITORING</p>
                <h2>Execution history</h2>
                <p>Persisted tool runs, including unavailable and failed attempts.</p>
              </div>
              <span className="history-count">{state.executions.length} recent</span>
            </header>
            {state.executions.length === 0 ? (
              <div className="history-empty">
                <Clock3 size={18} />
                <span>No tool executions yet. Run a tool above to see its status and result.</span>
              </div>
            ) : (
              <div className="history-list">
                {state.executions.map((execution) => (
                  <ExecutionRow execution={execution} key={execution.id} onResolved={onExecuted} canApprove={canApprove} />
                ))}
              </div>
            )}
          </section>
        </>
      )}
    </main>
  )
}

interface ToolCardProps {
  tool: ToolDefinition
  disabled: boolean
  canApprove: boolean
  onExecuted: (execution: ToolExecution) => void
}

function ToolCard({ tool, disabled, canApprove, onExecuted }: ToolCardProps) {
  const [values, setValues] = useState<Record<string, string>>(() => {
    const defaults: Record<string, string> = {}
    for (const [name, property] of Object.entries(tool.input_schema.properties)) {
      const initialValue = property.default ?? property.const
      if (initialValue !== undefined && initialValue !== null) {
        defaults[name] = String(initialValue)
      }
    }
    if (tool.name === 'enterprise_task') defaults.action = 'create'
    if (tool.name === 'database_query') defaults.action = 'list'
    return defaults
  })
  const [running, setRunning] = useState(false)
  const [execution, setExecution] = useState<ToolExecution | null>(null)
  const [error, setError] = useState<string | null>(null)

  const inputNames = visibleInputs(tool, values)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setRunning(true)
    setError(null)
    setExecution(null)
    const input: Record<string, unknown> = {}
    for (const name of inputNames) {
      const value = values[name]?.trim()
      if (!value) {
        const constant = tool.input_schema.properties[name].const
        if (constant !== undefined) input[name] = constant
        continue
      }

      const property = tool.input_schema.properties[name]
      const type = fieldType(property)
      input[name] = type === 'integer' || type === 'number'
        ? Number(value)
        : value
    }
    try {
      const result = await executeTool(tool.name, input)
      setExecution(result)
      onExecuted(result)
    } catch (requestError) {
      setError(
        requestError instanceof Error ? requestError.message : 'Tool execution failed.',
      )
    } finally {
      setRunning(false)
    }
  }

  async function resolveApproval(decision: 'approve' | 'reject') {
    if (!execution) return
    setRunning(true)
    setError(null)
    try {
      const result = await approveToolExecution(execution.id, decision)
      setExecution(result)
      onExecuted(result)
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Approval action failed.')
    } finally { setRunning(false) }
  }

  return (
    <article className="tool-card">
      <header className="tool-card-heading">
        <span className={`tool-icon tool-icon-${tool.name}`}><Plug size={18} /></span>
        <span className={`tool-status status-${tool.status}`}>
          <span className="tool-status-dot" />
          {tool.status}
        </span>
      </header>
      <h2>{tool.name.replaceAll('_', ' ')}</h2>
      <p className="tool-description">{tool.description}</p>
      {tool.status_message && (
        <p className="tool-status-message">{tool.status_message}</p>
      )}
      <form className="tool-form" onSubmit={(event) => void submit(event)}>
        {inputNames.map((name) => {
          const schema = tool.input_schema.properties[name]
          const required = isRequired(tool, name, values)
          const id = `${tool.name}-${name}`
          const options = enumOptions(schema)
          return (
            <label className="tool-field" htmlFor={id} key={name}>
              <span>{schema.title ?? humanize(name)}{required ? ' *' : ''}</span>
              {options ? (
                <select
                  id={id}
                  value={values[name] ?? ''}
                  onChange={(event) =>
                    setValues((current) => ({ ...current, [name]: event.target.value }))
                  }
                  required={required}
                  disabled={disabled || running}
                >
                  {!required && (
                    <option value="">
                      {name === 'status' ? 'Any status' : `Select ${humanize(name).toLowerCase()}`}
                    </option>
                  )}
                  {options.map((option) => (
                    <option key={option} value={option}>{humanize(option)}</option>
                  ))}
                </select>
              ) : schema.const !== undefined ? (
                <input id={id} type="text" value={String(schema.const)} readOnly />
              ) : fieldType(schema) === 'integer' || fieldType(schema) === 'number' ? (
                <input
                  id={id}
                  type="number"
                  value={values[name] ?? ''}
                  min={schema.minimum}
                  max={schema.maximum}
                  required={required}
                  onChange={(event) =>
                    setValues((current) => ({ ...current, [name]: event.target.value }))
                  }
                  disabled={disabled || running}
                />
              ) : name === 'description' ? (
                <textarea
                  id={id}
                  rows={2}
                  value={values[name] ?? ''}
                  required={required}
                  onChange={(event) =>
                    setValues((current) => ({ ...current, [name]: event.target.value }))
                  }
                  disabled={disabled || running}
                />
              ) : (
                <input
                  id={id}
                  type="text"
                  value={values[name] ?? ''}
                  required={required}
                  maxLength={schema.type === 'string' ? 2000 : undefined}
                  onChange={(event) =>
                    setValues((current) => ({ ...current, [name]: event.target.value }))
                  }
                  disabled={disabled || running}
                />
              )}
              {schema.description && <small>{schema.description}</small>}
            </label>
          )
        })}
        <Button
          className="tool-run-button"
          type="submit"
          disabled={disabled || running || tool.status === 'unavailable'}
        >
          {running ? <span className="button-spinner" /> : <Play size={14} />}
          {running ? 'Running…' : tool.status === 'unavailable' ? 'Not configured' : 'Run tool'}
        </Button>
      </form>

      {error && <div className="tool-result-error" role="alert">{error}</div>}
      {execution && <ExecutionResult execution={execution} busy={running} canApprove={canApprove} onApproval={(decision) => void resolveApproval(decision)} />}
    </article>
  )
}

function visibleInputs(tool: ToolDefinition, values: Record<string, string>): string[] {
  const properties = Object.keys(tool.input_schema.properties)
  if (tool.name !== 'enterprise_task') return properties
  const action = values.action ?? 'create'
  return properties.filter((name) => {
    if (name === 'action') return true
    if (action === 'create') return name === 'title' || name === 'description'
    if (action === 'get') return name === 'task_id'
    if (action === 'update') {
      return name === 'task_id' || name === 'title' || name === 'description' || name === 'status'
    }
    return false
  })
}

function isRequired(
  tool: ToolDefinition,
  name: string,
  values: Record<string, string>,
): boolean {
  if (tool.input_schema.required?.includes(name)) return true
  if (tool.name === 'enterprise_task') {
    if (values.action === 'create' && name === 'title') return true
    if ((values.action === 'get' || values.action === 'update') && name === 'task_id') return true
  }
  return false
}

function enumOptions(
  schema: ToolDefinition['input_schema']['properties'][string],
): string[] | undefined {
  return schema.enum ?? schema.anyOf?.find((option) => option.enum)?.enum
}

function fieldType(
  schema: ToolDefinition['input_schema']['properties'][string],
): string | undefined {
  return schema.type ?? schema.anyOf?.find((option) => option.type !== 'null')?.type
}

function ExecutionResult({
  execution,
  busy,
  canApprove,
  onApproval,
}: {
  execution: ToolExecution
  busy: boolean
  canApprove: boolean
  onApproval: (decision: 'approve' | 'reject') => void
}) {
  if (execution.status === 'pending_approval') {
    return (
      <div className="tool-result tool-result-error" role="status">
        <strong>Human approval required</strong>
        <p>{execution.error}</p>
        {canApprove ? <div className="workflow-action-row">
          <Button className="primary-button" onClick={() => onApproval('approve')} disabled={busy}>Approve & execute</Button>
          <Button className="secondary-button" onClick={() => onApproval('reject')} disabled={busy}>Reject</Button>
        </div> : <p className="approval-notice">Approval requires the configured approver role.</p>}
      </div>
    )
  }
  if (execution.status === 'success') {
    return (
      <div className="tool-result tool-result-success" aria-live="polite">
        <div className="tool-result-heading"><Check size={14} /> Execution succeeded</div>
        <pre>{JSON.stringify(execution.output, null, 2)}</pre>
        <span>{execution.duration_ms} ms · {execution.attempts} attempt(s)</span>
      </div>
    )
  }
  return (
    <div className="tool-result tool-result-error" role="alert">
      <strong>{execution.status === 'unavailable' ? 'Tool unavailable' : 'Execution failed'}</strong>
      <p>{execution.error}</p>
      <span>{execution.duration_ms} ms · {execution.attempts} attempt(s)</span>
    </div>
  )
}

function ExecutionRow({
  execution,
  onResolved,
  canApprove,
}: {
  execution: ToolExecution
  onResolved: (execution: ToolExecution) => void
  canApprove: boolean
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  async function resolve(decision: 'approve' | 'reject') {
    setBusy(true)
    setError(null)
    try { onResolved(await approveToolExecution(execution.id, decision)) }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not resolve approval.') }
    finally { setBusy(false) }
  }
  return (
    <article className="execution-row">
      <span className={`history-status-dot history-${execution.status}`} />
      <div className="execution-main">
        <strong>{humanize(execution.tool_name)}</strong>
        <small>{new Date(execution.created_at).toLocaleString()}</small>
        {execution.error && <p>{execution.error}</p>}
      </div>
      <span className={`history-status history-${execution.status}`}>{execution.status}</span>
      <span className="execution-duration">{execution.duration_ms} ms</span>
      {execution.status === 'pending_approval' && canApprove && <div className="approval-actions">
        <Button className="primary-button" onClick={() => void resolve('approve')} disabled={busy}>Approve</Button>
        <Button className="secondary-button" onClick={() => void resolve('reject')} disabled={busy}>Reject</Button>
      </div>}
      {execution.status === 'pending_approval' && !canApprove && <p className="approval-notice">Approval requires the configured approver role.</p>}
      {error && <small className="error-copy">{error}</small>}
    </article>
  )
}

function humanize(value: string): string {
  return value.replaceAll('_', ' ').replace(/\b\w/g, (letter) => letter.toUpperCase())
}
