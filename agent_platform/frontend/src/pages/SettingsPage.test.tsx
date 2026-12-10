import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { SettingsPage } from './SettingsPage'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('runtime operations settings', () => {
  it('renders retention, backup, workflow, and error state from backend APIs', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation(async (input: RequestInfo | URL) => {
        const path = String(input)
        const body = path === '/api/settings'
          ? {
              environment: 'production',
              auth_mode: 'oidc',
              oidc_roles_claim: 'roles',
              oidc_approver_role: 'approver',
              llm_provider: 'openai',
              openai_key_configured: true,
              database_backend: 'postgresql',
              workflow_timeout_seconds: 300,
              workflow_max_concurrency_per_process: 10,
              cors_origins: ['https://agent.example.test'],
              search_configured: false,
              weather_configured: false,
              execution_retention_days: 90,
              conversation_retention_days: 90,
              memory_retention_days: 90,
              retention_interval_hours: 24,
              retention_dry_run: false,
              backup_interval_hours: 24,
              backup_timeout_seconds: 300,
              backup_retention_days: 30,
              backup_directory: '/var/backups/agent-platform',
            }
          : {
              retention_last_run: {
                completed_at: '2026-11-05T12:00:00Z',
                dry_run: false,
                records: { automation_runs: 3 },
                cutoffs: {
                  executions: '2026-08-07T12:00:00Z',
                  conversations: '2026-08-07T12:00:00Z',
                  memories: '2026-08-07T12:00:00Z',
                },
                total: 3,
              },
              retention_last_error: null,
              last_backup: {
                path: '/var/backups/agent-platform/backup.dump',
                created_at: '2026-11-05T12:01:00Z',
                status: 'verified',
              },
              backup_last_error: 'Previous scheduled backup failed.',
              retention_mode: 'enforcing',
              backup_interval_hours: 24,
              backup_retention_days: 30,
            }
        return new Response(JSON.stringify(body), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      }),
    )

    render(<SettingsPage />)

    expect(await screen.findByText('production')).toBeInTheDocument()
    expect(screen.getAllByText('90 days')).toHaveLength(3)
    expect(screen.getByText('enforcing · every 24h')).toBeInTheDocument()
    expect(screen.getByText(/verified ·/)).toBeInTheDocument()
    expect(screen.getByText('Previous scheduled backup failed.')).toBeInTheDocument()
    expect(screen.getByText('300s')).toBeInTheDocument()
    expect(screen.getByText('10')).toBeInTheDocument()
    expect(screen.getByText('Available (Open-Meteo; no API key required)')).toBeInTheDocument()
  })
})
