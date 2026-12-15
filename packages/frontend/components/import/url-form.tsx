'use client'

import { Link2, Loader2 } from 'lucide-react'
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

export function UrlForm({
  sourceUrl,
  setSourceUrl,
  urlGraphIri,
  setUrlGraphIri,
  urlLoading,
  handleUrlImport
}: {
  sourceUrl: string
  setSourceUrl: (value: string) => void
  urlGraphIri: string
  setUrlGraphIri: (value: string) => void
  urlLoading: boolean
  handleUrlImport: () => Promise<void>
}) {
  return (
    <TabsContent value="url" className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle>Fetch RDF from URL</CardTitle>
          <CardDescription>
            Download RDF from a URL and load it into Virtuoso.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form
            className="space-y-6"
            onSubmit={(event) => {
              event.preventDefault()
              void handleUrlImport()
            }}
          >
            <div className="grid gap-4 md:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="source-url">Source URL</Label>
                <Input
                  id="source-url"
                  type="url"
                  placeholder="https://example.org/dataset.ttl"
                  value={sourceUrl}
                  onChange={(event) => setSourceUrl(event.target.value)}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="url-graph-iri">Target graph IRI</Label>
                <Input
                  id="url-graph-iri"
                  placeholder="http://example.org/graph"
                  value={urlGraphIri}
                  onChange={(event) => setUrlGraphIri(event.target.value)}
                />
              </div>
            </div>

            <Button
              type="submit"
              className="w-full sm:w-auto"
              disabled={!sourceUrl.trim() || !urlGraphIri.trim() || urlLoading}
            >
              {urlLoading ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Fetching…
                </>
              ) : (
                <>
                  <Link2 className="mr-2 h-4 w-4" />
                  Fetch and import
                </>
              )}
            </Button>
          </form>
        </CardContent>
      </Card>
    </TabsContent>
  )
}
