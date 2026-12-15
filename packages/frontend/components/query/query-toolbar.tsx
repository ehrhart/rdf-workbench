'use client'

import {
  CheckIcon,
  CopyIcon,
  DownloadIcon,
  PlayIcon,
  XIcon
} from 'lucide-react'
import { SavedQueriesMenu } from '@/components/sparql-editor/saved-queries-menu'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import {
  COPY_SNIPPET_ACTIONS,
  type CopySnippetAction
} from '@/lib/client/copy-snippets'
import type { SavedQuery } from '@/types'
import { Spinner } from '../sparql-editor/spinner'
import type { ExportFormat, ExportGroup } from './query-workbench'
import type { QueryTab } from './use-query-tabs'

interface QueryToolbarProps {
  activeTab: QueryTab | null
  isTabLoading: boolean
  hasRunnerAbort: boolean
  onAbortQuery: () => void
  onExecuteQuery: () => void
  runButtonLabel: string
  hasRunnerDownload: boolean
  isExporting: boolean
  exportButtonLabel: string
  exportButtonDisabled: boolean
  exportGroups: ExportGroup[]
  onDownloadResults: (format: ExportFormat) => void
  isCopied: boolean
  onCopy: (action: CopySnippetAction) => void
  enableSavedQueries: boolean
  currentUser: { id: string; username: string; role?: 'admin' | 'user' } | null
  onOpenSavedQuery: (saved: SavedQuery) => void
  onSavedQuerySaved: (saved: SavedQuery) => void
}

export function QueryToolbar({
  activeTab,
  isTabLoading,
  hasRunnerAbort,
  onAbortQuery,
  onExecuteQuery,
  runButtonLabel,
  hasRunnerDownload,
  isExporting,
  exportButtonLabel,
  exportButtonDisabled,
  exportGroups,
  onDownloadResults,
  isCopied,
  onCopy,
  enableSavedQueries,
  currentUser,
  onOpenSavedQuery,
  onSavedQuerySaved
}: QueryToolbarProps) {
  const activeQuery = activeTab?.query ?? ''

  return (
    <div className="flex flex-wrap items-center justify-between px-1 gap-2">
      <div className="flex flex-wrap gap-2">
        {isTabLoading && hasRunnerAbort ? (
          <Button
            variant="destructive"
            size="sm"
            onClick={onAbortQuery}
            className="transition-all duration-200"
          >
            <XIcon />
            Abort
          </Button>
        ) : (
          <Button
            variant="default"
            size="sm"
            onClick={onExecuteQuery}
            disabled={isTabLoading}
            className="bg-primary hover:bg-primary/90 transition-all duration-200"
          >
            {isTabLoading ? <Spinner /> : <PlayIcon />}
            <span className="hidden sm:inline-block">{runButtonLabel}</span>
          </Button>
        )}
        {hasRunnerDownload ? (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="outline"
                size="sm"
                disabled={exportButtonDisabled}
                className="hover:bg-primary/10 hover:text-primary hover:border-primary transition-all duration-200"
              >
                {isExporting ? <Spinner /> : <DownloadIcon />}
                <span className="hidden sm:inline-block">
                  {isExporting ? 'Downloading…' : exportButtonLabel}
                </span>
                <span className="hidden sm:inline-block">▾</span>
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start">
              {exportGroups.map((group, groupIndex) => (
                <div key={group.label}>
                  <DropdownMenuLabel>{group.label}</DropdownMenuLabel>
                  {group.formats.map((format) => (
                    <DropdownMenuItem
                      key={`${group.label}-${format.mime}`}
                      disabled={exportButtonDisabled}
                      onClick={() => onDownloadResults(format)}
                    >
                      {format.label}
                      <span className="ml-auto text-xs text-muted-foreground">
                        {format.extension}
                      </span>
                    </DropdownMenuItem>
                  ))}
                  {groupIndex < exportGroups.length - 1 ? (
                    <DropdownMenuSeparator />
                  ) : null}
                </div>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        ) : null}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="outline"
              size="sm"
              disabled={!activeQuery.trim() || isTabLoading}
              className="hover:bg-primary/10 hover:text-primary hover:border-primary transition-all duration-200"
            >
              {isCopied ? <CheckIcon /> : <CopyIcon />}
              <span className="hidden sm:inline-block">
                {isCopied ? 'Copied' : 'Copy'}
              </span>
              <span className="hidden sm:inline-block">▾</span>
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start">
            {COPY_SNIPPET_ACTIONS.map((action) => (
              <DropdownMenuItem
                key={action.id}
                disabled={!activeQuery.trim() || isTabLoading}
                onClick={() => onCopy(action)}
              >
                {action.label}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      <div className="flex items-center gap-2">
        {enableSavedQueries ? (
          <SavedQueriesMenu
            currentUser={currentUser}
            activeTabName={activeTab?.name ?? 'New query'}
            activeQuery={activeQuery}
            onOpenSavedQuery={onOpenSavedQuery}
            onSaved={onSavedQuerySaved}
          />
        ) : null}
      </div>
    </div>
  )
}
