import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApprovalInboxPage } from './ApprovalInboxPage'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

const pendingWorkflow = {
  id: 'workflow-1',
  workflow_type: 'task_planning_execution',
  objective: 'Prepare the quarterly launch task',
  task_title: 'Quarterly launch task',
  status: 'awaiting_approval',
  result: { task_title: 'Quarterly launch task' },
  created_at: '2026-11-05T00:00:00Z',
}

const pendingTool = {
  id: 'tool-1',
  tool_name: 'enterprise_task',
  status: 'pending_approval',
  input: { action: 'create', title: 'Tool-created task' },
  created_at: '2026-11-05T00:00:00Z',
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

describe('approval inbox', () => {
  it('lists pending workflow and tool mutations and submits decisions', async () => {
    const fetchMock = vi.fn().mockImplementation(
      async (input: RequestInfo | URL, init?: RequestInit) => {
        const path = String(input)
        if (path === '/api/workflows/runs?limit=100') return jsonResponse([pendingWorkflow])
        if (path === '/api/tools/executions?limit=100') return jsonResponse([pendingTool])
        if (path.endsWith('/workflow-1/approval')) {
          expect(JSON.parse(String(init?.body))).toEqual({ decision: 'approve', note: undefined })
          return jsonResponse({ ...pendingWorkflow, status: 'completed' })
        }
        if (path.endsWith('/tool-1/approval')) {
          expect(JSON.parse(String(init?.body))).toEqual({ decision: 'reject', note: undefined })
          return jsonResponse({ ...pendingTool, status: 'rejected' })
        }
        throw new Error(`Unexpected API request: ${path}`)
      },
    )
    vi.stubGlobal('fetch', fetchMock)
    const user = userEvent.setup()

    render(<ApprovalInboxPage canApprove />)
    expect(await screen.findByText('Quarterly launch task')).toBeInTheDocument()
    expect(screen.getByText('Tool-created task')).toBeInTheDocument()

    await user.click(screen.getAllByRole('button', { name: 'Approve' })[0])
    await waitFor(() => expect(screen.queryByText('Quarterly launch task')).not.toBeInTheDocument())
    await user.click(screen.getByRole('button', { name: 'Reject' }))
    await waitFor(() => expect(screen.queryByText('Tool-created task')).not.toBeInTheDocument())

    expect(fetchMock).toHaveBeenCalledWith(
      '/api/workflows/runs/workflow-1/approval',
      expect.objectContaining({ method: 'POST' }),
    )
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/tools/executions/tool-1/approval',
      expect.objectContaining({ method: 'POST' }),
    )
    expect(await screen.findByText(/No pending approvals/)).toBeInTheDocument()
  })

  it('does not expose decision controls to a non-approver', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation(async (input: RequestInfo | URL) =>
        String(input).includes('/workflows/')
          ? jsonResponse([pendingWorkflow])
          : jsonResponse([]),
      ),
    )
    render(<ApprovalInboxPage canApprove={false} />)

    expect(await screen.findByText('Quarterly launch task')).toBeInTheDocument()
    expect(screen.getByText(/verified approver role is required/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Approve' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Reject' })).not.toBeInTheDocument()
  })
})
