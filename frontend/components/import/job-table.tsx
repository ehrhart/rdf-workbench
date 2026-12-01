'use client'

import {
  AlertTriangle,
  Check,
  Loader2,
  RefreshCw,
  Trash2,
  X
} from 'lucide-react'
import Link from 'next/link'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle
} from '@/components/ui/card'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow
} from '@/components/ui/table'
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger
} from '@/components/ui/tooltip'
import {
  calculateDurationSeconds,
  formatDuration,
  formatTimestamp,
  getJobMessage,
  type ImportJob,
  STATUS_LABELS
} from '@/lib/import/bulk-load-jobs'

export function JobTable({
  sortedJobs,
  fetchJobs,
  handleCancelJob,
  handleDeleteFile
}: {
  sortedJobs: ImportJob[]
  fetchJobs: () => Promise<void>
  handleCancelJob: (jobId: string) => Promise<void>
  handleDeleteFile: (filename: string) => Promise<void>
}) {
  return (
    <Card>
      <CardHeader className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <CardTitle>Import jobs</CardTitle>
          <CardDescription>Track your bulk load jobs.</CardDescription>
        </div>
        <Button variant="outline" size="sm" onClick={() => void fetchJobs()}>
          <RefreshCw className="mr-2 h-4 w-4" />
          Refresh
        </Button>
      </CardHeader>
      <CardContent>
        {sortedJobs.length === 0 ? (
          <div className="rounded-md border border-dashed border-muted-foreground/40 py-8 text-center text-sm text-muted-foreground">
            No import jobs yet. Start an import above to see progress here.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <Table className="w-full">
              <TableHeader>
                <TableRow>
                  <TableHead>Filename</TableHead>
                  <TableHead>Graph IRI</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="whitespace-normal">Details</TableHead>
                  <TableHead>Started</TableHead>
                  <TableHead>Finished</TableHead>
                  <TableHead>Duration</TableHead>
                  <TableHead>Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody className="text-xs text-muted-foreground">
                {sortedJobs.map((job) => {
                  const durationSeconds = calculateDurationSeconds(job)
                  const jobMessage = getJobMessage(job)

                  return (
                    <TableRow key={job.jobId}>
                      <TableCell
                        className="min-w-0 wrap-break-words"
                        title={job.filename || 'Unknown file'}
                      >
                        {job.filename || '—'}
                      </TableCell>
                      <TableCell
                        className="font-mono text-xs min-w-0 wrap-break-words"
                        title={job.graphIri || 'No graph specified'}
                      >
                        {job.graphIri ? (
                          <Link
                            href={`/resource?uri=${encodeURIComponent(job.graphIri)}&role=context`}
                            className="text-primary hover:underline"
                          >
                            {job.graphIri}
                          </Link>
                        ) : (
                          '—'
                        )}
                      </TableCell>
                      <TableCell>
                        <Tooltip>
                          <TooltipTrigger className="p-2">
                            {job.status === 'in-progress' ? (
                              <Loader2 className="size-4 animate-spin text-muted-foreground" />
                            ) : job.status === 'completed' ? (
                              <Check className="size-4 text-emerald-500" />
                            ) : job.status === 'failed' ? (
                              <AlertTriangle className="size-4 text-destructive" />
                            ) : (
                              <RefreshCw className="size-4 text-muted-foreground" />
                            )}
                          </TooltipTrigger>
                          <TooltipContent>
                            {STATUS_LABELS[job.status]}
                          </TooltipContent>
                        </Tooltip>
                      </TableCell>
                      <TableCell className="min-w-0 whitespace-normal wrap-break-words">
                        <div className="text-xs text-muted-foreground">
                          {jobMessage || '—'}
                        </div>
                      </TableCell>
                      <TableCell className="min-w-0">
                        {formatTimestamp(job.started)}
                      </TableCell>
                      <TableCell className="min-w-0">
                        {formatTimestamp(job.done)}
                      </TableCell>
                      <TableCell className="min-w-0">
                        {durationSeconds !== null &&
                          formatDuration(durationSeconds)}
                      </TableCell>
                      <TableCell className="text-primary">
                        <div className="flex flex-wrap gap-2">
                          {(job.status === 'queued' ||
                            job.status === 'in-progress') && (
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => void handleCancelJob(job.jobId)}
                            >
                              <X className="mr-1 h-4 w-4" />
                              Cancel
                            </Button>
                          )}
                          {(job.status === 'completed' ||
                            job.status === 'failed') &&
                            job.filename && (
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() =>
                                  void handleDeleteFile(job.filename)
                                }
                              >
                                <Trash2 className="mr-1 h-4 w-4" />
                                Delete
                              </Button>
                            )}
                        </div>
                      </TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          </div>
        )}
      </CardContent>
    </Card>
  )
}
