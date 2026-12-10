import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import type { LongTermMemory } from './types/chat'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('agent platform', () => {
  it('refreshes persisted dashboard metrics on request', async () => {
    let analyticsCalls = 0
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation(async (input: RequestInfo | URL) => {
        const url = String(input)
        if (url.endsWith('/api/health')) {
          return new Response(JSON.stringify({
            status: 'ok',
            service: 'AI Agent Coordination & Decision Engine',
            provider: 'mock',
            agent_name: 'Foundation Agent',
          }), { status: 200, headers: { 'Content-Type': 'application/json' } })
        }
        if (url.endsWith('/api/analytics/overview')) {
          analyticsCalls += 1
          const workflowRuns = analyticsCalls === 1 ? 0 : 3
          return new Response(JSON.stringify({
            workflow_runs: workflowRuns,
            workflow_status_counts: { completed: workflowRuns },
            successful_workflows: workflowRuns,
            failed_workflows: 0,
            active_workflows: 0,
            average_step_duration_ms: 5,
            recent_runs: [],
          }), { status: 200, headers: { 'Content-Type': 'application/json' } })
        }
        if (url.endsWith('/api/agents')) {
          return new Response('[]', {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          })
        }
        return new Response('[]', {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      }),
    )

    const user = userEvent.setup()
    render(<App />)
    const totalRunsMetric = screen.getByText('TOTAL WORKFLOW RUNS').closest('article')
    if (!totalRunsMetric) throw new Error('Dashboard total-runs metric was not rendered.')
    expect(await within(totalRunsMetric).findByText('0')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Refresh dashboard' }))
    expect(await within(totalRunsMetric).findByText('3')).toBeInTheDocument()
    expect(analyticsCalls).toBe(2)
  })

  it('shows workspace status and opens the chat empty state', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            status: 'ok',
            service: 'AI Agent Coordination & Decision Engine',
            provider: 'mock',
            agent_name: 'Foundation Agent',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      ),
    )

    const user = userEvent.setup()
    render(<App />)
    expect(await screen.findByText('Persisted multi-agent workflow runs')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'AI Agent Chat' }))
    expect(screen.getByText('What would you like to work through?')).toBeInTheDocument()
  })

  it('submits a message, shows the reply and clears the conversation', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation(async (input: RequestInfo | URL) => {
        if (String(input).endsWith('/api/health')) {
          return new Response(
            JSON.stringify({
              status: 'ok',
              service: 'AI Agent Coordination & Decision Engine',
              provider: 'mock',
              agent_name: 'Foundation Agent',
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          )
        }
        return new Response(
          JSON.stringify({
            reply: '[Mock response] Start by defining the outcome.',
            agent_name: 'Foundation Agent',
            provider: 'mock',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        )
      }),
    )

    const user = userEvent.setup()
    render(<App />)
    await user.click(screen.getByRole('button', { name: 'AI Agent Chat' }))
    await user.type(
      screen.getByRole('textbox', { name: 'Your message' }),
      'Help with my project plan',
    )
    await user.click(screen.getByRole('button', { name: 'Send message' }))

    expect(await screen.findByText('[Mock response] Start by defining the outcome.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Clear conversation/ }))
    await waitFor(() => {
      expect(screen.getByText('What would you like to work through?')).toBeInTheDocument()
    })
  })

  it('surfaces API errors in the chat', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation(async (input: RequestInfo | URL) => {
        if (String(input).endsWith('/api/health')) {
          return new Response(
            JSON.stringify({
              status: 'ok',
              service: 'AI Agent Coordination & Decision Engine',
              provider: 'mock',
              agent_name: 'Foundation Agent',
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          )
        }
        return new Response(JSON.stringify({ detail: 'Provider is unavailable.' }), {
          status: 502,
          headers: { 'Content-Type': 'application/json' },
        })
      }),
    )

    const user = userEvent.setup()
    render(<App />)
    await user.click(screen.getByRole('button', { name: 'AI Agent Chat' }))
    await user.type(screen.getByRole('textbox', { name: 'Your message' }), 'Hello')
    await user.click(screen.getByRole('button', { name: 'Send message' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Provider is unavailable.')
  })

  it('shows a loading state while the agent is responding', async () => {
    let resolveChat!: (response: Response) => void
    const pendingChat = new Promise<Response>((resolve) => {
      resolveChat = resolve
    })
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation(async (input: RequestInfo | URL) => {
        if (String(input).endsWith('/api/health')) {
          return new Response(
            JSON.stringify({
              status: 'ok',
              service: 'AI Agent Coordination & Decision Engine',
              provider: 'mock',
              agent_name: 'Foundation Agent',
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          )
        }
        if (String(input).endsWith('/api/analytics/overview')) {
          return new Response(JSON.stringify({
            workflow_runs: 0,
            workflow_status_counts: {},
            successful_workflows: 0,
            failed_workflows: 0,
            active_workflows: 0,
            average_step_duration_ms: null,
            recent_runs: [],
          }), { status: 200, headers: { 'Content-Type': 'application/json' } })
        }
        if (String(input).endsWith('/api/agents')) {
          return new Response(JSON.stringify([]), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          })
        }
        return pendingChat
      }),
    )

    const user = userEvent.setup()
    render(<App />)
    await user.click(screen.getByRole('button', { name: 'AI Agent Chat' }))
    await user.type(screen.getByRole('textbox', { name: 'Your message' }), 'Think this through')
    await user.click(screen.getByRole('button', { name: 'Send message' }))
    expect(screen.getByRole('status', { name: 'Agent is responding' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Clear conversation/ })).toBeDisabled()

    resolveChat(
      new Response(
        JSON.stringify({
          reply: '[Mock response] Here is a starting point.',
          agent_name: 'Foundation Agent',
          provider: 'mock',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    )
    expect(await screen.findByText('[Mock response] Here is a starting point.')).toBeInTheDocument()
  })

  it('loads tools, runs the calculator, and refreshes execution history', async () => {
    const execution = {
      id: 'run-1',
      tool_name: 'calculator',
      status: 'success',
      input: { expression: '2 + 3' },
      output: { expression: '2 + 3', result: 5, formatted_result: '5' },
      error: null,
      duration_ms: 2,
      attempts: 1,
      created_at: '2026-11-05T05:00:00+00:00',
    }
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input)
        if (url.endsWith('/api/health')) {
          return new Response(
            JSON.stringify({
              status: 'ok',
              service: 'AI Agent Coordination & Decision Engine',
              provider: 'mock',
              agent_name: 'Foundation Agent',
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          )
        }
        if (url.endsWith('/api/tools') && !url.includes('/executions')) {
          return new Response(
            JSON.stringify([
              {
                name: 'calculator',
                description: 'Safely evaluates arithmetic.',
                status: 'available',
                status_message: null,
                input_schema: {
                  properties: {
                    expression: { type: 'string', title: 'Expression' },
                  },
                  required: ['expression'],
                },
              },
            ]),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          )
        }
        if (url.includes('/api/tools/executions')) {
          return new Response(
            JSON.stringify(init?.method === 'POST' ? [execution] : []),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          )
        }
        if (url.endsWith('/calculator/execute')) {
          expect(JSON.parse(String(init?.body))).toEqual({
            input: { expression: '2 + 3' },
          })
          return new Response(JSON.stringify(execution), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          })
        }
        return new Response(JSON.stringify({ detail: 'Unexpected API call.' }), {
          status: 404,
          headers: { 'Content-Type': 'application/json' },
        })
      }),
    )

    const user = userEvent.setup()
    render(<App />)
    await user.click(screen.getByRole('button', { name: 'Tool Integration' }))
    expect(await screen.findByText('Safely evaluates arithmetic.')).toBeInTheDocument()
    await user.type(screen.getByRole('textbox', { name: 'Expression *' }), '2 + 3')
    await user.click(screen.getByRole('button', { name: 'Run tool' }))

    expect(await screen.findByText('Execution succeeded')).toBeInTheDocument()
    expect(screen.getByText(/"result": 5/)).toBeInTheDocument()
    expect(screen.getByText('1 recent')).toBeInTheDocument()
  })

  it('displays tool execution activity attached to an AI chat response', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation(async (input: RequestInfo | URL) => {
        if (String(input).endsWith('/api/health')) {
          return new Response(
            JSON.stringify({
              status: 'ok',
              service: 'AI Agent Coordination & Decision Engine',
              provider: 'mock',
              agent_name: 'Foundation Agent',
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          )
        }
        return new Response(
          JSON.stringify({
            reply: '[Mock response] The calculation is complete.',
            agent_name: 'Foundation Agent',
            provider: 'mock',
            tool_executions: [{
              id: 'run-chat-1',
              tool_name: 'calculator',
              status: 'success',
              input: { expression: '6 * 7' },
              output: { result: 42 },
              error: null,
              duration_ms: 1,
              attempts: 1,
              created_at: '2026-11-05T05:00:00+00:00',
            }],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        )
      }),
    )

    const user = userEvent.setup()
    render(<App />)
    await user.click(screen.getByRole('button', { name: 'AI Agent Chat' }))
    await user.type(
      screen.getByRole('textbox', { name: 'Your message' }),
      'Calculate 6 * 7',
    )
    await user.click(screen.getByRole('button', { name: 'Send message' }))

    expect(await screen.findByTestId('chat-tool-activity')).toHaveTextContent('calculator')
    expect(screen.getByTestId('chat-tool-activity')).toHaveTextContent('"result": 42')
  })

  it('surfaces tool registry and execution API errors', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation(async (input: RequestInfo | URL) => {
        const url = String(input)
        if (url.endsWith('/api/health')) {
          return new Response(
            JSON.stringify({
              status: 'ok',
              service: 'AI Agent Coordination & Decision Engine',
              provider: 'mock',
              agent_name: 'Foundation Agent',
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          )
        }
        if (url.endsWith('/api/tools') && !url.includes('/executions')) {
          return new Response(
            JSON.stringify([
              {
                name: 'calculator',
                description: 'Safely evaluates arithmetic.',
                status: 'available',
                status_message: null,
                input_schema: {
                  properties: {
                    expression: { type: 'string', title: 'Expression' },
                  },
                  required: ['expression'],
                },
              },
            ]),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          )
        }
        if (url.includes('/api/tools/executions')) {
          return new Response('[]', {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          })
        }
        return new Response(
          JSON.stringify({ detail: 'Expression cannot be evaluated.' }),
          { status: 422, headers: { 'Content-Type': 'application/json' } },
        )
      }),
    )

    const user = userEvent.setup()
    render(<App />)
    await user.click(screen.getByRole('button', { name: 'Tool Integration' }))
    await screen.findByText('Safely evaluates arithmetic.')
    await user.type(
      screen.getByRole('textbox', { name: 'Expression *' }),
      '1 / 0',
    )
    await user.click(screen.getByRole('button', { name: 'Run tool' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Expression cannot be evaluated.',
    )
  })

  it('renders nullable enum schemas as filters and omits empty optional values', async () => {
    let sentPayload: unknown
    const execution = {
      id: 'database-run',
      tool_name: 'database_query',
      status: 'success',
      input: { resource: 'tasks', action: 'list', status: 'completed', limit: 20 },
      output: { resource: 'tasks', action: 'list', count: 0, records: [] },
      error: null,
      duration_ms: 1,
      attempts: 1,
      created_at: '2026-11-05T05:00:00+00:00',
    }
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input)
        if (url.endsWith('/api/health')) {
          return new Response(
            JSON.stringify({
              status: 'ok',
              service: 'AI Agent Coordination & Decision Engine',
              provider: 'mock',
              agent_name: 'Foundation Agent',
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          )
        }
        if (url.endsWith('/api/tools') && !url.includes('/executions')) {
          return new Response(
            JSON.stringify([{
              name: 'database_query',
              description: 'Reads permitted business task records.',
              status: 'available',
              status_message: null,
              input_schema: {
                properties: {
                  resource: { const: 'tasks', default: 'tasks', title: 'Resource', type: 'string' },
                  action: { default: 'list', enum: ['list', 'count'], title: 'Action', type: 'string' },
                  status: {
                    anyOf: [
                      { enum: ['open', 'in_progress', 'completed', 'cancelled'], type: 'string' },
                      { type: 'null' },
                    ],
                    default: null,
                    title: 'Status',
                  },
                  limit: { default: 20, minimum: 1, maximum: 100, title: 'Limit', type: 'integer' },
                },
                required: [],
              },
            }]),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          )
        }
        if (url.includes('/api/tools/executions')) {
          return new Response('[]', {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          })
        }
        sentPayload = JSON.parse(String(init?.body))
        return new Response(JSON.stringify(execution), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      }),
    )

    const user = userEvent.setup()
    render(<App />)
    await user.click(screen.getByRole('button', { name: 'Tool Integration' }))
    await screen.findByText('Reads permitted business task records.')

    expect(screen.getByRole('textbox', { name: 'Resource' })).toHaveValue('tasks')
    expect(screen.getByRole('textbox', { name: 'Resource' })).toHaveAttribute('readonly')
    const status = screen.getByRole('combobox', { name: 'Status' })
    expect(status).toHaveValue('')
    await user.selectOptions(status, 'completed')
    await user.click(screen.getByRole('button', { name: 'Run tool' }))

    expect(await screen.findByText('Execution succeeded')).toBeInTheDocument()
    expect(sentPayload).toEqual({
      input: { resource: 'tasks', action: 'list', status: 'completed', limit: 20 },
    })
  })

  it('loads agent monitoring, collaboration traces, and searchable memory controls', async () => {
    const now = '2026-11-05T05:00:00+00:00'
    const agents = [
      ['planning', 'Planning Agent'],
      ['research', 'Research Agent'],
      ['analysis', 'Analysis Agent'],
      ['decision', 'Decision Agent'],
    ].map(([id, name]) => ({
      id,
      name,
      responsibility: `${name} responsibility.`,
      status: 'active',
      execution_count: 1,
      last_activity: now,
    }))
    const activities = agents.map((agent, index) => ({
      id: `step-${index}`,
      workflow_id: 'workflow-1',
      agent_id: agent.id,
      status: 'completed',
      input: {},
      output: {
        agent_id: agent.id,
        agent_name: agent.name,
        summary: `${agent.name} completed its step.`,
        handoff_to: index < 3 ? [agents[index + 1].id] : [],
        output: { detail: `${agent.name} structured output` },
      },
      error: null,
      started_at: now,
      completed_at: now,
    }))
    const workflow = {
      id: 'workflow-1',
      conversation_id: 'conversation-1',
      objective: 'Plan a product launch',
      status: 'completed',
      result: { recommendation: 'Run a limited pilot.' },
      error: null,
      started_at: now,
      completed_at: now,
      activities,
    }
    const conversation = {
      id: 'conversation-1',
      title: 'Product launch discussion',
      turn_count: 2,
      created_at: now,
      updated_at: now,
      messages: [
        { id: 'turn-1', role: 'user', content: 'Plan a launch', created_at: now },
        { id: 'turn-2', role: 'assistant', content: 'Run a pilot.', created_at: now },
      ],
    }
    let memories: LongTermMemory[] = [{
      id: 'memory-1',
      content: 'The product launch requires accessibility review.',
      category: 'knowledge',
      source: 'user',
      conversation_id: null,
      metadata: {},
      created_at: now,
      relevance: 0.9,
    }]
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input)
        const method = init?.method ?? 'GET'
        if (url.endsWith('/api/health')) {
          return new Response(
            JSON.stringify({
              status: 'ok',
              service: 'AI Agent Coordination & Decision Engine',
              provider: 'mock',
              agent_name: 'Agent Coordination System',
              agent_count: 4,
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          )
        }
        if (url.endsWith('/api/agents')) {
          return new Response(JSON.stringify(agents), { status: 200 })
        }
        if (url.includes('/api/agents/activity')) {
          return new Response(JSON.stringify(activities), { status: 200 })
        }
        if (url.includes('/api/agents/executions')) {
          return new Response(JSON.stringify([workflow]), { status: 200 })
        }
        if (url.startsWith('/api/memory/conversations?')) {
          return new Response(JSON.stringify([{
            id: conversation.id,
            title: conversation.title,
            turn_count: conversation.turn_count,
            created_at: conversation.created_at,
            updated_at: conversation.updated_at,
          }]), { status: 200 })
        }
        if (url.includes('/api/memory/conversations/conversation-1')) {
          return method === 'DELETE'
            ? new Response(JSON.stringify({ deleted: true }), { status: 200 })
            : new Response(JSON.stringify(conversation), { status: 200 })
        }
        if (url.startsWith('/api/memory/knowledge') && method === 'POST') {
          const created = {
            id: 'memory-2',
            content: JSON.parse(String(init?.body)).content,
            category: 'knowledge',
            source: 'user',
            conversation_id: null,
            metadata: {},
            created_at: now,
            relevance: null,
          }
          memories = [created, ...memories]
          return new Response(JSON.stringify(created), { status: 201 })
        }
        if (url.includes('/api/memory/knowledge/memory-1') && method === 'DELETE') {
          memories = memories.filter((item) => item.id !== 'memory-1')
          return new Response(JSON.stringify({ deleted: true }), { status: 200 })
        }
        if (url.startsWith('/api/memory/knowledge')) {
          return new Response(JSON.stringify({ memories }), { status: 200 })
        }
        return new Response(JSON.stringify({ detail: 'Unexpected API call.' }), {
          status: 404,
          headers: { 'Content-Type': 'application/json' },
        })
      }),
    )

    const user = userEvent.setup()
    render(<App />)
    await user.click(screen.getByRole('button', { name: 'Agent Management' }))
    expect(await screen.findByText('Planning Agent responsibility.')).toBeInTheDocument()
    expect(screen.getByText('Research Agent responsibility.')).toBeInTheDocument()
    expect(screen.getByText('Recent agent activity')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Collaboration' }))
    expect(await screen.findAllByText('Plan a product launch')).not.toHaveLength(0)
    await user.click(screen.getAllByText('View intermediate output')[1])
    expect(screen.getByText(/Research Agent structured output/)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Memory Management' }))
    expect(await screen.findByText('Product launch discussion')).toBeInTheDocument()
    expect(screen.getByText(/accessibility review/)).toBeInTheDocument()
    await user.click(screen.getAllByRole('button', { name: /Product launch discussion/ })[0])
    expect(await screen.findByText('Run a pilot.')).toBeInTheDocument()
    await user.type(
      screen.getByRole('textbox', { name: 'Knowledge to remember' }),
      'The executive review is next week.',
    )
    await user.click(screen.getByRole('button', { name: 'Save knowledge' }))
    expect(await screen.findAllByText(/executive review is next week/)).not.toHaveLength(0)

    const search = screen.getByRole('textbox', { name: 'Search saved memories' })
    await user.type(search, 'accessibility')
    await user.click(screen.getByRole('button', { name: 'Search' }))
    expect(await screen.findByText(/accessibility review/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Delete memory: The product launch/ }))
    await user.click(screen.getByRole('button', { name: /Confirm delete memory: The product launch/ }))
    await user.clear(search)
    await user.click(screen.getByRole('button', { name: 'Search' }))
    expect(await screen.findAllByText(/executive review is next week/)).not.toHaveLength(0)
  }, 15_000)
})
