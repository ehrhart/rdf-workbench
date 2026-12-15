'use server'

import { executeIsqlCommand } from '@/providers/virtuoso/odbc-connection'
import { parseStatusStats, statusSourcedVariables } from './status-stats'
import { allSystemVariables } from './variables'

type StatValue = string | number | null

const allowedVariables = new Set(allSystemVariables)

function fetchStatusText(): Promise<string> {
  return executeIsqlCommand<Record<string, unknown>[]>('SELECT status()').then(
    (rows) => rows.map((row) => String(Object.values(row)[0] ?? '')).join('\n')
  )
}

export async function sysStat(
  id: string | string[]
): Promise<Record<string, StatValue>> {
  const ids = Array.isArray(id) ? id : [id]
  for (const requested of ids) {
    if (!allowedVariables.has(requested)) {
      throw new Error('Unknown system variable')
    }
  }

  try {
    const selectClauses = ids.map((item) => `sys_stat('${item}') AS "${item}"`)
    const sqlQuery = `SELECT ${selectClauses.join(', ')}`

    const data = await executeIsqlCommand<Record<string, unknown>[]>(sqlQuery)
    const result = data[0]
    const keys = Object.keys(result)
    const values = Object.values(result)
    const stats = keys.reduce<Record<string, StatValue>>((acc, key, index) => {
      const value = values[index]
      acc[key] =
        typeof value === 'string' || typeof value === 'number' ? value : null
      return acc
    }, {})

    if (ids.some((id) => statusSourcedVariables.has(id))) {
      const statusStats = await fetchStatusText()
        .then(parseStatusStats)
        .catch((error) => {
          console.error('Error reading status() statistics:', error)
          return null
        })

      for (const id of ids) {
        if (statusSourcedVariables.has(id)) {
          stats[id] = statusStats?.[id] ?? null
        }
      }
    }

    return stats
  } catch (error) {
    console.error('Error executing sys_stat:', error)
    throw new Error("Couldn't read system statistics.")
  }
}
