'use client'

import { cn } from 'cn'
import { Loader2, Upload, X } from 'lucide-react'
import type { ChangeEvent, DragEvent, RefObject } from 'react'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle
} from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { TabsContent } from '@/components/ui/tabs'

export function FileForm({
  file,
  setFile,
  fileGraphIri,
  setFileGraphIri,
  uploading,
  processing,
  uploadProgress,
  dragOver,
  fileInputRef,
  handleFileChange,
  handleDragOver,
  handleDragLeave,
  handleDrop,
  handleFileUpload
}: {
  file: File | null
  setFile: (file: File | null) => void
  fileGraphIri: string
  setFileGraphIri: (value: string) => void
  uploading: boolean
  processing: boolean
  uploadProgress: number
  dragOver: boolean
  fileInputRef: RefObject<HTMLInputElement | null>
  handleFileChange: (event: ChangeEvent<HTMLInputElement>) => void
  handleDragOver: (event: DragEvent<HTMLButtonElement>) => void
  handleDragLeave: (event: DragEvent<HTMLButtonElement>) => void
  handleDrop: (event: DragEvent<HTMLButtonElement>) => void
  handleFileUpload: () => Promise<void>
}) {
  return (
    <TabsContent value="file" className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle>Upload RDF file</CardTitle>
          <CardDescription>
            Drag and drop a file or browse your computer. Supported formats
            include Turtle, TriG, N-Triples, RDF/XML, JSON-LD, and compressed
            archives.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form
            className="space-y-6"
            onSubmit={(event) => {
              event.preventDefault()
              void handleFileUpload()
            }}
          >
            <button
              type="button"
              className={cn(
                'flex w-full flex-col items-center justify-center gap-3 rounded-lg border-2 border-dashed p-10 text-center transition-colors',
                dragOver
                  ? 'border-primary bg-primary/10 text-primary'
                  : 'border-muted-foreground/30 bg-muted/20 hover:border-primary/50'
              )}
              onClick={() => fileInputRef.current?.click()}
              onDragOver={handleDragOver}
              onDragLeave={handleDragLeave}
              onDrop={handleDrop}
            >
              <input
                ref={fileInputRef}
                id="file-upload"
                type="file"
                className="hidden"
                onChange={handleFileChange}
                accept=".rdf,.owl,.ttl,.nt,.n3,.nq,.trig,.xml,.gz,.bz2,.xz"
              />
              <Upload className="h-10 w-10 text-muted-foreground" />
              <div className="space-y-1">
                <p className="text-sm font-medium">
                  {file ? file.name : 'Drop an RDF file or click to browse'}
                </p>
                <p className="text-xs text-muted-foreground">
                  Large files are supported.
                </p>
              </div>
            </button>

            {file && (
              <div className="flex items-center justify-between rounded-md border bg-muted/40 px-3 py-2 text-sm">
                <span className="truncate" title={file.name}>
                  {file.name}
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setFile(null)}
                >
                  <X className="mr-1 h-4 w-4" />
                  Remove
                </Button>
              </div>
            )}

            <div className="space-y-2">
              <Label htmlFor="file-graph-iri">Target graph IRI</Label>
              <Input
                id="file-graph-iri"
                placeholder="http://example.org/graph"
                value={fileGraphIri}
                onChange={(event) => setFileGraphIri(event.target.value)}
              />
            </div>

            <Button
              type="submit"
              className="w-full sm:w-auto"
              disabled={!file || !fileGraphIri.trim() || uploading}
            >
              {uploading ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  {processing
                    ? 'Processing…'
                    : uploadProgress > 0
                      ? `Uploading ${uploadProgress}%`
                      : 'Uploading…'}
                </>
              ) : (
                <>
                  <Upload className="mr-2 h-4 w-4" />
                  Upload and import
                </>
              )}
            </Button>
          </form>
        </CardContent>
      </Card>
    </TabsContent>
  )
}
