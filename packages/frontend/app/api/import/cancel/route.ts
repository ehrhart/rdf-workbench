import { NextResponse } from 'next/server'
import { defineRoute, withProviderGate } from '@/lib/route'
import { adapterRequest } from '@/providers/virtuoso/adapter-client'
import { getVirtuosoConfig } from '@/providers/virtuoso/config'

export const POST = defineRoute<'principal', { jobId?: string }>(
  { mutation: true, access: 'principal' },
  withProviderGate(getVirtuosoConfig, async ({ request, params }) => {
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

      return await adapterRequest(
        `/api/import/cancel/${encodeURIComponent(jobId)}`,
        {
          method: 'POST',
          tolerant: true,
          successFallback: { message: 'Job cancelled' }
        },
        "Couldn't cancel the job."
      )
    } catch (error: unknown) {
      console.error('Error in cancel API route:', error)
      return NextResponse.json(
        { error: (error as Error).message || "Couldn't cancel the job." },
        { status: 500 }
      )
    }
  })
)
