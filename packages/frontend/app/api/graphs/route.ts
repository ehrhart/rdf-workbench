import { NextResponse } from 'next/server'
import { defineRoute, withProviderGate } from '@/lib/route'
import { adapterRequest } from '@/providers/virtuoso/adapter-client'
import { getVirtuosoConfig } from '@/providers/virtuoso/config'

export const DELETE = defineRoute(
  { mutation: true, access: 'principal', feature: 'graph-mutations' },
  withProviderGate(getVirtuosoConfig, async ({ request }) => {
    try {
      const { searchParams } = new URL(request.url)
      const graphUri = searchParams.get('uri')

      if (!graphUri) {
        return NextResponse.json(
          { error: 'A graph URI is required.' },
          { status: 400 }
        )
      }

      return await adapterRequest(
        `/api/graphs/${encodeURIComponent(graphUri)}`,
        { method: 'DELETE', passthroughStatus: true },
        "Couldn't delete the graph."
      )
    } catch (error: unknown) {
      const err = error as Error
      return NextResponse.json(
        { error: err.message || "Couldn't delete the graph." },
        { status: 500 }
      )
    }
  })
)
