import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ToolsPage } from './ToolsPage'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('tool integration availability and execution', () => {
  it('shows Web Research unavailable and renders a successful Open-Meteo result', async () => {
    const fetchMock = vi.fn().mockImplementation(async (input: RequestInfo | URL) => {
      const path = String(input)
      let body: unknown
      if (path === '/api/tools') {
        body = [
          {
            name: 'web_research',
            description: 'Searches the web through the configured Tavily-compatible search API.',
            status: 'unavailable',
            status_message: 'Configure AGENT_SEARCH_API_KEY to enable web research.',
            input_schema: {
              properties: { query: { type: 'string', title: 'Query' } },
              required: ['query'],
            },
          },
          {
            name: 'weather',
            description: 'Retrieves current weather through Open-Meteo geocoding and forecast APIs.',
            status: 'available',
            status_message: null,
            input_schema: {
              properties: { location: { type: 'string', title: 'Location' } },
              required: ['location'],
            },
          },
        ]
      } else if (path === '/api/tools/executions?limit=50') {
        body = [{
          id: 'research-1',
          tool_name: 'web_research',
          status: 'unavailable',
          input: { query: 'market research' },
          output: null,
          error: 'Configure AGENT_SEARCH_API_KEY to enable web research.',
          duration_ms: 0,
          attempts: 0,
          created_at: '2026-11-06T12:00:00Z',
        }]
      } else if (path === '/api/tools/weather/execute') {
        body = {
          id: 'weather-1',
          tool_name: 'weather',
          status: 'success',
          input: { location: 'London' },
          output: {
            location: 'London, United Kingdom',
            condition: 'Overcast',
            temperature_c: 14.5,
          },
          error: null,
          duration_ms: 25,
          attempts: 1,
          created_at: '2026-11-06T12:01:00Z',
        }
      } else {
        throw new Error(`Unexpected request: ${path}`)
      }

      return new Response(JSON.stringify(body), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    })
    vi.stubGlobal('fetch', fetchMock)

    render(<ToolsPage />)

    const researchCard = await screen.findByRole('heading', { name: 'web research' })
      .then((heading) => heading.closest('article'))
    expect(researchCard).not.toBeNull()
    expect(within(researchCard as HTMLElement).getByText('unavailable')).toBeInTheDocument()
    expect(within(researchCard as HTMLElement).getByText(
      'Configure AGENT_SEARCH_API_KEY to enable web research.',
    )).toBeInTheDocument()
    expect(within(researchCard as HTMLElement).getByRole('button', { name: 'Not configured' }))
      .toBeDisabled()
    expect(screen.getByText('Web Research')).toBeInTheDocument()
    expect(screen.getAllByText('unavailable')).toHaveLength(2)

    const weatherCard = (await screen.findByRole('heading', { name: 'weather' }))
      .closest('article')
    expect(weatherCard).not.toBeNull()
    expect(within(weatherCard as HTMLElement).getByText('available')).toBeInTheDocument()
    fireEvent.change(within(weatherCard as HTMLElement).getByLabelText('Location *'), {
      target: { value: 'London' },
    })
    fireEvent.click(within(weatherCard as HTMLElement).getByRole('button', { name: 'Run tool' }))

    expect(await within(weatherCard as HTMLElement).findByText('Execution succeeded'))
      .toBeInTheDocument()
    expect(within(weatherCard as HTMLElement).getByText(/London, United Kingdom/))
      .toBeInTheDocument()
    expect(within(weatherCard as HTMLElement).getByText(/temperature_c/)).toBeInTheDocument()
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/tools/weather/execute',
      expect.objectContaining({ method: 'POST' }),
    )
  })
})
