'use client'

import { FileText, Loader2 } from 'lucide-react'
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'
import { TabsContent } from '@/components/ui/tabs'
import { Textarea } from '@/components/ui/textarea'
import { RDF_FORMATS, type RdfFormatId } from '@/lib/import/bulk-load-jobs'

export function SnippetForm({
  snippetContent,
  setSnippetContent,
  snippetGraphIri,
  setSnippetGraphIri,
  snippetFormat,
  setSnippetFormat,
  snippetLoading,
  handleSnippetImport
}: {
  snippetContent: string
  setSnippetContent: (value: string) => void
  snippetGraphIri: string
  setSnippetGraphIri: (value: string) => void
  snippetFormat: RdfFormatId
  setSnippetFormat: (value: RdfFormatId) => void
  snippetLoading: boolean
  handleSnippetImport: () => Promise<void>
}) {
  return (
    <TabsContent value="snippet" className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle>Import RDF snippet</CardTitle>
          <CardDescription>
            Paste an RDF fragment, choose a format, and import it.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form
            className="space-y-6"
            onSubmit={(event) => {
              event.preventDefault()
              void handleSnippetImport()
            }}
          >
            <div className="space-y-2">
              <Label htmlFor="snippet-content">RDF content</Label>
              <Textarea
                id="snippet-content"
                placeholder={
                  '@prefix ex: <http://example.org/> .\nex:Alice a ex:Person .'
                }
                rows={10}
                value={snippetContent}
                onChange={(event) => setSnippetContent(event.target.value)}
              />
              <div className="flex justify-between text-xs text-muted-foreground">
                <span>{snippetContent.length.toLocaleString()} characters</span>
              </div>
            </div>

            <div className="grid gap-4 md:grid-cols-2">
              <div className="space-y-2 md:col-span-2">
                <Label htmlFor="snippet-graph-iri">Target graph IRI</Label>
                <Input
                  id="snippet-graph-iri"
                  placeholder="http://example.org/graph"
                  value={snippetGraphIri}
                  onChange={(event) => setSnippetGraphIri(event.target.value)}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="snippet-format">Format</Label>
                <Select
                  value={snippetFormat}
                  onValueChange={(value) =>
                    setSnippetFormat(value as RdfFormatId)
                  }
                >
                  <SelectTrigger id="snippet-format">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {RDF_FORMATS.map((format) => (
                      <SelectItem key={format.id} value={format.id}>
                        {format.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <Button
              type="submit"
              className="w-full sm:w-auto"
              disabled={
                !snippetContent.trim() ||
                !snippetGraphIri.trim() ||
                snippetLoading
              }
            >
              {snippetLoading ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Importing…
                </>
              ) : (
                <>
                  <FileText className="mr-2 h-4 w-4" />
                  Save and import
                </>
              )}
            </Button>
          </form>
        </CardContent>
      </Card>
    </TabsContent>
  )
}
