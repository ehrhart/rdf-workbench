import { redirect } from 'next/navigation'
import type { NextRequest } from 'next/server'
import { safeInternalRedirectOrNull } from '@/config/access'
import { getWorkbenchRuntime } from '@/lib/runtime'

export async function GET(request: NextRequest) {
  await (await getWorkbenchRuntime()).auth.logout()

  const requested = safeInternalRedirectOrNull(
    request.nextUrl.searchParams.get('redirect')
  )
  redirect(
    requested ? `/login?redirect=${encodeURIComponent(requested)}` : '/overview'
  )
}
