import { NextResponse } from 'next/server'
import { defineRoute, withProviderGate } from '@/lib/route'
import { adapterRequest } from '@/providers/virtuoso/adapter-client'
import { getVirtuosoConfig } from '@/providers/virtuoso/config'

export const POST = defineRoute(
  { mutation: true, access: 'principal' },
  withProviderGate(getVirtuosoConfig, async ({ request }) => {
    try {
      const body = await request.json()

      return await adapterRequest(
        '/api/import/url',
        { method: 'POST', json: body, tolerant: true, timeoutMs: 90_000 },
        "Couldn't import from the URL."
      )
    } catch (error: unknown) {
      const err = error as Error
      return NextResponse.json(
        { error: err.message || "Couldn't import from the URL." },
        { status: 500 }
      )
    }
  })
)
