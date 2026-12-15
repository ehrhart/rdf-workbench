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
        '/api/import/snippet',
        { method: 'POST', json: body, tolerant: true },
        "Couldn't import the snippet."
      )
    } catch (error: unknown) {
      const err = error as Error
      return NextResponse.json(
        { error: err.message || "Couldn't import the snippet." },
        { status: 500 }
      )
    }
  })
)
