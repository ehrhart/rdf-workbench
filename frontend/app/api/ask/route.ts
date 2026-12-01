import { createOpenAICompatible } from '@ai-sdk/openai-compatible'
import {
  convertToModelMessages,
  stepCountIs,
  streamText,
  type UIMessage
} from 'ai'
import { NextResponse } from 'next/server'
import { getAiSettings } from '@/lib/ai/ai-settings'
import type { AskMessageMetadata } from '@/lib/ai/ask-contract'
import { createAskTools } from '@/lib/ai/ask-tools'
import { getAiConfig } from '@/lib/ai/config'
import { loadOrBuildProfile, withLivePrefixes } from '@/lib/ai/profile-store'
import { buildSystemPrompt } from '@/lib/ai/prompt'
import { renderProfileText } from '@/lib/ai/render'
import { defineRoute } from '@/lib/route'
import { getWorkbenchRuntime } from '@/lib/runtime'

export const POST = defineRoute(
  {
    mutation: true,
    access: 'ask',
    feature: 'ai-ask',
    anonymousRateLimit: { bucket: 'ask', max: 10, windowMs: 60_000 }
  },
  async ({ request }) => {
    const startedAt = Date.now()
    const runtime = await getWorkbenchRuntime()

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

    const payload = (await request.json().catch(() => null)) as
      | { messages?: UIMessage[] }
      | UIMessage[]
      | null
    const uiMessages = Array.isArray(payload)
      ? payload
      : (payload?.messages ?? null)
    if (!uiMessages || !Array.isArray(uiMessages) || uiMessages.length === 0) {
      return NextResponse.json(
        { error: 'No messages provided' },
        { status: 400 }
      )
    }

    const [profile, settings] = await Promise.all([
      loadOrBuildProfile().then((loaded) => withLivePrefixes(loaded)),
      getAiSettings()
    ])
    const profileText = profile ? renderProfileText(profile) : null
    const system = buildSystemPrompt({
      profile,
      profileText,
      provider: runtime.provider,
      customInstruction: settings.customInstruction,
      graphKnowledge: settings.graphKnowledge,
      stepBudget: aiConfig.AI_MAX_STEPS
    })

    const provider = createOpenAICompatible({
      name: 'rdf-workbench-ask',
      baseURL: aiConfig.AI_BASE_URL,
      apiKey: aiConfig.AI_API_KEY
    })

    let stepCount = 0
    const result = streamText({
      model: provider(aiConfig.AI_MODEL),
      system,
      messages: await convertToModelMessages(uiMessages),
      tools: createAskTools(runtime, profile),
      stopWhen: stepCountIs(aiConfig.AI_MAX_STEPS),
      onError: ({ error }) => {
        console.error('[ask] stream error:', error)
      }
    })

    return result.toUIMessageStreamResponse({
      messageMetadata: ({ part }) => {
        if (part.type === 'start-step') {
          stepCount += 1
          return undefined
        }
        if (part.type === 'finish') {
          const metadata: AskMessageMetadata = {
            durationMs: Date.now() - startedAt,
            stepCount,
            budgetReached:
              part.finishReason === 'tool-calls' &&
              stepCount >= aiConfig.AI_MAX_STEPS,
            usage: {
              inputTokens: part.totalUsage?.inputTokens,
              outputTokens: part.totalUsage?.outputTokens
            }
          }
          return metadata
        }
        return undefined
      }
    })
  }
)
