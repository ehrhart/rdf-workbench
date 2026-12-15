'use client'

import {
  type MouseEvent as ReactMouseEvent,
  useCallback,
  useEffect,
  useRef,
  useState
} from 'react'
import { toast } from 'sonner'
import { fetchSavedQuery } from '@/lib/client/saved-queries'

export interface QueryTab {
  id: string
  name: string
  query: string
}

export interface UseQueryTabsOptions {
  storageNamespace: string
  defaultQuery: string
  urlQuery: string | null
  savedQueryId: string | null
}

/**
 * Closing computes the next tabs from the current state outside of any state
 * updater, so the undo stack receives one entry per close even under
 * StrictMode double invocation.
 */
export function useQueryTabs({
  storageNamespace,
  defaultQuery,
  urlQuery,
  savedQueryId
}: UseQueryTabsOptions) {
  const tabsStorageKey = `${storageNamespace}-tabs`
  const activeTabStorageKey = `${storageNamespace}-active-tab`
  const [tabs, setTabs] = useState<QueryTab[]>([])
  const [activeTabId, setActiveTabId] = useState<string>('')
  const [editingTabId, setEditingTabId] = useState<string | null>(null)
  const [editingTabName, setEditingTabName] = useState<string>('')
  const [closedTabs, setClosedTabs] = useState<QueryTab[]>([])
  const initializedRef = useRef<boolean>(false)

  const createTab = useCallback(
    (name: string, query = ''): QueryTab => ({
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      name,
      query
    }),
    []
  )

  const createDefaultTab = useCallback(() => {
    const newTab = createTab('New query', defaultQuery)
    setTabs([newTab])
    setActiveTabId(newTab.id)
    return newTab
  }, [createTab, defaultQuery])

  const addTab = useCallback(
    (query = '', name?: string) => {
      const newTab = createTab(name ?? `Query ${tabs.length + 1}`, query)
      setTabs((prev) => [...prev, newTab])
      setActiveTabId(newTab.id)
      return newTab
    },
    [createTab, tabs.length]
  )

  const closeTab = useCallback(
    (tabId: string) => {
      const tabToClose = tabs.find((tab) => tab.id === tabId)
      if (!tabToClose) return

      const newTabs = tabs.filter((tab) => tab.id !== tabId)

      if (newTabs.length === 0) {
        const fallback = createTab('New query', defaultQuery)
        setClosedTabs([tabToClose, ...closedTabs.slice(0, 9)])
        setTabs([fallback])
        setActiveTabId(fallback.id)
        return
      }

      let nextActiveId = activeTabId
      if (activeTabId === tabId) {
        const tabIndex = tabs.findIndex((tab) => tab.id === tabId)
        const newActiveIndex = Math.min(tabIndex, newTabs.length - 1)
        nextActiveId = newTabs[newActiveIndex]?.id ?? newTabs[0].id
      }

      setClosedTabs([tabToClose, ...closedTabs.slice(0, 9)])
      setTabs(newTabs)
      setActiveTabId(nextActiveId)
    },
    [tabs, activeTabId, closedTabs, createTab, defaultQuery]
  )

  const [pendingCloseTabId, setPendingCloseTabId] = useState<string | null>(
    null
  )

  const requestCloseTab = useCallback(
    (tabId: string) => {
      const tabToClose = tabs.find((tab) => tab.id === tabId)
      if (!tabToClose) return

      if (tabToClose.query.trim() !== '') {
        setPendingCloseTabId(tabId)
        return
      }

      closeTab(tabId)
    },
    [tabs, closeTab]
  )

  const confirmPendingClose = useCallback(() => {
    if (!pendingCloseTabId) return
    const tabId = pendingCloseTabId
    setPendingCloseTabId(null)
    closeTab(tabId)
  }, [pendingCloseTabId, closeTab])

  const cancelPendingClose = useCallback(() => {
    setPendingCloseTabId(null)
  }, [])

  const pendingCloseTab =
    tabs.find((tab) => tab.id === pendingCloseTabId) ?? null

  const closeOtherTabs = useCallback(
    (tabId: string) => {
      const tabToKeep = tabs.find((tab) => tab.id === tabId)
      if (!tabToKeep) return

      const tabsToClose = tabs.filter((tab) => tab.id !== tabId)

      if (tabsToClose.length > 0) {
        setClosedTabs([
          ...tabsToClose,
          ...closedTabs.slice(0, Math.max(0, 10 - tabsToClose.length))
        ])
      }

      setTabs([tabToKeep])
      setActiveTabId(tabToKeep.id)
    },
    [tabs, closedTabs]
  )

  const duplicateTab = useCallback(
    (tabId: string) => {
      const tabToDuplicate = tabs.find((tab) => tab.id === tabId)
      if (!tabToDuplicate) return

      const newTab = createTab(
        `${tabToDuplicate.name} (copy)`,
        tabToDuplicate.query
      )
      setTabs((prev) => [...prev, newTab])
      setActiveTabId(newTab.id)
    },
    [createTab, tabs]
  )

  const undoCloseTab = useCallback(() => {
    if (closedTabs.length === 0) return
    const [tabToRestore, ...remainingClosedTabs] = closedTabs
    setClosedTabs(remainingClosedTabs)
    setTabs((prev) => [...prev, tabToRestore])
    setActiveTabId(tabToRestore.id)
  }, [closedTabs])

  const startEditingTabName = useCallback(
    (tabId: string, event?: ReactMouseEvent) => {
      if (event) {
        event.stopPropagation()
      }
      const tab = tabs.find((t) => t.id === tabId)
      if (tab) {
        setEditingTabId(tabId)
        setEditingTabName(tab.name)
      }
    },
    [tabs]
  )

  const saveTabName = useCallback(() => {
    if (!editingTabId) return
    setTabs((prev) =>
      prev.map((tab) =>
        tab.id === editingTabId
          ? { ...tab, name: editingTabName || `Query ${prev.indexOf(tab) + 1}` }
          : tab
      )
    )
    setEditingTabId(null)
  }, [editingTabId, editingTabName])

  const cancelEditingTabName = useCallback(() => {
    setEditingTabId(null)
  }, [])

  const handleTabChange = useCallback(
    (tabId: string) => {
      if (activeTabId === tabId) return
      setActiveTabId(tabId)
    },
    [activeTabId]
  )

  const updateTabQuery = useCallback((tabId: string, query: string) => {
    setTabs((prev) =>
      prev.map((tab) => (tab.id === tabId ? { ...tab, query } : tab))
    )
  }, [])

  const updateTabName = useCallback((tabId: string, name: string) => {
    setTabs((prev) =>
      prev.map((tab) => (tab.id === tabId ? { ...tab, name } : tab))
    )
  }, [])

  useEffect(() => {
    if (initializedRef.current) return
    initializedRef.current = true

    const initializeTabs = async () => {
      const savedTabsRaw = localStorage.getItem(tabsStorageKey)
      const savedActiveTab = localStorage.getItem(activeTabStorageKey)

      const parsedTabs = savedTabsRaw
        ? (JSON.parse(savedTabsRaw) as QueryTab[])
        : []

      if (savedQueryId) {
        try {
          const saved = await fetchSavedQuery(savedQueryId)
          if (saved) {
            const savedTab = createTab(saved.name || 'Saved query', saved.query)
            setTabs([...parsedTabs, savedTab])
            setActiveTabId(savedTab.id)
            return
          }
          toast.error('That saved query no longer exists.')
        } catch (error) {
          console.error('Failed to load saved query from URL', error)
          toast.error("Couldn't open the saved query link.")
        }
      }

      if (urlQuery) {
        const matchingTab = parsedTabs.find((tab) => tab.query === urlQuery)
        if (matchingTab) {
          setTabs(parsedTabs)
          setActiveTabId(matchingTab.id)
          return
        }

        const urlTab = createTab('URL query', urlQuery)
        setTabs([...parsedTabs, urlTab])
        setActiveTabId(urlTab.id)
        return
      }

      if (parsedTabs.length > 0) {
        setTabs(parsedTabs)
        if (
          savedActiveTab &&
          parsedTabs.some((tab) => tab.id === savedActiveTab)
        ) {
          setActiveTabId(savedActiveTab)
        } else {
          setActiveTabId(parsedTabs[0].id)
        }
        return
      }

      createDefaultTab()
    }

    void initializeTabs()
  }, [
    urlQuery,
    savedQueryId,
    createDefaultTab,
    createTab,
    tabsStorageKey,
    activeTabStorageKey
  ])

  useEffect(() => {
    if (tabs.length > 0 && activeTabId) {
      localStorage.setItem(tabsStorageKey, JSON.stringify(tabs))
      localStorage.setItem(activeTabStorageKey, activeTabId)
    }
  }, [tabs, activeTabId, tabsStorageKey, activeTabStorageKey])

  return {
    tabs,
    activeTabId,
    closedTabs,
    editingTabId,
    editingTabName,
    setEditingTabName,
    startEditingTabName,
    saveTabName,
    cancelEditingTabName,
    createTab,
    addTab,
    closeTab,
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
  }
}
