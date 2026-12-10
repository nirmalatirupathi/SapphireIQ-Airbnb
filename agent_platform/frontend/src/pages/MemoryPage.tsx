import { Brain, MessageSquare, RefreshCw, Search, Trash2 } from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'
import { Button } from '../components/ui/button'
import {
  createMemory,
  deleteConversation,
  deleteMemory,
  getConversation,
  getConversations,
  getMemories,
} from '../services/api'
import type { ConversationDetail, ConversationSummary, LongTermMemory } from '../types/chat'

export function MemoryPage() {
  const [conversations, setConversations] = useState<ConversationSummary[]>([])
  const [memories, setMemories] = useState<LongTermMemory[]>([])
  const [selectedConversation, setSelectedConversation] = useState<ConversationDetail | null>(null)
  const [selectedMemory, setSelectedMemory] = useState<LongTermMemory | null>(null)
  const [query, setQuery] = useState('')
  const [knowledgeDraft, setKnowledgeDraft] = useState('')
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function refresh(search = query) {
    setLoading(true)
    setError(null)
    try {
      const [threads, saved] = await Promise.all([getConversations(), getMemories(search)])
      setConversations(threads)
      setMemories(saved.memories)
      if (selectedMemory && !saved.memories.some((item) => item.id === selectedMemory.id)) {
        setSelectedMemory(null)
      }
      if (selectedConversation && !threads.some((item) => item.id === selectedConversation.id)) {
        setSelectedConversation(null)
      }
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Memory could not be loaded.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void refresh('')
  }, [])

  async function viewConversation(id: string) {
    setError(null)
    try {
      setSelectedConversation(await getConversation(id))
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Conversation could not be opened.')
    }
  }

  async function saveKnowledge(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const content = knowledgeDraft.trim()
    if (!content || saving) return
    setSaving(true)
    setError(null)
    try {
      const created = await createMemory(content)
      setKnowledgeDraft('')
      setSelectedMemory(created)
      await refresh('')
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Knowledge could not be saved.')
    } finally {
      setSaving(false)
    }
  }

  async function removeConversation(id: string) {
    if (confirmDelete !== `conversation:${id}`) {
      setConfirmDelete(`conversation:${id}`)
      return
    }
    setError(null)
    try {
      await deleteConversation(id)
      setConfirmDelete(null)
      await refresh()
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Conversation could not be deleted.')
    }
  }

  async function removeMemory(item: LongTermMemory) {
    if (confirmDelete !== `memory:${item.id}`) {
      setConfirmDelete(`memory:${item.id}`)
      return
    }
    setError(null)
    try {
      await deleteMemory(item.id)
      setConfirmDelete(null)
      await refresh()
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Memory could not be deleted.')
    }
  }

  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    void refresh(query)
  }

  return (
    <main className="page-content coordination-page memory-page">
      <header className="page-heading">
        <div>
          <p className="eyebrow">WORKSPACE / CONTEXT</p>
          <h1>Memory Management</h1>
          <p className="page-subtitle">Review persistent conversations and semantically searchable knowledge.</p>
        </div>
        <Button className="secondary-button" onClick={() => void refresh()} disabled={loading}>
          <RefreshCw size={15} /> Refresh
        </Button>
      </header>

      {error && <div className="error-banner" role="alert">{error}</div>}

      <section className="memory-save-panel">
        <div className="memory-save-copy">
          <span className="agent-card-icon"><Brain size={18} /></span>
          <div><h2>Save long-term knowledge</h2><p>Saved knowledge is available to the Research Agent in future workflows.</p></div>
        </div>
        <form onSubmit={saveKnowledge} className="memory-save-form">
          <label className="sr-only" htmlFor="knowledge-input">Knowledge to remember</label>
          <textarea
            id="knowledge-input"
            value={knowledgeDraft}
            onChange={(event) => setKnowledgeDraft(event.target.value)}
            maxLength={10_000}
            rows={2}
            placeholder="Add a project fact, preference, or decision worth remembering…"
          />
          <Button className="primary-button" type="submit" disabled={saving || !knowledgeDraft.trim()}>
            {saving ? 'Saving…' : 'Save knowledge'}
          </Button>
        </form>
      </section>

      <div className="memory-columns">
        <section className="coordination-panel memory-column">
          <div className="coordination-section-heading">
            <div><p className="eyebrow">SHORT-TERM MEMORY</p><h2>Conversations</h2></div>
            <span>{conversations.length} stored</span>
          </div>
          {loading && <div className="coordination-state" role="status">Loading conversations…</div>}
          {!loading && conversations.length === 0 && (
            <div className="coordination-empty"><MessageSquare size={19} /> Chat history appears here after a conversation.</div>
          )}
          <div className="memory-list">
            {conversations.map((conversation) => (
              <article className="memory-list-item" key={conversation.id}>
                <button className="memory-item-main" onClick={() => void viewConversation(conversation.id)}>
                  <strong>{conversation.title}</strong>
                  <span>{conversation.turn_count} messages · {new Date(conversation.updated_at).toLocaleString()}</span>
                </button>
                <Button
                  className="memory-delete-button"
                  aria-label={confirmDelete === `conversation:${conversation.id}` ? `Confirm delete conversation ${conversation.title}` : `Delete conversation ${conversation.title}`}
                  onClick={() => void removeConversation(conversation.id)}
                >
                  <Trash2 size={14} /> {confirmDelete === `conversation:${conversation.id}` ? 'Confirm' : 'Delete'}
                </Button>
                {confirmDelete === `conversation:${conversation.id}` && (
                  <Button
                    className="text-button memory-cancel-button"
                    aria-label={`Cancel deletion of conversation ${conversation.title}`}
                    onClick={() => setConfirmDelete(null)}
                  >
                    Cancel
                  </Button>
                )}
              </article>
            ))}
          </div>
          {selectedConversation && (
            <div className="memory-detail">
              <div className="memory-detail-heading">
                <h3>{selectedConversation.title}</h3>
                <Button className="text-button" onClick={() => setSelectedConversation(null)}>Close</Button>
              </div>
              {selectedConversation.messages.map((message) => (
                <article className={`memory-message ${message.role}`} key={message.id}>
                  <strong>{message.role === 'user' ? 'You' : 'Agent team'}</strong>
                  <p>{message.content}</p>
                </article>
              ))}
            </div>
          )}
        </section>

        <section className="coordination-panel memory-column">
          <div className="coordination-section-heading">
            <div><p className="eyebrow">LONG-TERM MEMORY</p><h2>Knowledge store</h2></div>
            <span>{memories.length} records</span>
          </div>
          <form className="memory-search" onSubmit={search}>
            <Search size={16} />
            <label className="sr-only" htmlFor="memory-search-input">Search saved memories</label>
            <input
              id="memory-search-input"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search semantically…"
              maxLength={500}
            />
            <Button className="secondary-button" type="submit" disabled={loading}>Search</Button>
          </form>
          {loading && <div className="coordination-state" role="status">Searching memory…</div>}
          {!loading && memories.length === 0 && (
            <div className="coordination-empty"><Brain size={19} /> No matching saved knowledge yet.</div>
          )}
          <div className="memory-list">
            {memories.map((item) => (
              <article className={`memory-list-item ${selectedMemory?.id === item.id ? 'selected' : ''}`} key={item.id}>
                <button className="memory-item-main" onClick={() => setSelectedMemory(item)}>
                  <strong>{item.content}</strong>
                  <span>{item.category} · {item.source} · {new Date(item.created_at).toLocaleString()}</span>
                </button>
                <Button
                  className="memory-delete-button"
                  aria-label={
                    confirmDelete === `memory:${item.id}`
                      ? `Confirm delete memory: ${item.content}`
                      : `Delete memory: ${item.content}`
                  }
                  onClick={() => void removeMemory(item)}
                >
                  <Trash2 size={14} /> {confirmDelete === `memory:${item.id}` ? 'Confirm' : 'Delete'}
                </Button>
                {confirmDelete === `memory:${item.id}` && (
                  <Button
                    className="text-button memory-cancel-button"
                    aria-label="Cancel memory deletion"
                    onClick={() => setConfirmDelete(null)}
                  >
                    Cancel
                  </Button>
                )}
              </article>
            ))}
          </div>
          {selectedMemory && (
            <div className="memory-detail">
              <div className="memory-detail-heading">
                <h3>Memory details</h3>
                <Button className="text-button" onClick={() => setSelectedMemory(null)}>Close</Button>
              </div>
              <p>{selectedMemory.content}</p>
              <dl>
                <div><dt>Category</dt><dd>{selectedMemory.category}</dd></div>
                <div><dt>Source</dt><dd>{selectedMemory.source}</dd></div>
                <div><dt>Saved</dt><dd>{new Date(selectedMemory.created_at).toLocaleString()}</dd></div>
                {selectedMemory.relevance !== null && <div><dt>Relevance</dt><dd>{selectedMemory.relevance.toFixed(3)}</dd></div>}
                <div><dt>Metadata</dt><dd>{JSON.stringify(selectedMemory.metadata)}</dd></div>
              </dl>
            </div>
          )}
        </section>
      </div>
    </main>
  )
}
