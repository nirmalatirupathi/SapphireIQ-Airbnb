import { AlertCircle, CheckCircle2, RefreshCw, Shield } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { Button } from '../components/ui/button'
import { getOperationsStatus, getRuntimeSettings } from '../services/api'
import type { OperationsStatus, RuntimeSettings } from '../types/chat'

export function SettingsPage() {
  const [settings, setSettings] = useState<RuntimeSettings | null>(null)
  const [operations, setOperations] = useState<OperationsStatus | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const refresh = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const [nextSettings, nextOperations] = await Promise.all([
        getRuntimeSettings(),
        getOperationsStatus(),
      ])
      setSettings(nextSettings)
      setOperations(nextOperations)
    }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not load runtime settings.') }
    finally { setLoading(false) }
  }, [])
  useEffect(() => { void refresh() }, [refresh])
  return (
    <main className="page-content settings-page">
      <header className="page-heading"><div><p className="eyebrow">ADMINISTRATION / CONFIGURATION</p><h1>Settings</h1><p className="page-subtitle">Read-only runtime configuration. Secrets are never returned by this endpoint.</p></div><Button className="secondary-button" onClick={() => void refresh()} disabled={loading}><RefreshCw size={14} /> Refresh</Button></header>
      {error && <div className="page-alert" role="alert"><AlertCircle size={16} />{error}</div>}
      {loading && !settings ? <div className="empty-panel">Loading safe configuration…</div> : settings && <>
        <section className="settings-grid">
          <SettingsGroup title="Application">
            <Setting label="Environment" value={settings.environment} />
            <Setting label="Database backend" value={settings.database_backend} />
            <Setting label="LLM provider" value={settings.llm_provider} />
            <Setting label="Provider key" value={settings.openai_key_configured ? 'Configured (value hidden)' : 'Not configured'} good={settings.openai_key_configured} />
            <Setting label="Workflow timeout" value={`${settings.workflow_timeout_seconds}s`} />
            <Setting label="Max concurrent runs per backend process" value={String(settings.workflow_max_concurrency_per_process)} />
          </SettingsGroup>
          <SettingsGroup title="Security & access">
            <Setting label="Authentication" value={settings.auth_mode} good={settings.auth_mode === 'oidc'} />
            {settings.auth_mode === 'oidc' && <Setting label="Approver role" value={`${settings.oidc_approver_role} (${settings.oidc_roles_claim})`} />}
            <Setting label="Trusted CORS origins" value={settings.cors_origins.join(', ') || 'None'} />
            <p className="settings-note"><Shield size={15} /> OIDC approvals require the configured role on the verified identity token. Production requires explicit CORS origins and trusted hosts.</p>
          </SettingsGroup>
          <SettingsGroup title="Integrations">
            <Setting label="Web research" value={settings.search_configured ? 'API key configured' : 'Not configured'} good={settings.search_configured} />
            <Setting label="Weather service" value="Available (Open-Meteo; no API key required)" good />
          </SettingsGroup>
          <SettingsGroup title="Data retention & backups">
            <Setting label="Workflow / tool retention" value={`${settings.execution_retention_days} days`} />
            <Setting label="Conversation retention" value={`${settings.conversation_retention_days} days`} />
            <Setting label="Knowledge retention" value={`${settings.memory_retention_days} days`} />
            <Setting label="Retention enforcement" value={`${operations?.retention_mode ?? 'loading'} · every ${settings.retention_interval_hours}h`} good={operations?.retention_mode === 'enforcing'} />
            <Setting label="Last cleanup" value={operations?.retention_last_run?.completed_at ? new Date(operations.retention_last_run.completed_at).toLocaleString() : 'Not run yet'} />
            {operations?.retention_last_error && <Setting label="Cleanup error" value={operations.retention_last_error} />}
            <Setting label="Backup schedule" value={`${settings.backup_interval_hours}h interval · ${settings.backup_retention_days} days retained`} />
            <Setting label="Latest backup" value={operations?.last_backup ? `${operations.last_backup.status} · ${new Date(operations.last_backup.created_at).toLocaleString()}` : 'No successful backup recorded in this process'} good={operations?.last_backup?.status === 'verified'} />
            {operations?.backup_last_error && <Setting label="Backup error" value={operations.backup_last_error} />}
            <p className="settings-note"><AlertCircle size={15} /> Production startup attempts an initial backup; scheduled attempts run at the configured interval. Check service logs and the persistent backup volume for failures or recovery.</p>
          </SettingsGroup>
        </section>
        <div className="settings-footnote"><CheckCircle2 size={15} /> Values are sourced from the running backend; API keys, OIDC tokens, and database credentials are never exposed.</div>
      </>}
    </main>
  )
}

function SettingsGroup({ title, children }: { title: string; children: ReactNode }) {
  return <section className="surface-card settings-group"><h2>{title}</h2><div className="settings-values">{children}</div></section>
}

function Setting({ label, value, good }: { label: string; value: string; good?: boolean }) {
  return <div className="setting-row"><span>{label}</span><strong className={good ? 'setting-good' : ''}>{value}</strong></div>
}
