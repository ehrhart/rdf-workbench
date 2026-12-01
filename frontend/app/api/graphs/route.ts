import { NextResponse } from 'next/server'
import { defineRoute } from '@/lib/route'
import { getVirtuosoConfig } from '@/providers/virtuoso/config'

export const DELETE = defineRoute(
  { mutation: true, access: 'principal', feature: 'virtuoso-graph-mutations' },
  async ({ request }) => {
    try {
      const { searchParams } = new URL(request.url)
      const graphUri = searchParams.get('uri')

      if (!graphUri) {
        return NextResponse.json(
          { error: 'A graph URI is required.' },
          { status: 400 }
        )
      }

      const config = getVirtuosoConfig()
      const response = await fetch(
        `${config.VIRTUOSO_ADAPTER_URL}/api/graphs/${encodeURIComponent(graphUri)}`,
        {
          method: 'DELETE',
          headers: {
            'X-Adapter-Token': config.VIRTUOSO_ADAPTER_TOKEN
          }
        }
      )

      if (!response.ok) {
        const errorData = await response.json()
        return NextResponse.json(
          { error: errorData.error || "Couldn't delete the graph." },
          { status: response.status }
        )
      }

      const data = await response.json()
      return NextResponse.json(data, { status: response.status })
    } catch (error: unknown) {
      const err = error as Error
      return NextResponse.json(
        { error: err.message || "Couldn't delete the graph." },
        { status: 500 }
      )
    }
  }
)
