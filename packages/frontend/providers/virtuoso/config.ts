import 'server-only'

import { ConnectionError } from '@/lib/errors'
import { tryCatch } from '@/lib/result'
import { getProviderConfig } from '@/lib/runtime/config'
import { executeIsqlCommand } from '@/providers/virtuoso/odbc-connection'
import { escapeSqlLiteral } from './sql-literal'

export function getVirtuosoConfig() {
  return getProviderConfig('virtuoso')
}
export async function cfgItemValue(
  section: string,
  key: string
): Promise<string | null> {
  const result = await tryCatch(async () => {
    const sqlQuery = `SELECT cfg_item_value(virtuoso_ini_path(), '${escapeSqlLiteral(section)}', '${escapeSqlLiteral(key)}') AS "value"`

    const data = await executeIsqlCommand<{ value: string }[]>(sqlQuery)
    return data[0]?.value
  })

  if (!result.success) {
    if (result.error instanceof ConnectionError) {
      console.warn(
        `Virtuoso adapter unavailable - cannot fetch config ${section}.${key}:`,
        result.error.message
      )
      return null
    }
    console.error('Error executing cfg_item_value:', result.error)
    throw result.error
  }

  return result.data ?? null
}
