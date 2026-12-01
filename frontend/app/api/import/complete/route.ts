import { stat, unlink } from 'node:fs/promises'
import { after, NextResponse } from 'next/server'
import { defineRoute, withProviderGate } from '@/lib/route'
import { cleanStaleUploads } from '@/lib/upload-cleanup'
import { stagedUploadPath } from '@/lib/upload-paths'
import { uploadStagedFile } from '@/providers/virtuoso/adapter-client'
import { getVirtuosoConfig } from '@/providers/virtuoso/config'

/**
 * After chunks are uploaded, this endpoint forwards the complete file
 * to the Virtuoso adapter using streaming to support large files.
 */
export const POST = defineRoute(
  { mutation: true, access: 'principal' },
  withProviderGate(getVirtuosoConfig, async ({ request, principal }) => {
    after(async () => {
      await cleanStaleUploads()
    })

    let filename = ''

    try {
      const body = await request.json()
      filename = body.filename

      if (!filename || typeof filename !== 'string') {
        return NextResponse.json(
          { error: 'Filename is required.' },
          { status: 400 }
        )
      }

      let filePath: string
      try {
        filePath = stagedUploadPath(principal.id, filename)
      } catch {
        return NextResponse.json(
          { error: "That filename can't be used." },
          { status: 400 }
        )
      }

      try {
        await stat(filePath)
      } catch {
        return NextResponse.json(
          { error: "Couldn't find the uploaded file. Try uploading it again." },
          { status: 404 }
        )
      }

      const uploadResult = await uploadStagedFile(filePath, filename)

      try {
        await unlink(filePath)
      } catch (unlinkError) {
        console.error('Failed to delete temporary file:', unlinkError)
      }

      if (uploadResult.status < 200 || uploadResult.status >= 300) {
        console.error(
          'Upload failed with status:',
          uploadResult.status,
          'data:',
          uploadResult.data
        )
        let errorData: { error?: string } = {}
        try {
          errorData = JSON.parse(uploadResult.data)
        } catch {
          errorData = { error: uploadResult.data }
        }
        return NextResponse.json(
          { error: errorData.error || "Couldn't upload the file." },
          { status: uploadResult.status }
        )
      }

      let data: unknown
      try {
        data = JSON.parse(uploadResult.data)
      } catch {
        data = { message: 'Upload successful' }
      }

      return NextResponse.json(data)
    } catch (error: unknown) {
      const err = error as Error
      console.error('Error in /api/import/complete:', err)

      if (filename) {
        try {
          await unlink(stagedUploadPath(principal.id, filename))
        } catch {}
      }

      const isDevelopment = process.env.NODE_ENV === 'development'
      const errorResponse = isDevelopment
        ? {
            error: err.message || "Couldn't upload the file.",
            stack: err.stack,
            name: err.name
          }
        : { error: err.message || "Couldn't upload the file." }

      return NextResponse.json(errorResponse, { status: 500 })
    }
  })
)
