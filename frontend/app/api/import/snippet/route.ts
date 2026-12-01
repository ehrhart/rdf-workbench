import { NextResponse } from 'next/server'
import { defineRoute } from '@/lib/route'
import { getVirtuosoConfig } from '@/providers/virtuoso/config'

export const POST = defineRoute(
  { mutation: true, access: 'principal' },
  async ({ request }) => {
    const apiBaseUrl = getVirtuosoConfig().VIRTUOSO_ADAPTER_URL

    try {
      const body = await request.json()

      const response = await fetch(`${apiBaseUrl}/api/import/snippet`, {
        method: 'POST',
        signal: AbortSignal.timeout(30_000),
        headers: {
          'Content-Type': 'application/json',
          'X-Adapter-Token': getVirtuosoConfig().VIRTUOSO_ADAPTER_TOKEN
        },
        body: JSON.stringify(body)
      })

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}))
        return NextResponse.json(
          { error: errorData.error || "Couldn't import the snippet." },
          { status: response.status }
        )
      }

      const data = await response.json()
      return NextResponse.json(data)
    } catch (error: unknown) {
      const err = error as Error
      return NextResponse.json(
        { error: err.message || "Couldn't import the snippet." },
        { status: 500 }
      )
    }
  }
)
