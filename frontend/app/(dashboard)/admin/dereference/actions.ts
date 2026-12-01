'use server'

import { revalidatePath } from 'next/cache'
import { type ActionResult, toMessage } from '@/lib/action-result'
import { validateDereferencePath } from '@/lib/dereference/rules'
import { getWorkbenchRuntime, requireFeature } from '@/lib/runtime'

async function requireDereferenceAdmin(): Promise<void> {
  await requireFeature('dereference')
  await (await getWorkbenchRuntime()).auth.requireRole('admin')
}

export async function createDereferencePathAction(
  path: string
): Promise<ActionResult> {
  try {
    const runtime = await getWorkbenchRuntime()
    await requireDereferenceAdmin()
    const validated = validateDereferencePath(path, runtime.provider)
    await runtime.dereference.create(validated)
    revalidatePath('/admin/dereference')
    return { ok: true, message: `Path "/${validated}" added` }
  } catch (error) {
    return {
      ok: false,
      message: toMessage(error, "Couldn't complete the action.")
    }
  }
}

export async function renameDereferencePathAction(
  oldPath: string,
  newPath: string
): Promise<ActionResult> {
  try {
    const runtime = await getWorkbenchRuntime()
    await requireDereferenceAdmin()
    const validated = validateDereferencePath(newPath, runtime.provider)
    await runtime.dereference.rename(oldPath, validated)
    revalidatePath('/admin/dereference')
    return {
      ok: true,
      message: `Path "/${oldPath.trim()}" renamed to "/${validated}"`
    }
  } catch (error) {
    return {
      ok: false,
      message: toMessage(error, "Couldn't complete the action.")
    }
  }
}

export async function removeDereferencePathAction(
  path: string
): Promise<ActionResult> {
  try {
    const runtime = await getWorkbenchRuntime()
    await requireDereferenceAdmin()
    await runtime.dereference.remove(path)
    revalidatePath('/admin/dereference')
    return { ok: true, message: `Path "/${path.trim()}" removed` }
  } catch (error) {
    return {
      ok: false,
      message: toMessage(error, "Couldn't complete the action.")
    }
  }
}
