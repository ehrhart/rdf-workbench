/**
 * SQL string literal escaping for ISQL commands. Lives in its own plain
 * module rather than as an export of odbc-connection.ts: a 'use server'
 * file may only export async Server Functions, and this helper must stay
 * synchronous so callers can interpolate its result into query strings.
 */
export const escapeSqlLiteral = (value: string): string =>
  value.replace(/'/g, "''")
