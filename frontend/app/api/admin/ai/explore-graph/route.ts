import { NextResponse } from 'next/server'
import { getAiConfig } from '@/lib/ai/config'
import {
  JobAlreadyRunningError,
  startExploreJob
} from '@/lib/ai/exploration-jobs'
import { defineRoute } from '@/lib/route'

export const POST = defineRoute(
  {
    mutation: true,
    access: 'admin',
    admin403: 'Only administrators can generate the summary',
    feature: 'ai-ask'
  },
  async () => {
    const aiConfig = await getAiConfig()
    if (!aiConfig) {
      return NextResponse.json(
        {
          error:
            'AI is not configured. Set AI_BASE_URL, AI_API_KEY, and AI_MODEL to enable the Ask assistant.'
        },
        { status: 503 }
      )
    }

    try {
      const job = await startExploreJob()
      return NextResponse.json({ job }, { status: 202 })
    } catch (error) {
      if (error instanceof JobAlreadyRunningError) {
        return NextResponse.json(
          { error: error.message, job: error.job },
          { status: 409 }
        )
      }
      console.error('[ask] failed to start the exploration job:', error)
      return NextResponse.json(
        { error: "Couldn't generate the summary." },
        { status: 500 }
      )
    }
  }
)
