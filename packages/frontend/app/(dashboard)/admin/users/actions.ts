'use server'

import { revalidatePath } from 'next/cache'
import { type ActionResult, toMessage } from '@/lib/action-result'
import {
  type CreateUserInput,
  type CreateUserReceipt,
  createLocalUser,
  resetLocalUserPassword,
  setLocalUserDisabled,
  setLocalUserRole
} from '@/lib/local-auth'
import { requireAdminPrincipal } from '@/lib/runtime'

export type CreateUserActionResult =
  | { ok: true; mode: 'manual'; message: string }
  | { ok: true; mode: 'temporary'; message: string; oneTimePassword: string }
  | { ok: false; message: string }

export async function createUserAction(
  input: CreateUserInput
): Promise<CreateUserActionResult> {
  try {
    await requireAdminPrincipal({ feature: 'user-admin' })
    const receipt: CreateUserReceipt = await createLocalUser(input)
    revalidatePath('/admin/users')
    return receipt.mode === 'temporary'
      ? {
          ok: true,
          mode: 'temporary',
          message: `User ${input.username} created`,
          oneTimePassword: receipt.oneTimePassword
        }
      : {
          ok: true,
          mode: 'manual',
          message: `User ${input.username} created`
        }
  } catch (error) {
    return {
      ok: false,
      message: toMessage(error, "Couldn't complete the action.")
    }
  }
}

export async function setUserDisabledAction(
  userId: string,
  disabled: boolean
): Promise<ActionResult> {
  try {
    await requireAdminPrincipal({ feature: 'user-admin' })
    await setLocalUserDisabled(userId, disabled)
    revalidatePath('/admin/users')
    return { ok: true, message: disabled ? 'User disabled' : 'User enabled' }
  } catch (error) {
    return {
      ok: false,
      message: toMessage(error, "Couldn't complete the action.")
    }
  }
}

export async function setUserRoleAction(
  userId: string,
  role: 'admin' | 'user'
): Promise<ActionResult> {
  try {
    await requireAdminPrincipal({ feature: 'user-admin' })
    await setLocalUserRole(userId, role)
    revalidatePath('/admin/users')
    return {
      ok: true,
      message:
        role === 'admin'
          ? 'Role changed to administrator'
          : 'Role changed to user'
    }
  } catch (error) {
    return {
      ok: false,
      message: toMessage(error, "Couldn't complete the action.")
    }
  }
}

export type ResetUserPasswordActionResult =
  | { ok: true; message: string; oneTimePassword: string }
  | { ok: false; message: string }

export async function resetUserPasswordAction(
  userId: string
): Promise<ResetUserPasswordActionResult> {
  try {
    await requireAdminPrincipal({ feature: 'user-admin' })
    const oneTimePassword = await resetLocalUserPassword(userId)
    revalidatePath('/admin/users')
    return {
      ok: true,
      message: 'Password reset',
      oneTimePassword
    }
  } catch (error) {
    return {
      ok: false,
      message: toMessage(error, "Couldn't complete the action.")
    }
  }
}
