import { NextResponse } from 'next/server'
import type { AiJobKind } from '@/lib/ai/ask-contract'
import { cancelJob, latestJobs } from '@/lib/ai/exploration-jobs'
import { defineRoute } from '@/lib/route'

const KINDS: readonly AiJobKind[] = ['explore', 'profile']

function parseKind(value: string | null): AiJobKind | null {
  return KINDS.find((kind) => kind === value) ?? null
}

export const GET = defineRoute(
  {
    access: 'admin',
    admin403: 'Only administrators can manage AI jobs',
    feature: 'ai-ask'
  },
  async () => NextResponse.json(await latestJobs())
)

export const DELETE = defineRoute(
  {
    mutation: true,
    access: 'admin',
    admin403: 'Only administrators can manage AI jobs',
    feature: 'ai-ask'
  },
  async ({ request }) => {
    const kind = parseKind(new URL(request.url).searchParams.get('kind'))
    if (!kind) {
      return NextResponse.json({ error: 'Unknown job kind' }, { status: 400 })
    }

    await cancelJob(kind)
    return new NextResponse(null, { status: 204 })
  }
)
