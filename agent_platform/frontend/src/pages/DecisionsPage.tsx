import { AlertCircle, RefreshCw, Scale } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { Button } from '../components/ui/button'
import { getDecisions } from '../services/api'
import type { DecisionRecord } from '../types/chat'

export function DecisionsPage() {
  const [decisions, setDecisions] = useState<DecisionRecord[]>([])
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const refresh = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const result = await getDecisions()
      setDecisions(result)
      setSelectedId((id) => id ?? result[0]?.id ?? null)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not load decision history.')
    } finally { setLoading(false) }
  }, [])
  useEffect(() => { void refresh() }, [refresh])
  const selected = decisions.find((item) => item.id === selectedId) ?? null
  const rec = selected?.recommendation

  return (
    <main className="page-content decisions-page">
      <header className="page-heading">
        <div><p className="eyebrow">INTELLIGENCE / RECOMMENDATIONS</p><h1>Decision Intelligence</h1><p className="page-subtitle">Review evidence-linked recommendations, alternatives, risks, and human decisions.</p></div>
        <Button className="secondary-button" onClick={() => void refresh()} disabled={loading}><RefreshCw size={14} /> Refresh</Button>
      </header>
      {error && <div className="page-alert" role="alert"><AlertCircle size={16} />{error}</div>}
      <div className="decision-layout">
        <section className="surface-card decision-list">
          <h2>Decision history <span>{decisions.length}</span></h2>
          {loading && !decisions.length ? <div className="empty-panel">Loading decisions…</div> :
            decisions.length === 0 ? <div className="empty-panel"><Scale size={20} />No decisions have been recorded yet.</div> :
              decisions.map((decision) => (
                <button key={decision.id} className={`decision-choice ${selectedId === decision.id ? 'selected' : ''}`} onClick={() => setSelectedId(decision.id)}>
                  <strong>{String(decision.recommendation.objective ?? 'Untitled decision')}</strong>
                  <span>{String(decision.recommendation.recommendation ?? '')}</span>
                  <small>{new Date(decision.created_at).toLocaleString()} · {decision.status}</small>
                </button>
              ))}
        </section>
        <section className="surface-card decision-detail">
          {!selected || !rec ? <div className="empty-panel">Select a decision to inspect its evidence and reasoning.</div> : <>
            <header className="section-title-row">
              <div><p className="eyebrow">CONFIDENCE · {String(rec.confidence ?? 'not assessed')}</p><h2>{String(rec.objective ?? 'Decision')}</h2></div>
              <span className={`status-pill status-${selected.status}`}>{selected.status.replaceAll('_', ' ')}</span>
            </header>
            <div className="decision-recommendation"><small>RECOMMENDATION</small><h3>{String(rec.recommendation ?? 'No recommendation')}</h3><p>{String(rec.final_response ?? '')}</p></div>
            <p className="field-help">{String(rec.confidence_basis ?? 'No confidence basis was recorded.')}</p>
            <div className="decision-detail-grid">
              <div><h3>Alternatives</h3>{arrayOfObjects(rec.alternatives).map((item, index) => <article className="evidence-card" key={index}><strong>{String(item.option ?? 'Option')}</strong><p>{String(item.basis ?? '')}</p>{Array.isArray(item.tradeoffs) && item.tradeoffs.map((entry, itemIndex) => <small key={itemIndex}>{String(entry)}</small>)}</article>)}</div>
              <div><h3>Risks & opportunities</h3><ul>{arrayOfStrings(rec.risks).map((item) => <li key={item}>{item}</li>)}{arrayOfStrings(rec.opportunities).map((item) => <li key={item}>{item}</li>)}</ul><h3>Evidence</h3>{arrayOfObjects(rec.evidence).map((item, index) => <article className="evidence-card" key={index}><strong>{String(item.source)} · {String(item.status)}</strong><p>{String(item.summary ?? 'No summary returned')}</p></article>)}</div>
            </div>
            {selected.outcome && <div className="success-panel">{selected.outcome}{selected.reviewed_by ? ` · reviewed by ${selected.reviewed_by}` : ''}</div>}
            <p className="field-help">Workflow run <code>{selected.workflow_run_id}</code></p>
          </>}
        </section>
      </div>
    </main>
  )
}

function arrayOfObjects(value: unknown): Array<Record<string, unknown>> {
  return Array.isArray(value) ? value.filter((item): item is Record<string, unknown> => typeof item === 'object' && item !== null) : []
}

function arrayOfStrings(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : []
}
