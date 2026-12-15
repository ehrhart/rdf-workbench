'use server'

import { revalidatePath } from 'next/cache'
import { type ActionResult, toMessage } from '@/lib/action-result'
import { validateDereferencePath } from '@/lib/dereference/rules'
import { getWorkbenchRuntime, requireAdminPrincipal } from '@/lib/runtime'

export async function createDereferencePathAction(
  path: string
): Promise<ActionResult> {
  try {
    const runtime = await getWorkbenchRuntime()
    await requireAdminPrincipal({ feature: 'dereference' })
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
    await requireAdminPrincipal({ feature: 'dereference' })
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
    await requireAdminPrincipal({ feature: 'dereference' })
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
