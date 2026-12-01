import 'server-only'

import { createReadStream } from 'node:fs'
import http from 'node:http'
import https from 'node:https'
import { basename } from 'node:path'
import FormData from 'form-data'
import { NextResponse } from 'next/server'
import { getVirtuosoConfig } from './config'

const ADAPTER_TIMEOUT_MS = 30_000
const UPLOAD_TIMEOUT_MS = 10 * 60 * 1000

export interface AdapterRequestInit {
  method?: string
  /** JSON body; adds the JSON content type and stringifies. */
  json?: unknown
  /**
   * A non-JSON upstream error body keeps the upstream status with the
   * fallback copy instead of becoming a local 500 (cancel, snippet, url).
   */
  tolerant?: boolean
  /** Replaces a non-JSON upstream success body (cancel). */
  successFallback?: unknown
  /** Re-emits the upstream status on success instead of 200 (graphs). */
  passthroughStatus?: boolean
  /** Overrides the default 30-second timeout. */
  timeoutMs?: number
}

/**
 * Performs the adapter call and returns the response to hand back to the
 * workbench client. Throws when a strict-mode parse hits a non-JSON
 * upstream body — on the error branch (the pinned behavior the handler's
 * catch converts into a local 500) or on the success branch when no
 * `successFallback` covers it — or when the fetch itself fails.
 */
export async function adapterRequest(
  path: string,
  init: AdapterRequestInit,
  fallback: string
): Promise<NextResponse> {
  const config = getVirtuosoConfig()
  const headers: Record<string, string> = {
    'X-Adapter-Token': config.VIRTUOSO_ADAPTER_TOKEN
  }

  let body: string | undefined
  if (init.json !== undefined) {
    headers['Content-Type'] = 'application/json'
    body = JSON.stringify(init.json)
  }

  const response = await fetch(`${config.VIRTUOSO_ADAPTER_URL}${path}`, {
    method: init.method,
    signal: AbortSignal.timeout(init.timeoutMs ?? ADAPTER_TIMEOUT_MS),
    headers,
    ...(body === undefined ? {} : { body })
  })

  if (!response.ok) {
    if (init.tolerant) {
      const errorData = (await response.json().catch(() => ({}))) as {
        error?: string
      }
      return NextResponse.json(
        { error: errorData.error || fallback },
        { status: response.status }
      )
    }

    const errorData = (await response.json()) as { error?: string }
    return NextResponse.json(
      { error: errorData.error || fallback },
      { status: response.status }
    )
  }

  const data =
    init.successFallback === undefined
      ? await response.json()
      : await response.json().catch(() => init.successFallback)

  return init.passthroughStatus
    ? NextResponse.json(data, { status: response.status })
    : NextResponse.json(data)
}

export function adapterHeaders(
  extra: Record<string, string> = {}
): Record<string, string> {
  return {
    'X-Adapter-Token': getVirtuosoConfig().VIRTUOSO_ADAPTER_TOKEN,
    ...extra
  }
}

export interface StagedUploadResult {
  status: number
  data: string
}

/**
 * Streams a staged upload file to the adapter's import upload endpoint
 * over node http, so multi-hundred-MB files never buffer in memory.
 */
export function uploadStagedFile(
  filePath: string,
  filename: string
): Promise<StagedUploadResult> {
  const adapterUrl = getVirtuosoConfig().VIRTUOSO_ADAPTER_URL

  const formData = new FormData()
  const fileStream = createReadStream(filePath)
  formData.append('file', fileStream, {
    filename: basename(filename).replace(/[\r\n]/g, '')
  })

  const url = new URL(adapterUrl)
  const isHttps = url.protocol === 'https:'
  const httpModule = isHttps ? https : http

  return new Promise<StagedUploadResult>((resolve, reject) => {
    const timeout = setTimeout(() => {
      reject(new Error('The upload timed out. Try again.'))
    }, UPLOAD_TIMEOUT_MS)

    const options = {
      hostname: url.hostname,
      port: url.port || (isHttps ? 443 : 80),
      path: '/api/import/upload',
      method: 'POST',
      headers: {
        ...formData.getHeaders(),
        'X-Adapter-Token': getVirtuosoConfig().VIRTUOSO_ADAPTER_TOKEN
      }
    }

    const uploadReq = httpModule.request(options, (res) => {
      let data = ''

      res.on('data', (chunk) => {
        data += chunk
      })

      res.on('end', () => {
        clearTimeout(timeout)
        resolve({ status: res.statusCode || 500, data })
      })

      res.on('error', (error) => {
        clearTimeout(timeout)
        reject(error)
      })
    })

    uploadReq.on('error', (error) => {
      clearTimeout(timeout)
      reject(error)
    })

    formData.pipe(uploadReq)
  })
}
