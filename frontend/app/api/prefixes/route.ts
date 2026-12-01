import { NextResponse } from 'next/server'
import { defineRoute } from '@/lib/route'
import { getWorkbenchRuntime } from '@/lib/runtime'

export const GET = defineRoute({ access: 'anonymousRead' }, async () => {
  try {
    const prefixes = await (await getWorkbenchRuntime()).prefixes.list()
    return NextResponse.json(prefixes)
  } catch (error) {
    console.error('Error fetching prefixes:', error)
    return NextResponse.json(
      { error: "Couldn't load prefixes." },
      { status: 500 }
    )
  }
})
