import { Bot, Eraser, MessageCircle, Send, Sparkles } from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { Button } from '../components/ui/button'
import { approveToolExecution, sendChat } from '../services/api'
import type { ApiChatMessage, ChatMessage, ToolExecution } from '../types/chat'

interface ChatPageProps {
  messages: ChatMessage[]
  onMessagesChange: (messages: ChatMessage[]) => void
  conversationId: string | null
  onConversationIdChange: (id: string | null) => void
  canApprove?: boolean
}

const suggestions = [
  'Help me think through a new product idea',
  'How should I structure a project plan?',
  'Summarize the key risks in a launch',
]

export function ChatPage({
  messages,
  onMessagesChange,
  conversationId,
  onConversationIdChange,
  canApprove = true,
}: ChatPageProps) {
  const [draft, setDraft] = useState('')
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const bottomRef = useRef<HTMLDivElement>(null)
  const [approving, setApproving] = useState<string | null>(null)

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
  }, [messages, isLoading])

  async function submitMessage(text: string) {
    const content = text.trim()
    if (!content || isLoading) return

    const priorMessages = messages
    const userMessage: ChatMessage = {
      id: crypto.randomUUID(),
      role: 'user',
      content,
    }
    onMessagesChange([...priorMessages, userMessage])
    setDraft('')
    setError(null)
    setIsLoading(true)

    const history: ApiChatMessage[] = priorMessages.map(({ role, content: itemContent }) => ({
      role,
      content: itemContent,
    }))
    try {
      const response = await sendChat(content, history, conversationId)
      if (response.conversation_id) onConversationIdChange(response.conversation_id)
      onMessagesChange([
        ...priorMessages,
        userMessage,
        {
          id: crypto.randomUUID(),
          role: 'assistant',
          content: response.reply,
          agentName: response.agent_name,
          toolExecutions: response.tool_executions,
          agentResults: response.agent_results,
          executionId: response.execution_id,
        },
      ])
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : 'The agent could not answer. Please try again.',
      )
    } finally {
      setIsLoading(false)
    }
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    void submitMessage(draft)
  }

  function onInputKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
      event.preventDefault()
      void submitMessage(draft)
    }
  }

  function clearConversation() {
    onMessagesChange([])
    onConversationIdChange(null)
    setError(null)
    setDraft('')
  }

  async function resolveToolApproval(execution: ToolExecution, decision: 'approve' | 'reject') {
    setApproving(execution.id)
    setError(null)
    try {
      const updated = await approveToolExecution(execution.id, decision)
      onMessagesChange(messages.map((message) => ({
        ...message,
        toolExecutions: message.toolExecutions?.map((item) => item.id === updated.id ? updated : item),
      })))
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Could not resolve the task approval.')
    } finally {
      setApproving(null)
    }
  }

  return (
    <main className="page-content chat-page">
      <header className="page-heading chat-heading">
        <div>
          <p className="eyebrow">WORKSPACE / CONVERSATION</p>
          <h1>AI Agent Chat</h1>
          <p className="page-subtitle">
            Four specialized agents collaborate and share their evidence.
          </p>
        </div>
        <Button
          className="secondary-button clear-button"
          onClick={clearConversation}
          disabled={isLoading || (messages.length === 0 && !error)}
          title="Clear conversation"
        >
          <Eraser size={16} /> Clear conversation
        </Button>
      </header>

      <section className="chat-card" aria-label="Conversation with the agent team">
        <div className="chat-topbar">
          <div className="chat-agent">
            <span className="chat-agent-icon"><Bot size={18} /></span>
            <span>
              <strong>Agent Coordination Team</strong>
              <small><span className="online-dot" /> Planning · Research · Analysis · Decision</small>
            </span>
          </div>
          <div className="secure-label"><Sparkles size={14} /> LANGGRAPH WORKFLOW</div>
        </div>

        <div className="message-list" aria-live="polite" aria-busy={isLoading}>
          {messages.length === 0 && (
            <div className="empty-state">
              <div className="empty-icon"><MessageCircle size={23} /></div>
              <h2>What would you like to work through?</h2>
              <p>
                Share a question or business request to get a thoughtful starting point.
              </p>
              <div className="suggestion-list">
                {suggestions.map((suggestion) => (
                  <Button
                    className="suggestion-chip"
                    key={suggestion}
                    onClick={() => void submitMessage(suggestion)}
                    disabled={isLoading}
                  >
                    {suggestion}
                  </Button>
                ))}
              </div>
            </div>
          )}

          {messages.map((message) => (
            <article
              className={`message-row ${message.role === 'user' ? 'from-user' : 'from-agent'}`}
              key={message.id}
            >
              {message.role === 'assistant' && (
                <span className="message-avatar"><Bot size={16} /></span>
              )}
              <div className="message-content">
                {message.role === 'assistant' && (
                  <span className="message-author">{message.agentName ?? 'Decision Agent'}</span>
                )}
                <p className="message-bubble">{message.content}</p>
                {message.toolExecutions?.map((execution) => (
                  <div
                    className={`chat-tool-activity tool-status-${execution.status}`}
                    key={execution.id}
                    data-testid="chat-tool-activity"
                  >
                    <div className="chat-tool-heading">
                      <strong>{execution.tool_name.replaceAll('_', ' ')}</strong>
                      <span>{execution.status}</span>
                      <small>{execution.duration_ms} ms</small>
                    </div>
                    {execution.error ? (
                      <p role="alert">{execution.error}</p>
                    ) : (
                      <pre>{formatToolOutput(execution.output)}</pre>
                    )}
                    {execution.status === 'pending_approval' && canApprove && (
                      <div className="approval-actions">
                        <button className="primary-button" onClick={() => void resolveToolApproval(execution, 'approve')} disabled={approving === execution.id}>
                          {approving === execution.id ? 'Approving…' : 'Approve task'}
                        </button>
                        <button className="secondary-button" onClick={() => void resolveToolApproval(execution, 'reject')} disabled={approving === execution.id}>Reject</button>
                      </div>
                    )}
                    {execution.status === 'pending_approval' && !canApprove && (
                      <p className="approval-notice">Approval requires the configured approver role.</p>
                    )}
                  </div>
                ))}
                {message.agentResults && (
                  <details className="chat-workflow-detail">
                    <summary>
                      Agent handoffs · {message.agentResults.length} agents
                      {message.executionId ? ` · ${message.executionId.slice(0, 8)}` : ''}
                    </summary>
                    <div className="chat-agent-results">
                      {message.agentResults.map((agent) => (
                        <article key={agent.agent_id}>
                          <strong>{agent.agent_name}</strong>
                          <span className={`agent-step-status ${agent.status}`}>{agent.status}</span>
                          <p>{agent.summary}</p>
                          {agent.handoff_to.length > 0 && (
                            <small>Handed off to {agent.handoff_to.join(', ')}</small>
                          )}
                        </article>
                      ))}
                    </div>
                  </details>
                )}
                {message.role === 'user' && <span className="message-author user-author">You</span>}
              </div>
              {message.role === 'user' && <span className="user-avatar">Y</span>}
            </article>
          ))}

          {isLoading && (
            <div className="message-row from-agent" role="status" aria-label="Agent is responding">
              <span className="message-avatar"><Bot size={16} /></span>
              <div className="message-content">
                <span className="message-author">Agent Coordination Team</span>
                <div className="typing-bubble"><span /><span /><span /></div>
              </div>
            </div>
          )}
          {error && (
            <div className="error-banner" role="alert">
              <strong>We couldn’t get a response.</strong>
              <span>{error}</span>
            </div>
          )}
          <div ref={bottomRef} />
        </div>

        <form className="chat-composer" onSubmit={onSubmit}>
          <label className="sr-only" htmlFor="chat-input">Your message</label>
          <textarea
            id="chat-input"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={onInputKeyDown}
            placeholder="Ask a question or describe what you’re working on..."
            rows={2}
            maxLength={10_000}
            disabled={isLoading}
          />
          <div className="composer-footer">
            <span>Mock responses are labeled · Ctrl + Enter to send</span>
            <Button
              className="send-button"
              type="submit"
              disabled={isLoading || draft.trim().length === 0}
              aria-label={isLoading ? 'Sending message' : 'Send message'}
            >
              {isLoading ? <span className="button-spinner" /> : <Send size={16} />}
              <span>{isLoading ? 'Thinking' : 'Send'}</span>
            </Button>
          </div>
        </form>
      </section>
      <p className="chat-footnote">
        Conversation turns are persisted in SQLite. Review and manage saved threads in Memory Management.
      </p>
    </main>
  )
}

function formatToolOutput(output: ToolExecution['output']): string {
  return JSON.stringify(output, null, 2) ?? 'No structured output.'
}
