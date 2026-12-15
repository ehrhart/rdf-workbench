'use client'

import { useSearchParams } from 'next/navigation'
import {
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useState
} from 'react'
import { toast } from 'sonner'
import { AsyncConfirmDialog } from '@/components/graphs/async-confirm-dialog'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { copyToClipboard } from '@/lib/client/clipboard'
import type {
  CopyRequestDescriptor,
  CopySnippetAction
} from '@/lib/client/copy-snippets'
import { downloadBlob, normalizeError } from '@/lib/client/http'
import type { QueryHistoryService } from '@/lib/client/query-history'
import type { SavedQuery } from '@/types'
import { Spinner } from '../sparql-editor/spinner'
import { ElapsedTimer } from './elapsed-timer'
import { QueryTabBar } from './query-tab-bar'
import { QueryToolbar } from './query-toolbar'
import {
  abortTabRun,
  finishTabRun,
  setTabRunError,
  startTabRun,
  type TabRuns
} from './tab-runs'
import { useQueryShortcuts } from './use-query-shortcuts'
import { type QueryTab, useQueryTabs } from './use-query-tabs'

export type { QueryTab }

export interface QueryWorkbenchRunner<TResults> {
  executeQuery: (query: string) => Promise<{
    data: TResults | null
    error: Error | null
  }>
  downloadResults?: (request: DownloadRequest<TResults>) => Promise<void> | void
  abortQuery?: () => Promise<void> | void
}

export interface DownloadRequest<TResults> {
  query?: string
  format: string
  filename?: string
  results?: TResults | null
}

export interface QueryEditorRenderProps {
  value: string
  onChange: (value: string) => void
  activeTabId: string
}

export interface QueryResultView<TResults> {
  id: string
  label: string
  render: (results: TResults) => ReactNode
  /** When set, the view is only offered if the current results pass this check. */
  isCompatible?: (results: TResults) => boolean
}

interface UrlSyncOptions {
  enabled?: boolean
  paramKey?: string
}

export interface QueryWorkbenchProps<TResults> {
  storageNamespace: string
  defaultQuery?: string
  historyService: QueryHistoryService
  runner: QueryWorkbenchRunner<TResults>
  copyRequest: CopyRequestDescriptor
  renderEditor: (props: QueryEditorRenderProps) => ReactNode
  resultViews?: QueryResultView<TResults>[]
  initialResultViewId?: string
  queryNoun?: string
  runButtonLabel?: string
  exportButtonLabel?: string
  exportFilename?: string
  emptyResultsMessage?: string
  urlSync?: UrlSyncOptions
  exportGroups?: ExportGroup[]
  enableSavedQueries?: boolean
  currentUser?: { id: string; username: string; role?: 'admin' | 'user' } | null
}

const DEFAULT_QUERY_NOUN = 'query'
const DEFAULT_PARAM_KEY = 'query'

export interface ExportFormat {
  label: string
  mime: string
  extension: string
  type?: 'results' | 'query'
}

export interface ExportGroup {
  label?: string
  formats: ExportFormat[]
  isEnabled?: (query: string) => boolean
}

const DEFAULT_EXPORT_GROUPS: ExportGroup[] = [
  {
    label: 'Results',
    formats: [
      {
        label: 'JSON',
        mime: 'application/json',
        extension: 'json'
      }
    ]
  }
]

export function QueryWorkbench<TResults>({
  storageNamespace,
  defaultQuery = '',
  historyService,
  runner,
  copyRequest,
  renderEditor,
  resultViews = [],
  initialResultViewId,
  queryNoun = DEFAULT_QUERY_NOUN,
  runButtonLabel = 'Run query',
  exportButtonLabel = 'Download',
  exportFilename,
  emptyResultsMessage = 'No results yet.',
  urlSync,
  exportGroups,
  enableSavedQueries = false,
  currentUser = null
}: QueryWorkbenchProps<TResults>) {
  const [runs, setRuns] = useState<TabRuns<TResults>>({})
  const [activeView, setActiveView] = useState<string>(
    initialResultViewId ?? resultViews[0]?.id ?? 'table'
  )
  const [isExporting, setIsExporting] = useState(false)
  const [isCopied, setIsCopied] = useState(false)

  const searchParams = useSearchParams()
  const urlQuery = useMemo(() => {
    if (!urlSync?.enabled) return null
    const param = urlSync.paramKey ?? DEFAULT_PARAM_KEY
    return searchParams.get(param)
  }, [searchParams, urlSync?.enabled, urlSync?.paramKey])

  const savedQueryId = useMemo(() => {
    if (!urlSync?.enabled) return null
    return searchParams.get('savedQueryId')
  }, [searchParams, urlSync?.enabled])

  const {
    tabs,
    activeTabId,
    closedTabs,
    editingTabId,
    editingTabName,
    setEditingTabName,
    startEditingTabName,
    saveTabName,
    cancelEditingTabName,
    addTab,
    requestCloseTab,
    pendingCloseTab,
    confirmPendingClose,
    cancelPendingClose,
    closeOtherTabs,
    duplicateTab,
    undoCloseTab,
    handleTabChange,
    updateTabQuery,
    updateTabName
  } = useQueryTabs({
    storageNamespace,
    defaultQuery,
    urlQuery,
    savedQueryId
  })

  const activeTab = tabs.find((tab) => tab.id === activeTabId) ?? null
  const activeRun = activeTabId ? runs[activeTabId] : undefined
  const currentResults = activeRun?.results ?? null
  const currentError = activeRun?.error ?? null
  const isTabLoading = activeRun?.loading ?? false
  const loadingTabIds = useMemo(() => {
    const ids = new Set<string>()
    for (const [tabId, run] of Object.entries(runs)) {
      if (run.loading) {
        ids.add(tabId)
      }
    }
    return ids
  }, [runs])

  const availableViews = useMemo(() => {
    if (!currentResults) return resultViews
    return resultViews.filter((view) =>
      view.isCompatible ? view.isCompatible(currentResults) : true
    )
  }, [resultViews, currentResults])

  useEffect(() => {
    if (availableViews.length === 0) return
    if (!availableViews.some((view) => view.id === activeView)) {
      setActiveView(availableViews[0].id)
    }
  }, [availableViews, activeView])
  const effectiveExportGroups = useMemo(
    () => exportGroups ?? DEFAULT_EXPORT_GROUPS,
    [exportGroups]
  )
  const availableExportGroups = useMemo(() => {
    const queryValue = activeTab?.query ?? ''
    return effectiveExportGroups.filter((group) =>
      group.isEnabled ? group.isEnabled(queryValue) : true
    )
  }, [activeTab?.query, effectiveExportGroups])

  const exportButtonDisabled =
    (!activeTab?.query?.trim() && !currentResults) ||
    isTabLoading ||
    isExporting ||
    availableExportGroups.length === 0
  const exportFilenameBase = exportFilename ?? `${storageNamespace}-results`

  const handleExecuteQuery = useCallback(async () => {
    if (!activeTab?.query) return
    const tabId = activeTab.id
    const query = activeTab.query
    const startTime = performance.now()
    setRuns((prev) => startTabRun(prev, tabId, startTime))

    const { data, error } = await runner.executeQuery(query)

    const endTime = performance.now()
    const duration = Math.round(endTime - startTime)
    setRuns((prev) =>
      finishTabRun(prev, tabId, { data, error, duration, query })
    )

    if (!error) {
      historyService.save({
        query,
        timestamp: new Date().toISOString(),
        duration
      })
    }
  }, [activeTab, historyService, runner])

  const handleAbortQuery = useCallback(async () => {
    if (!runner.abortQuery || !activeTabId) return

    try {
      await runner.abortQuery()
      setRuns((prev) =>
        abortTabRun(prev, activeTabId, new Error('Query aborted'))
      )
    } catch (error) {
      const normalizedError = normalizeError(error)
      setRuns((prev) => abortTabRun(prev, activeTabId, normalizedError))
    }
  }, [runner.abortQuery, activeTabId])

  const handleCopy = useCallback(
    async (action: CopySnippetAction) => {
      if (!activeTab?.query.trim()) return
      const text = action.build({
        request: copyRequest,
        query: activeTab.query
      })
      try {
        await copyToClipboard(text)
        toast.success('Copied to clipboard')
        setIsCopied(true)
        setTimeout(() => setIsCopied(false), 2000)
      } catch (err) {
        toast.error("Couldn't copy", {
          description: err instanceof Error ? err.message : String(err)
        })
      }
    },
    [activeTab?.query, copyRequest]
  )

  const handleDownloadResults = useCallback(
    async (format: ExportFormat) => {
      if (!runner.downloadResults || !activeTab) return

      const trimmedQuery = activeTab.query?.trim()
      const fallbackQuery = runs[activeTab.id]?.lastQuery?.trim()
      const queryToUse = trimmedQuery || fallbackQuery
      if (!queryToUse) return

      const filename = `${exportFilenameBase}.${format.extension}`

      if (format.type === 'query') {
        downloadBlob(new Blob([queryToUse], { type: format.mime }), filename)
        return
      }

      setIsExporting(true)
      try {
        await runner.downloadResults({
          query: queryToUse,
          format: format.mime,
          filename,
          results: currentResults ?? null
        })
      } catch (error) {
        const normalizedError = normalizeError(error)
        setRuns((prev) => setTabRunError(prev, activeTab.id, normalizedError))
      } finally {
        setIsExporting(false)
      }
    },
    [runner, activeTab, currentResults, exportFilenameBase, runs]
  )

  const handleOpenSavedQuery = useCallback(
    (saved: SavedQuery) => {
      addTab(saved.query, saved.name)
    },
    [addTab]
  )

  const handleSavedQuerySaved = useCallback(
    (saved: SavedQuery) => {
      if (!activeTabId) return
      updateTabName(activeTabId, saved.name)
    },
    [activeTabId, updateTabName]
  )

  const handleQueryChange = useCallback(
    (query: string) => {
      if (!activeTabId) return
      updateTabQuery(activeTabId, query)
    },
    [activeTabId, updateTabQuery]
  )

  useQueryShortcuts({
    tabs,
    activeTabId,
    onExecuteQuery: handleExecuteQuery,
    onTabChange: handleTabChange,
    onAddTab: addTab,
    onCloseTab: requestCloseTab
  })

  return (
    <div className="flex flex-col gap-2">
      <QueryToolbar
        activeTab={activeTab}
        isTabLoading={isTabLoading}
        hasRunnerAbort={Boolean(runner.abortQuery)}
        onAbortQuery={() => void handleAbortQuery()}
        onExecuteQuery={() => void handleExecuteQuery()}
        runButtonLabel={runButtonLabel}
        hasRunnerDownload={Boolean(runner.downloadResults)}
        isExporting={isExporting}
        exportButtonLabel={exportButtonLabel}
        exportButtonDisabled={exportButtonDisabled}
        exportGroups={availableExportGroups}
        onDownloadResults={(format) => void handleDownloadResults(format)}
        isCopied={isCopied}
        onCopy={(action) => void handleCopy(action)}
        enableSavedQueries={enableSavedQueries}
        currentUser={currentUser}
        onOpenSavedQuery={handleOpenSavedQuery}
        onSavedQuerySaved={handleSavedQuerySaved}
      />

      <div className="flex flex-col gap-4">
        <div>
          <QueryTabBar
            tabs={tabs}
            activeTabId={activeTabId}
            loadingTabIds={loadingTabIds}
            closedTabCount={closedTabs.length}
            editingTabId={editingTabId}
            editingTabName={editingTabName}
            onEditingTabNameChange={setEditingTabName}
            onStartEditingTabName={startEditingTabName}
            onSaveTabName={saveTabName}
            onCancelEditingTabName={cancelEditingTabName}
            onTabChange={handleTabChange}
            onCloseTab={requestCloseTab}
            onCloseOtherTabs={closeOtherTabs}
            onDuplicateTab={duplicateTab}
            onUndoCloseTab={undoCloseTab}
            onAddTab={() => addTab()}
          />

          <div className="overflow-hidden rounded-b-xl border border-t-0 p-0">
            {activeTab &&
              renderEditor({
                value: activeTab.query,
                onChange: handleQueryChange,
                activeTabId
              })}
          </div>
        </div>

        {currentResults || isTabLoading || currentError ? (
          <div className="flex flex-col">
            {currentError ? (
              <div className="px-2 text-red-500">
                <h3 className="font-bold">Error</h3>
                <pre className="whitespace-pre-wrap">
                  {currentError.message}
                </pre>
              </div>
            ) : isTabLoading ? (
              <div className="flex h-64 flex-col items-center justify-center gap-2 p-10">
                <div className="flex items-center gap-2">
                  <Spinner className="h-8 w-8" />
                  <span>Running {queryNoun}…</span>
                </div>
                <ElapsedTimer
                  startedAt={activeRun?.startedAt ?? performance.now()}
                />
              </div>
            ) : currentResults ? (
              <>
                {activeTabId && activeRun?.duration !== undefined && (
                  <div className="mb-2 px-2 text-sm text-muted-foreground">
                    Ran in{' '}
                    <span className="font-medium text-foreground">
                      {(activeRun.duration / 1000).toFixed(3)}s
                    </span>
                  </div>
                )}
                {availableViews.length > 0 ? (
                  <Tabs
                    value={activeView}
                    onValueChange={setActiveView}
                    className="flex flex-1 flex-col"
                  >
                    <div>
                      <TabsList>
                        {availableViews.map((view) => (
                          <TabsTrigger key={view.id} value={view.id}>
                            {view.label}
                          </TabsTrigger>
                        ))}
                      </TabsList>
                    </div>

                    {availableViews.map((view) => (
                      <TabsContent
                        key={view.id}
                        value={view.id}
                        className="m-0 flex-1 p-0"
                      >
                        {view.render(currentResults as TResults)}
                      </TabsContent>
                    ))}
                  </Tabs>
                ) : (
                  <div className="p-4 text-muted-foreground">
                    {emptyResultsMessage}
                  </div>
                )}
              </>
            ) : null}
          </div>
        ) : null}
      </div>

      <AsyncConfirmDialog
        state={{
          open: pendingCloseTab !== null,
          status: 'confirm'
        }}
        title={
          pendingCloseTab ? `Close "${pendingCloseTab.name}"?` : 'Close tab?'
        }
        description={`This tab has an unsaved ${queryNoun}.`}
        confirmLabel="Close tab"
        busyLabel="Closing…"
        confirmVariant="destructive"
        errorTitle="Couldn't close the tab"
        onConfirm={confirmPendingClose}
        onRetry={confirmPendingClose}
        onClose={cancelPendingClose}
      />
    </div>
  )
}
