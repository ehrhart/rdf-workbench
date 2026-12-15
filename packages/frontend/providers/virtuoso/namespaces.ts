'use server'

import { tryCatch } from '@/lib/result'
import { executeIsqlCommand } from './odbc-connection'
import { escapeSqlLiteral } from './sql-literal'

export async function getPrefixes(): Promise<Record<string, string>> {
  const result = await executeIsqlCommand<
    {
      NS_PREFIX: string
      NS_URL: string
    }[]
  >(
    'SELECT NS_PREFIX, NS_URL FROM DB.DBA.SYS_XML_PERSISTENT_NS_DECL ORDER BY LOWER(NS_PREFIX)'
  )
  return result.reduce(
    (acc, { NS_PREFIX, NS_URL }) => {
      acc[NS_PREFIX] = NS_URL
      return acc
    },
    {} as Record<string, string>
  )
}

export async function addPrefix(
  prefix: string,
  namespace: string
): Promise<Record<string, string>> {
  const sanitizedPrefix = escapeSqlLiteral(prefix)
  const sanitizedNamespace = escapeSqlLiteral(namespace)

  await executeIsqlCommand(
    `DB.DBA.XML_SET_NS_DECL('${sanitizedPrefix}', '${sanitizedNamespace}', 2)`
  )

  const allPrefixes = await getPrefixes()
  const newNamespace = allPrefixes[prefix]

  if (!newNamespace) {
    throw new Error("Prefix was added but couldn't be retrieved")
  }

  return {
    [prefix]: newNamespace
  }
}

export async function updatePrefix(
  oldPrefix: string,
  newPrefix: string,
  namespace: string
) {
  const sanitizedOldPrefix = escapeSqlLiteral(oldPrefix)
  const sanitizedNewPrefix = escapeSqlLiteral(newPrefix)
  const sanitizedNamespace = escapeSqlLiteral(namespace)

  const currentNamespaces = await getPrefixes()
  const currentNamespace = currentNamespaces[oldPrefix]

  if (!currentNamespace) {
    throw new Error('Namespace not found')
  }

  const sanitizedCurrentNamespace = escapeSqlLiteral(currentNamespace)

  const result = await tryCatch(async () => {
    await executeIsqlCommand(
      `DB.DBA.XML_REMOVE_NS_BY_PREFIX('${sanitizedOldPrefix}', 2)`
    )

    await executeIsqlCommand(
      `DB.DBA.XML_SET_NS_DECL('${sanitizedNewPrefix}', '${sanitizedNamespace}', 2)`
    )
  })

  if (!result.success) {
    await tryCatch(async () =>
      executeIsqlCommand(
        `DB.DBA.XML_SET_NS_DECL('${sanitizedOldPrefix}', '${sanitizedCurrentNamespace}', 2)`
      )
    )
    throw result.error
  }

  const updatedNamespaces = await getPrefixes()
  const updatedNamespace = updatedNamespaces[newPrefix]

  if (!updatedNamespace) {
    throw new Error("Namespace was updated but couldn't be retrieved")
  }

  return {
    [newPrefix]: updatedNamespace
  }
}

export async function deletePrefix(prefix: string): Promise<void> {
  const currentPrefixes = await getPrefixes()
  const prefixToDelete = currentPrefixes[prefix]

  if (!prefixToDelete) {
    throw new Error('Prefix not found')
  }

  const sanitizedPrefix = escapeSqlLiteral(prefix)

  await executeIsqlCommand(
    `DB.DBA.XML_REMOVE_NS_BY_PREFIX('${sanitizedPrefix}', 2)`
  )
}
