import { NextResponse } from 'next/server'
import { defineRoute } from '@/lib/route'
import { getProperties } from '@/lib/triplestore'

export const GET = defineRoute({ access: 'anonymousRead' }, async () => {
  try {
    const properties = await getProperties()
    return NextResponse.json(properties)
  } catch (error) {
    console.error('Error fetching properties:', error)
    return NextResponse.json(
      { error: "Couldn't load properties." },
      { status: 500 }
    )
  }
})
