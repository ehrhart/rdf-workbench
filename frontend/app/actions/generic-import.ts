'use server'

import { type ActionResult, toMessage } from '@/lib/action-result'
import { AuthError } from '@/lib/errors'
import { getWorkbenchRuntime } from '@/lib/runtime'
import { importUrl } from '@/providers/generic/import'

async function requireGenericAccess(): Promise<void> {
  const runtime = await getWorkbenchRuntime()
  const principal = await runtime.auth.getPrincipal()
  if (!principal) throw new AuthError('Authentication required')
  if (runtime.provider !== 'generic') {
    throw new Error("URL import isn't available for this provider")
  }
}

export async function importUrlAction(
  url: string,
  graph?: string
): Promise<ActionResult> {
  try {
    await requireGenericAccess()
    await importUrl(url, graph)
    return { ok: true, message: `Loaded ${url}` }
  } catch (error) {
    return { ok: false, message: toMessage(error, "Couldn't import the data") }
  }
}
