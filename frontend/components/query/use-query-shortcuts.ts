'use client'

import { useEffect } from 'react'
import type { QueryTab } from './use-query-tabs'

interface QueryShortcutsOptions {
  tabs: QueryTab[]
  activeTabId: string
  onExecuteQuery: () => void | Promise<void>
  onTabChange: (tabId: string) => void
  onAddTab: () => void
  onCloseTab: (tabId: string) => void
}

export function useQueryShortcuts({
  tabs,
  activeTabId,
  onExecuteQuery,
  onTabChange,
  onAddTab,
  onCloseTab
}: QueryShortcutsOptions) {
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
        event.preventDefault()
        void onExecuteQuery()
      }

      if (event.ctrlKey && /^\d$/.test(event.key)) {
        const tabIndex = Number.parseInt(event.key, 10) - 1
        if (tabIndex >= 0 && tabIndex < tabs.length) {
          event.preventDefault()
          onTabChange(tabs[tabIndex].id)
        }
      }

      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 't') {
        event.preventDefault()
        onAddTab()
      }

      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'w') {
        event.preventDefault()
        if (activeTabId) {
          onCloseTab(activeTabId)
        }
      }

      if ((event.ctrlKey || event.metaKey) && event.key === 'Tab') {
        event.preventDefault()
        const currentIndex = tabs.findIndex((tab) => tab.id === activeTabId)
        const targetIndex = event.shiftKey ? currentIndex - 1 : currentIndex + 1
        if (targetIndex >= 0 && targetIndex < tabs.length) {
          onTabChange(tabs[targetIndex].id)
        }
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [onExecuteQuery, tabs, activeTabId, onAddTab, onCloseTab, onTabChange])
}
