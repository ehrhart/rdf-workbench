import { NextResponse } from 'next/server'
import { defineRoute } from '@/lib/route'
import { adapterRequest } from '@/providers/virtuoso/adapter-client'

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

      return await adapterRequest(
        '/api/import/bulk-load',
        { method: 'POST', json: { filename, graphIri } },
        "Couldn't queue the import."
      )
    } catch (error: unknown) {
      console.error('Error in bulk-load API route:', error)
      return NextResponse.json(
        { error: (error as Error).message || "Couldn't queue the import." },
        { status: 500 }
      )
    }
  }
)
