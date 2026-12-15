import 'server-only'

import { getProviderConfig } from '@/lib/runtime/config'

export const GENERIC_LABEL = 'Generic SPARQL'

export function genericConfig() {
  return getProviderConfig('generic')
}
