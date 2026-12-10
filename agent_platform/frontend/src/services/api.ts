import type {
  ApiChatMessage,
  AgentActivity,
  AgentDescriptor,
  AnalyticsOverview,
  ChatResponse,
  ConversationDetail,
  ConversationSummary,
  HealthResponse,
  LongTermMemory,
  DecisionRecord,
  OperationsStatus,
  RuntimeSettings,
  ToolDefinition,
  ToolExecution,
  WorkflowExecution,
  WorkflowRun,
  WorkflowTemplate,
  WorkflowType,
} from '../types/chat'
import { getAccessToken } from './auth'

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response
  let accessToken: string | null
  try {
    accessToken = await getAccessToken()
  } catch (error) {
    throw error instanceof Error ? error : new Error('Authentication is required.')
  }
  try {
    response = await fetch(path, {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
        ...init?.headers,
      },
    })
  } catch {
    throw new Error('Cannot reach the agent API. Check that the backend is running.')
  }

  if (!response.ok) {
    const body: unknown = await response.json().catch(() => null)
    const detail =
      typeof body === 'object' &&
      body !== null &&
      'detail' in body &&
      typeof body.detail === 'string'
        ? body.detail
        : `The request failed (${response.status}).`
    throw new Error(detail)
  }

  return (await response.json()) as T
}

export function getHealth(): Promise<HealthResponse> {
  return request<HealthResponse>('/api/health')
}

export function sendChat(
  message: string,
  history: ApiChatMessage[],
  conversationId?: string | null,
): Promise<ChatResponse> {
  return request<ChatResponse>('/api/chat', {
    method: 'POST',
    body: JSON.stringify({ message, history, conversation_id: conversationId ?? null }),
  })
}

export function getTools(): Promise<ToolDefinition[]> {
  return request<ToolDefinition[]>('/api/tools')
}

export function executeTool(
  name: string,
  input: Record<string, unknown>,
): Promise<ToolExecution> {
  return request<ToolExecution>(`/api/tools/${encodeURIComponent(name)}/execute`, {
    method: 'POST',
    body: JSON.stringify({ input }),
  })
}

export function getToolExecutions(limit = 50): Promise<ToolExecution[]> {
  return request<ToolExecution[]>(`/api/tools/executions?limit=${limit}`)
}

export function approveToolExecution(
  id: string,
  decision: 'approve' | 'reject',
): Promise<ToolExecution> {
  return request<ToolExecution>(`/api/tools/executions/${encodeURIComponent(id)}/approval`, {
    method: 'POST',
    body: JSON.stringify({ decision }),
  })
}

export function getWorkflowTemplates(): Promise<WorkflowTemplate[]> {
  return request<WorkflowTemplate[]>('/api/workflows/templates')
}

export function getWorkflowRuns(limit = 50): Promise<WorkflowRun[]> {
  return request<WorkflowRun[]>(`/api/workflows/runs?limit=${limit}`)
}

export function createWorkflowRun(input: {
  workflow_type: WorkflowType
  objective: string
  task_title?: string
  task_description?: string
  idempotency_key?: string
}): Promise<WorkflowRun> {
  return request<WorkflowRun>('/api/workflows/runs', {
    method: 'POST',
    body: JSON.stringify(input),
  })
}

export function decideWorkflow(
  id: string,
  decision: 'approve' | 'reject',
  note?: string,
): Promise<WorkflowRun> {
  return request<WorkflowRun>(`/api/workflows/runs/${encodeURIComponent(id)}/approval`, {
    method: 'POST',
    body: JSON.stringify({ decision, note }),
  })
}

export function retryWorkflow(id: string): Promise<WorkflowRun> {
  return request<WorkflowRun>(`/api/workflows/runs/${encodeURIComponent(id)}/retry`, {
    method: 'POST',
  })
}

export function cancelWorkflow(id: string): Promise<WorkflowRun> {
  return request<WorkflowRun>(`/api/workflows/runs/${encodeURIComponent(id)}/cancel`, {
    method: 'POST',
  })
}

export function getDecisions(limit = 50): Promise<DecisionRecord[]> {
  return request<DecisionRecord[]>(`/api/decisions?limit=${limit}`)
}

export function getAnalytics(): Promise<AnalyticsOverview> {
  return request<AnalyticsOverview>('/api/analytics/overview')
}

export function getRequestMetrics(): Promise<{
  source: string
  sample_count: number
  average_duration_ms: number | null
  recent: Array<Record<string, string | number>>
}> {
  return request('/api/monitoring/request-metrics')
}

export function getRuntimeSettings(): Promise<RuntimeSettings> {
  return request<RuntimeSettings>('/api/settings')
}

export function getOperationsStatus(): Promise<OperationsStatus> {
  return request<OperationsStatus>('/api/operations/status')
}

export function getAgents(): Promise<AgentDescriptor[]> {
  return request<AgentDescriptor[]>('/api/agents')
}

export function getAgentActivity(limit = 100): Promise<AgentActivity[]> {
  return request<AgentActivity[]>(`/api/agents/activity?limit=${limit}`)
}

export function getWorkflowExecutions(limit = 20): Promise<WorkflowExecution[]> {
  return request<WorkflowExecution[]>(`/api/agents/executions?limit=${limit}`)
}

export function getConversations(limit = 50): Promise<ConversationSummary[]> {
  return request<ConversationSummary[]>(`/api/memory/conversations?limit=${limit}`)
}

export function getConversation(id: string): Promise<ConversationDetail> {
  return request<ConversationDetail>(`/api/memory/conversations/${encodeURIComponent(id)}`)
}

export function deleteConversation(id: string): Promise<{ deleted: boolean }> {
  return request<{ deleted: boolean }>(
    `/api/memory/conversations/${encodeURIComponent(id)}`,
    { method: 'DELETE' },
  )
}

export function getMemories(query = ''): Promise<{ memories: LongTermMemory[] }> {
  const search = query.trim()
  return request<{ memories: LongTermMemory[] }>(
    `/api/memory/knowledge${search ? `?q=${encodeURIComponent(search)}` : ''}`,
  )
}

export function createMemory(content: string): Promise<LongTermMemory> {
  return request<LongTermMemory>('/api/memory/knowledge', {
    method: 'POST',
    body: JSON.stringify({ content }),
  })
}

export function deleteMemory(id: string): Promise<{ deleted: boolean }> {
  return request<{ deleted: boolean }>(
    `/api/memory/knowledge/${encodeURIComponent(id)}`,
    { method: 'DELETE' },
  )
}
