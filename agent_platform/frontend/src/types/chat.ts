export type MessageRole = 'user' | 'assistant'

export interface ChatMessage {
  id: string
  role: MessageRole
  content: string
  agentName?: string
  toolExecutions?: ToolExecution[]
  agentResults?: AgentResult[]
  executionId?: string
}

export interface ApiChatMessage {
  role: MessageRole
  content: string
}

export interface ChatResponse {
  reply: string
  agent_name: string
  provider: string
  tool_executions: ToolExecution[]
  conversation_id: string
  execution_id: string
  workflow_status: string
  agent_results: AgentResult[]
}

export interface AgentResult {
  agent_id: string
  agent_name: string
  status: 'completed' | 'failed'
  summary: string
  output: Record<string, unknown>
  handoff_to: string[]
}

export interface AgentDescriptor {
  id: string
  name: string
  responsibility: string
  status: 'active' | 'inactive'
  execution_count: number
  last_activity: string | null
}

export interface AgentActivity {
  id: string
  workflow_id: string
  agent_id: string
  status: string
  input: Record<string, unknown>
  output: Record<string, unknown> | null
  error: string | null
  started_at: string
  completed_at: string | null
}

export interface WorkflowExecution {
  id: string
  conversation_id: string
  objective: string
  status: string
  result: Record<string, unknown> | null
  error: string | null
  started_at: string
  completed_at: string | null
  activities: AgentActivity[]
}

export interface ConversationSummary {
  id: string
  title: string
  turn_count: number
  created_at: string
  updated_at: string
}

export interface ConversationDetail extends ConversationSummary {
  messages: Array<{
    id: string
    role: MessageRole
    content: string
    created_at: string
  }>
}

export interface LongTermMemory {
  id: string
  content: string
  category: string
  source: string
  conversation_id: string | null
  metadata: Record<string, unknown>
  created_at: string
  relevance: number | null
}

export interface ToolExecution {
  id: string
  tool_name: string
  status: 'success' | 'failed' | 'unavailable' | 'pending_approval' | 'processing' | 'rejected'
  input: Record<string, unknown>
  output: Record<string, unknown> | unknown[] | null
  error: string | null
  duration_ms: number
  attempts: number
  created_at: string
}

export type WorkflowType =
  | 'business_research'
  | 'task_planning_execution'
  | 'data_analysis'

export interface WorkflowTemplate {
  id: WorkflowType
  name: string
  description: string
  steps: string[]
  mutation: boolean
}

export interface WorkflowStep {
  id: string
  step_key: string
  agent_id: string | null
  status: string
  attempt: number
  input: Record<string, unknown>
  output: Record<string, unknown> | null
  error: string | null
  started_at: string | null
  completed_at: string | null
  duration_ms: number | null
}

export interface WorkflowRun {
  id: string
  workflow_type: WorkflowType
  definition_version: number
  objective: string
  task_title?: string | null
  status: string
  created_by: string
  approved_by: string | null
  created_at: string
  started_at: string | null
  completed_at: string | null
  error: string | null
  result: Record<string, unknown> | null
  steps: WorkflowStep[]
}

export interface DecisionRecord {
  id: string
  workflow_run_id: string
  recommendation: Record<string, unknown>
  status: string
  outcome: string | null
  reviewed_by: string | null
  reviewed_at: string | null
  created_at: string
}

export interface AnalyticsOverview {
  workflow_runs: number
  workflow_status_counts: Record<string, number>
  successful_workflows: number
  failed_workflows: number
  active_workflows: number
  average_step_duration_ms: number | null
  recent_runs: WorkflowRun[]
}

export interface RuntimeSettings {
  environment: 'development' | 'test' | 'production'
  auth_mode: 'disabled' | 'oidc'
  oidc_roles_claim: string
  oidc_approver_role: string
  llm_provider: string
  openai_key_configured: boolean
  database_backend: string
  workflow_timeout_seconds: number
  workflow_max_concurrency_per_process: number
  cors_origins: string[]
  search_configured: boolean
  weather_configured: boolean
  execution_retention_days: number
  conversation_retention_days: number
  memory_retention_days: number
  retention_interval_hours: number
  retention_dry_run: boolean
  backup_interval_hours: number
  backup_timeout_seconds: number
  backup_retention_days: number
  backup_directory: string
}

export interface OperationsStatus {
  retention_last_run: {
    completed_at: string
    dry_run: boolean
    records: Record<string, number>
    cutoffs: {
      executions: string
      conversations: string
      memories: string
    }
    total: number
  } | null
  retention_last_error: string | null
  last_backup: {
    path: string
    created_at: string
    status: 'verified' | 'present'
  } | null
  backup_last_error: string | null
  retention_mode: 'dry_run' | 'enforcing' | 'error' | 'starting'
  backup_interval_hours: number
  backup_retention_days: number
}

export interface ToolDefinition {
  name: string
  description: string
  status: 'available' | 'unavailable'
  status_message: string | null
  input_schema: {
    properties: Record<
      string,
      {
        type?: string
        title?: string
        description?: string
        enum?: string[]
        anyOf?: Array<{ type?: string; enum?: string[] }>
        const?: string | number | boolean
        default?: string | number | boolean | null
        minimum?: number
        maximum?: number
      }
    >
    required?: string[]
  }
}

export interface HealthResponse {
  status: 'ok'
  service: string
  provider: string
  agent_name: string
  agent_count?: number
}
