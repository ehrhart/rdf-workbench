'use server'

import { AuthError, QueryError } from '@/lib/errors'
import { getWorkbenchRuntime, requireAdminPrincipal } from '@/lib/runtime'
import type { GraphMutations, WorkbenchRuntime } from '@/lib/runtime/contracts'

async function availableGraphMutations(
  runtime: WorkbenchRuntime
): Promise<GraphMutations> {
  if (!runtime.graphMutations) {
    throw new QueryError('Graph mutations are not available for this provider')
  }
  return runtime.graphMutations
}

async function mutationsWithAccess(): Promise<GraphMutations> {
  const runtime = await getWorkbenchRuntime()
  const principal = await runtime.auth.getPrincipal()
  if (!principal) throw new AuthError('Authentication required')
  return availableGraphMutations(runtime)
}

async function mutationsWithAdminAccess(): Promise<GraphMutations> {
  await requireAdminPrincipal()
  return availableGraphMutations(await getWorkbenchRuntime())
}

export async function getGraphTripleCount(uri: string): Promise<number> {
  const mutations = await mutationsWithAccess()
  return mutations.getGraphTripleCount(uri)
}

export async function deleteGraph(uri: string): Promise<void> {
  const mutations = await mutationsWithAdminAccess()
  await mutations.deleteGraph(uri)
}

export async function clearRepository(): Promise<void> {
  const mutations = await mutationsWithAdminAccess()
  await mutations.clearRepository()
}
