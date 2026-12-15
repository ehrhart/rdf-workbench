import { NextResponse } from 'next/server'
import { getAiSettings } from '@/lib/ai/ai-settings'
import { getAiConfig } from '@/lib/ai/config'
import type { DatasetProfile } from '@/lib/ai/dataset-profile'
import {
  JobAlreadyRunningError,
  startProfileJob
} from '@/lib/ai/exploration-jobs'
import {
  getProfileSummary,
  loadStoredProfile,
  withLivePrefixes
} from '@/lib/ai/profile-store'
import { buildSystemPrompt } from '@/lib/ai/prompt'
import { renderProfileText } from '@/lib/ai/render'
import { defineRoute } from '@/lib/route'
import { getWorkbenchRuntime } from '@/lib/runtime'

export const GET = defineRoute(
  { access: 'ask', feature: 'ai-ask' },
  async ({ request }) => {
    const runtime = await getWorkbenchRuntime()

    const summary = await getProfileSummary().catch(() => null)
    const wantsFull = new URL(request.url).searchParams.get('full') === '1'

    let profile: DatasetProfile | null = null
    try {
      profile = await withLivePrefixes(await loadStoredProfile())
    } catch (error) {
      console.error('[ask] failed to load stored profile:', error)
    }
    const settings = await getAiSettings()

    if (!wantsFull || !summary) {
      return NextResponse.json({ profile: summary })
    }

    try {
      const profileText = profile ? renderProfileText(profile) : null
      return NextResponse.json({
        profile: summary,
        text: profileText,
        systemPrompt: buildSystemPrompt({
          profile,
          profileText,
          provider: runtime.provider,
          customInstruction: settings.customInstruction,
          graphKnowledge: settings.graphKnowledge
        })
      })
    } catch (error) {
      console.error('[ask] failed to render stored profile:', error)
      return NextResponse.json({
        profile: summary,
        text: null
      })
    }
  }
)

export const POST = defineRoute(
  {
    mutation: true,
    access: 'admin',
    admin403: 'Only administrators can rebuild the dataset profile.',
    feature: 'ai-ask'
  },
  async () => {
    const aiConfig = await getAiConfig()
    if (!aiConfig) {
      return NextResponse.json(
        {
          error:
            "Ask isn't set up on this instance yet. An admin needs to connect an AI provider."
        },
        { status: 503 }
      )
    }

    try {
      const job = await startProfileJob()
      return NextResponse.json({ job }, { status: 202 })
    } catch (error) {
      if (error instanceof JobAlreadyRunningError) {
        return NextResponse.json(
          { error: error.message, job: error.job },
          { status: 409 }
        )
      }
      console.error('[ask] failed to start the profile job:', error)
      return NextResponse.json(
        { error: "Couldn't start the profile build. Try again." },
        { status: 500 }
      )
    }
  }
)
