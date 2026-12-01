import { NextResponse } from 'next/server'
import { defineRoute } from '@/lib/route'
import { getVirtuosoConfig } from '@/providers/virtuoso/config'

export const POST = defineRoute<'principal', { jobId?: string }>(
  { mutation: true, access: 'principal' },
  async ({ request, params }) => {
    const props = await params
    try {
      let jobId: string | undefined = props.jobId

      if (!jobId) {
        const body = await request.json().catch(() => ({}))
        jobId = body.jobId
      }

      if (!jobId) {
        return NextResponse.json(
          { error: 'Job ID is required.' },
          { status: 400 }
        )
      }

      const response = await fetch(
        `${getVirtuosoConfig().VIRTUOSO_ADAPTER_URL}/api/import/cancel/${encodeURIComponent(jobId)}`,
        {
          method: 'POST',
          signal: AbortSignal.timeout(30_000),
          headers: {
            'X-Adapter-Token': getVirtuosoConfig().VIRTUOSO_ADAPTER_TOKEN
          }
        }
      )

      if (!response.ok) {
        const errorData = await response
          .json()
          .catch(() => ({ error: "Couldn't cancel the job." }))
        return NextResponse.json(
          { error: errorData.error || "Couldn't cancel the job." },
          { status: response.status }
        )
      }

      const data = await response
        .json()
        .catch(() => ({ message: 'Job cancelled' }))
      return NextResponse.json(data)
    } catch (error: unknown) {
      console.error('Error in cancel API route:', error)
      return NextResponse.json(
        { error: (error as Error).message || "Couldn't cancel the job." },
        { status: 500 }
      )
    }
  }
)
