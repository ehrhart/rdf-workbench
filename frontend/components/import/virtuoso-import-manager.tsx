'use client'

import { FileText, Link2, Upload } from 'lucide-react'
import { ChunkUploader } from 'nextjs-chunk-upload-action'
import {
  type ChangeEvent,
  type DragEvent,
  useCallback,
  useRef,
  useState
} from 'react'
import { toast } from 'sonner'
import { chunkUploadAction } from '@/app/actions/chunk-upload'
import { DashboardHeader } from '@/components/dashboard/header'
import { DashboardShell } from '@/components/dashboard/shell'
import { FileForm } from '@/components/import/file-form'
import { JobTable } from '@/components/import/job-table'
import { SnippetForm } from '@/components/import/snippet-form'
import { UrlForm } from '@/components/import/url-form'
import { useImportJobs } from '@/components/import/use-import-jobs'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { readJsonOrThrow } from '@/lib/client/http'
import {
  extractFilename,
  type RdfFormatId,
  resolveExtensionForFormat
} from '@/lib/import/bulk-load-jobs'
import { tryCatch } from '@/lib/result'
import type {
  BulkLoadRequest,
  BulkLoadTriggerResponse,
  MutationSuccessResponse,
  UploadResponse
} from '@/types/import'

export default function VirtuosoImportManager() {
  const [activeTab, setActiveTab] = useState<'file' | 'url' | 'snippet'>('file')
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const [file, setFile] = useState<File | null>(null)
  const [fileGraphIri, setFileGraphIri] = useState('')
  const [uploading, setUploading] = useState(false)
  const [processing, setProcessing] = useState(false)
  const [uploadProgress, setUploadProgress] = useState(0)
  const [dragOver, setDragOver] = useState(false)

  const [sourceUrl, setSourceUrl] = useState('')
  const [urlGraphIri, setUrlGraphIri] = useState('')
  const [urlFormat, setUrlFormat] = useState<RdfFormatId | 'auto'>('auto')
  const [urlLoading, setUrlLoading] = useState(false)

  const [snippetContent, setSnippetContent] = useState('')
  const [snippetGraphIri, setSnippetGraphIri] = useState('')
  const [snippetFormat, setSnippetFormat] = useState<RdfFormatId>('ttl')
  const [snippetLoading, setSnippetLoading] = useState(false)

  const { fetchJobs, sortedJobs } = useImportJobs()

  const queueBulkLoad = useCallback(async (payload: BulkLoadRequest) => {
    const loadResponse = await fetch('/api/import/bulk-load', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(payload)
    })

    return readJsonOrThrow<BulkLoadTriggerResponse>(
      loadResponse,
      "Couldn't queue the import."
    )
  }, [])

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const selectedFile = event.target.files?.[0]
    if (selectedFile) {
      setFile(selectedFile)
    }
  }

  const handleDragOver = (event: DragEvent<HTMLButtonElement>) => {
    event.preventDefault()
    event.stopPropagation()
    setDragOver(true)
  }

  const handleDragLeave = (event: DragEvent<HTMLButtonElement>) => {
    event.preventDefault()
    event.stopPropagation()
    setDragOver(false)
  }

  const handleDrop = (event: DragEvent<HTMLButtonElement>) => {
    event.preventDefault()
    event.stopPropagation()
    setDragOver(false)

    const droppedFile = event.dataTransfer.files?.[0]
    if (droppedFile) {
      setFile(droppedFile)
    }
  }

  const handleFileUpload = async () => {
    if (!file) {
      toast.error('Choose a file to import')
      return
    }

    if (!fileGraphIri.trim()) {
      toast.error('Specify a target graph IRI')
      return
    }

    setUploading(true)
    setUploadProgress(0)

    const uploader = new ChunkUploader({
      file,
      onChunkUpload: chunkUploadAction,
      metadata: { name: file.name, totalSize: file.size },
      onChunkComplete: (bytesAccepted, bytesTotal) => {
        const progress = Math.round((bytesAccepted / bytesTotal) * 100)
        setUploadProgress(progress)
      },
      onError: (error) => {
        console.error('Chunk upload error:', error)
        const err = error as Error
        toast.error(err.message || "Couldn't upload the file.")
        setUploading(false)
        setProcessing(false)
        setUploadProgress(0)
      },
      onSuccess: async () => {
        try {
          // After chunks are uploaded, forward the file to the Virtuoso adapter
          setProcessing(true)
          const completeResponse = await fetch('/api/import/complete', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json'
            },
            body: JSON.stringify({ filename: file.name })
          })

          const uploadData = await readJsonOrThrow<UploadResponse>(
            completeResponse,
            "Couldn't finish the upload."
          )
          const savedFilename = uploadData.filename || file.name

          toast.success(`Uploaded ${savedFilename}`)

          await queueBulkLoad({
            filename: savedFilename,
            graphIri: fileGraphIri
          })
          toast.success('Job queued')

          setFile(null)
          setFileGraphIri('')
          setUploadProgress(0)
          if (fileInputRef.current) {
            fileInputRef.current.value = ''
          }

          await fetchJobs()
        } catch (error) {
          const err = error as Error
          console.error('Error completing upload:', err)
          toast.error(err.message || "Couldn't finish the upload.")
        } finally {
          setUploading(false)
          setProcessing(false)
        }
      }
    })

    uploader.start()
  }

  const handleUrlImport = async () => {
    if (!sourceUrl.trim()) {
      toast.error('Enter a source URL')
      return
    }

    if (!urlGraphIri.trim()) {
      toast.error('Specify a target graph IRI')
      return
    }

    setUrlLoading(true)

    const result = await tryCatch(async () => {
      const payload = {
        url: sourceUrl.trim(),
        extension: resolveExtensionForFormat(urlFormat)
      }

      const response = await fetch('/api/import/url', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(payload)
      })

      const data = await readJsonOrThrow<UploadResponse>(
        response,
        "Couldn't import from the URL."
      )
      const savedFilename = data.filename || extractFilename(payload.url)

      toast.success('Fetched from URL')

      await queueBulkLoad({ filename: savedFilename, graphIri: urlGraphIri })
      return savedFilename
    })

    if (!result.success) {
      const err = result.error as Error
      console.error('Error importing from URL:', err)
      toast.error(err.message || "Couldn't import from the URL.")
    } else {
      toast.success('Job queued')
      setSourceUrl('')
      setUrlGraphIri('')
      setUrlFormat('auto')
      await fetchJobs()
    }

    setUrlLoading(false)
  }

  const handleSnippetImport = async () => {
    if (!snippetContent.trim()) {
      toast.error('Paste an RDF snippet to import')
      return
    }

    if (!snippetGraphIri.trim()) {
      toast.error('Specify a target graph IRI')
      return
    }

    setSnippetLoading(true)

    const result = await tryCatch(async () => {
      const payload = {
        content: snippetContent,
        extension: resolveExtensionForFormat(snippetFormat)
      }

      const response = await fetch('/api/import/snippet', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(payload)
      })

      const data = await readJsonOrThrow<UploadResponse>(
        response,
        "Couldn't save the snippet."
      )
      const savedFilename =
        data.filename ||
        `snippet${resolveExtensionForFormat(snippetFormat) ?? '.ttl'}`

      toast.success('Snippet imported')

      await queueBulkLoad({
        filename: savedFilename,
        graphIri: snippetGraphIri
      })
      return savedFilename
    })

    if (!result.success) {
      const err = result.error as Error
      console.error('Error importing snippet:', err)
      toast.error(err.message || "Couldn't import the snippet.")
    } else {
      toast.success('Job queued')
      setSnippetContent('')
      setSnippetGraphIri('')
      await fetchJobs()
    }

    setSnippetLoading(false)
  }

  const handleCancelJob = useCallback(
    async (jobId: string) => {
      const result = await tryCatch(async () => {
        const response = await fetch('/api/import/cancel', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({ jobId })
        })

        await readJsonOrThrow<MutationSuccessResponse>(
          response,
          "Couldn't cancel the job."
        )
      })

      if (!result.success) {
        const err = result.error as Error
        console.error('Error cancelling job:', err)
        toast.error(err.message || "Couldn't cancel the job.")
      } else {
        toast.success('Job cancelled')
        await fetchJobs()
      }
    },
    [fetchJobs]
  )

  const handleDeleteFile = useCallback(
    async (filename: string) => {
      if (!filename) {
        toast.error("Couldn't delete that file — its name is unknown.")
        return
      }

      const result = await tryCatch(async () => {
        const response = await fetch(
          `/api/import?filename=${encodeURIComponent(filename)}`,
          {
            method: 'DELETE'
          }
        )

        await readJsonOrThrow<MutationSuccessResponse>(
          response,
          "Couldn't delete the file."
        )
      })

      if (!result.success) {
        const err = result.error as Error
        console.error('Error deleting file:', err)
        toast.error(err.message || "Couldn't delete the file.")
      } else {
        toast.success('File deleted')
        await fetchJobs()
      }
    },
    [fetchJobs]
  )

  return (
    <DashboardShell>
      <DashboardHeader
        heading="Import data"
        text="Load RDF data into Virtuoso from files, URLs, or snippets."
      />
      <div className="flex flex-col gap-4">
        <Tabs
          value={activeTab}
          onValueChange={(value) =>
            setActiveTab(value as 'file' | 'url' | 'snippet')
          }
        >
          <TabsList className="grid w-full gap-2 md:w-[640px] md:grid-cols-3 mb-0">
            <TabsTrigger
              value="file"
              className="flex items-center gap-2 truncate"
            >
              <Upload className="h-4 w-4" />
              <span>Upload file</span>
            </TabsTrigger>
            <TabsTrigger
              value="url"
              className="flex items-center gap-2 truncate"
            >
              <Link2 className="h-4 w-4" />
              <span>Fetch from URL</span>
            </TabsTrigger>
            <TabsTrigger
              value="snippet"
              className="flex items-center gap-2 truncate"
            >
              <FileText className="h-4 w-4" />
              <span>Paste snippet</span>
            </TabsTrigger>
          </TabsList>

          <FileForm
            file={file}
            setFile={setFile}
            fileGraphIri={fileGraphIri}
            setFileGraphIri={setFileGraphIri}
            uploading={uploading}
            processing={processing}
            uploadProgress={uploadProgress}
            dragOver={dragOver}
            fileInputRef={fileInputRef}
            handleFileChange={handleFileChange}
            handleDragOver={handleDragOver}
            handleDragLeave={handleDragLeave}
            handleDrop={handleDrop}
            handleFileUpload={handleFileUpload}
          />

          <UrlForm
            sourceUrl={sourceUrl}
            setSourceUrl={setSourceUrl}
            urlGraphIri={urlGraphIri}
            setUrlGraphIri={setUrlGraphIri}
            urlLoading={urlLoading}
            handleUrlImport={handleUrlImport}
          />

          <SnippetForm
            snippetContent={snippetContent}
            setSnippetContent={setSnippetContent}
            snippetGraphIri={snippetGraphIri}
            setSnippetGraphIri={setSnippetGraphIri}
            snippetFormat={snippetFormat}
            setSnippetFormat={setSnippetFormat}
            snippetLoading={snippetLoading}
            handleSnippetImport={handleSnippetImport}
          />
        </Tabs>

        <JobTable
          sortedJobs={sortedJobs}
          fetchJobs={fetchJobs}
          handleCancelJob={handleCancelJob}
          handleDeleteFile={handleDeleteFile}
        />
      </div>
    </DashboardShell>
  )
}
