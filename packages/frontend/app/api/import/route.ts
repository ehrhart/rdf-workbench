import { NextResponse } from 'next/server'
import { defineRoute, withProviderGate } from '@/lib/route'
import { adapterRequest } from '@/providers/virtuoso/adapter-client'
import { getVirtuosoConfig } from '@/providers/virtuoso/config'

export const GET = defineRoute(
  { access: 'principal' },
  withProviderGate(getVirtuosoConfig, async ({ request }) => {
    try {
      const { searchParams } = new URL(request.url)
      const jobId = searchParams.get('jobId')

      let path = '/api/import/jobs'
      if (jobId) {
        path = `/api/import/status/${encodeURIComponent(jobId)}`
      }

      return await adapterRequest(path, {}, "Couldn't load import jobs.")
    } catch (error: unknown) {
      const err = error as Error
      return NextResponse.json(
        { error: err.message || "Couldn't load import jobs." },
        { status: 500 }
      )
    }
  })
)

export const DELETE = defineRoute(
  { mutation: true, access: 'principal' },
  withProviderGate(getVirtuosoConfig, async ({ request }) => {
    try {
      const { searchParams } = new URL(request.url)
      const filename = searchParams.get('filename')

      if (!filename) {
        return NextResponse.json(
          { error: 'Filename is required.' },
          { status: 400 }
        )
      }

      return await adapterRequest(
        `/api/import/file/${encodeURIComponent(filename)}`,
        { method: 'DELETE' },
        "Couldn't delete the file."
      )
    } catch (error: unknown) {
      const err = error as Error
      return NextResponse.json(
        { error: err.message || "Couldn't delete the file." },
        { status: 500 }
      )
    }
  })
)
