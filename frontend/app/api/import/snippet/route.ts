import { NextResponse } from 'next/server'
import { defineRoute } from '@/lib/route'
import { adapterRequest } from '@/providers/virtuoso/adapter-client'

export const POST = defineRoute(
  { mutation: true, access: 'principal' },
  async ({ request }) => {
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
  }
)
