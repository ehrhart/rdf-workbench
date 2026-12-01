import { NextResponse } from 'next/server'
import { defineRoute } from '@/lib/route'
import { getVirtuosoConfig } from '@/providers/virtuoso/config'

export const POST = defineRoute(
  { mutation: true, access: 'principal' },
  async ({ request }) => {
    try {
      const body = await request.json()
      const { filename, graphIri } = body

      if (!filename || !graphIri) {
        return NextResponse.json(
          { error: 'Filename and graph IRI are required.' },
          { status: 400 }
        )
      }

      const response = await fetch(
        `${getVirtuosoConfig().VIRTUOSO_ADAPTER_URL}/api/import/bulk-load`,
        {
          method: 'POST',
          signal: AbortSignal.timeout(30_000),
          headers: {
            'Content-Type': 'application/json',
            'X-Adapter-Token': getVirtuosoConfig().VIRTUOSO_ADAPTER_TOKEN
          },
          body: JSON.stringify({ filename, graphIri })
        }
      )

      if (!response.ok) {
        const errorData = await response.json()
        return NextResponse.json(
          { error: errorData.error || "Couldn't queue the import." },
          { status: response.status }
        )
      }

      const data = await response.json()
      return NextResponse.json(data)
    } catch (error: unknown) {
      console.error('Error in bulk-load API route:', error)
      return NextResponse.json(
        { error: (error as Error).message || "Couldn't queue the import." },
        { status: 500 }
      )
    }
  }
)
