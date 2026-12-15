import { NextResponse } from 'next/server'
import { defineRoute } from '@/lib/route'
import { getClasses } from '@/lib/triplestore'

export const GET = defineRoute({ access: 'anonymousRead' }, async () => {
  try {
    const classes = await getClasses()
    return NextResponse.json(classes)
  } catch (error) {
    console.error('Error fetching classes:', error)
    return NextResponse.json(
      { error: "Couldn't load classes." },
      { status: 500 }
    )
  }
})
