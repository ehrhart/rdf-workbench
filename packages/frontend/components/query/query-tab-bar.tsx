'use client'

import { cn } from 'cn'
import { CopyIcon, EditIcon, PlusIcon, UndoIcon, XIcon } from 'lucide-react'
import {
  type MouseEvent as ReactMouseEvent,
  useEffect,
  useRef,
  useState
} from 'react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { Spinner } from '../sparql-editor/spinner'
import { Input } from '../ui/input'
import { Kbd } from '../ui/kbd'
import { Tooltip, TooltipContent, TooltipTrigger } from '../ui/tooltip'
import type { QueryTab } from './use-query-tabs'

interface QueryTabBarProps {
  tabs: QueryTab[]
  activeTabId: string
  loadingTabIds: Set<string>
  closedTabCount: number
  editingTabId: string | null
  editingTabName: string
  onEditingTabNameChange: (name: string) => void
  onStartEditingTabName: (tabId: string, event?: ReactMouseEvent) => void
  onSaveTabName: () => void
  onCancelEditingTabName: () => void
  onTabChange: (tabId: string) => void
  onCloseTab: (tabId: string) => void
  onCloseOtherTabs: (tabId: string) => void
  onDuplicateTab: (tabId: string) => void
  onUndoCloseTab: () => void
  onAddTab: () => void
}

export function QueryTabBar({
  tabs,
  activeTabId,
  loadingTabIds,
  closedTabCount,
  editingTabId,
  editingTabName,
  onEditingTabNameChange,
  onStartEditingTabName,
  onSaveTabName,
  onCancelEditingTabName,
  onTabChange,
  onCloseTab,
  onCloseOtherTabs,
  onDuplicateTab,
  onUndoCloseTab,
  onAddTab
}: QueryTabBarProps) {
  const [contextMenuTabId, setContextMenuTabId] = useState<string | null>(null)
  const renameInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!editingTabId) return

    const inputElement = renameInputRef.current

    if (inputElement) {
      setTimeout(() => {
        inputElement.focus()
        inputElement.select()
      }, 0)
    }
  }, [editingTabId])

  const closeContextMenu = () => {
    setContextMenuTabId(null)
  }

  const handleTabRightClick = (tabId: string, event: ReactMouseEvent) => {
    event.preventDefault()
    setContextMenuTabId(tabId)
  }

  return (
    <div className="bg-muted/50 flex items-center rounded-t-lg border p-1">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 overflow-x-auto">
        {tabs.map((tab) => (
          <DropdownMenu
            key={tab.id}
            open={contextMenuTabId === tab.id}
            onOpenChange={closeContextMenu}
          >
            <DropdownMenuTrigger asChild>
              <div
                role="tab"
                tabIndex={0}
                className={cn(
                  'flex cursor-pointer items-center rounded-lg px-4 py-2.5 transition-all duration-200',
                  activeTabId === tab.id
                    ? 'bg-background hover:bg-background font-medium'
                    : 'bg-muted/50 hover:bg-accent'
                )}
                onClick={() => onTabChange(tab.id)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.stopPropagation()
                    onTabChange(tab.id)
                  }
                  if (e.key === 'F10' && e.shiftKey) {
                    e.preventDefault()
                    setContextMenuTabId(tab.id)
                  }
                }}
                onDoubleClick={(e) =>
                  !editingTabId && onStartEditingTabName(tab.id, e)
                }
                onContextMenu={(e) =>
                  !editingTabId && handleTabRightClick(tab.id, e)
                }
                data-tab-id={tab.id}
              >
                {editingTabId === tab.id ? (
                  <Input
                    ref={renameInputRef}
                    className="h-6 w-30 px-1 py-0"
                    type="text"
                    placeholder="Tab name"
                    value={editingTabName}
                    onChange={(e) => onEditingTabNameChange(e.target.value)}
                    onBlur={onSaveTabName}
                    onKeyDown={(e) => {
                      e.stopPropagation()
                      if (e.key === 'Enter') onSaveTabName()
                      if (e.key === 'Escape') onCancelEditingTabName()
                    }}
                    autoFocus
                    onClick={(e) => e.stopPropagation()}
                  />
                ) : (
                  <>
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <span className="mr-2 max-w-[150px] truncate text-sm">
                          {tab.name}
                        </span>
                      </TooltipTrigger>
                      <TooltipContent>{tab.name}</TooltipContent>
                    </Tooltip>
                    {loadingTabIds.has(tab.id) && (
                      <Spinner className="h-4 w-4 mr-1" />
                    )}
                    <button
                      type="button"
                      className="hover:bg-destructive/10 hover:text-destructive ml-1 rounded-md p-0.5 opacity-50 transition-all hover:opacity-100"
                      onClick={(e) => {
                        e.stopPropagation()
                        onCloseTab(tab.id)
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.stopPropagation()
                          onCloseTab(tab.id)
                        }
                      }}
                    >
                      <XIcon size={14} />
                    </button>
                  </>
                )}
              </div>
            </DropdownMenuTrigger>
            <DropdownMenuContent>
              <DropdownMenuItem onClick={() => onAddTab()}>
                <PlusIcon />
                New tab
                <Kbd>⌘/Ctrl+T</Kbd>
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => onStartEditingTabName(tab.id)}>
                <EditIcon />
                Rename tab
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => onDuplicateTab(tab.id)}>
                <CopyIcon />
                Duplicate tab
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={() => onCloseTab(tab.id)}>
                <XIcon />
                Close tab
                <Kbd>Ctrl+W</Kbd>
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => onCloseOtherTabs(tab.id)}>
                <XIcon />
                Close other tabs
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                onClick={onUndoCloseTab}
                disabled={closedTabCount === 0}
              >
                <UndoIcon />
                Undo close tab
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        ))}
        <Button
          variant="ghost"
          size="sm"
          className="hover:bg-primary/10 hover:text-primary transition-all duration-200"
          onClick={() => onAddTab()}
        >
          <PlusIcon size={16} />
        </Button>
      </div>
    </div>
  )
}
