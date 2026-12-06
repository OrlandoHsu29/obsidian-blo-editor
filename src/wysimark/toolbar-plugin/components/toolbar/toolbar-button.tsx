import { clsx } from "clsx"
import { useCallback, useRef } from "react"
import type { FunctionComponent, RefObject } from 'react'
import type { Editor } from "slate"
import { useSlateSelector, useSlateStatic } from "slate-react"

import { formatHotkey, Menu, MenuItemData } from "../../../shared-overlays"
import { runMenuAction } from '../../../shared-overlays/menu-action'
import { useLayer } from "../../../use-layer"
import { tooltipLabel } from "../../../use-tooltip"
import { r } from "../../../utils/translations"

import { $ToolbarButton } from "../../styles"

export function ToolbarButton({
  item,
  inOverflow = false,
  menuAnchor,
  menuAnchorRef,
  submenuRef,
  closeOverflow,
  menuToggle = false,
}: {
  item: Exclude<MenuItemData, "divider">
  inOverflow?: boolean
  menuAnchor?: HTMLElement
  menuAnchorRef?: RefObject<HTMLElement | null>
  submenuRef?: RefObject<HTMLDivElement | null>
  closeOverflow?: () => void
  menuToggle?: boolean
}) {
  const staticEditor = useSlateStatic()
  const isDepthItem = !!r(item.title)?.includes('Depth')
  const { isActive, isDisabled } = useSlateSelector(
    useCallback((editor: Editor) => {
      const active = item.active ? !!item.active(editor) : false
      const disabled = item.disabled ? !!item.disabled(editor) : !active && isDepthItem
      return { isActive: active, isDisabled: disabled }
    }, [item, isDepthItem]),
    (a, b) => a === b || !!a && !!b && a.isActive === b.isActive && a.isDisabled === b.isDisabled,
  )
  const ref = useRef<HTMLDivElement>(null)
  const tooltip = tooltipLabel({
    title: item.title,
    hotkey: () => staticEditor.wysimark.getHotkeyLabel ? staticEditor.wysimark.getHotkeyLabel(item.title, item.hotkey ? formatHotkey(item.hotkey) : undefined) : item.hotkey ? formatHotkey(item.hotkey) : undefined,
  })
  const menuLayer = useLayer(inOverflow ? 'toolbar-submenu' : 'menu')
  const expandable = !!(item.Component || item.children)
  const openedComponent = useRef<FunctionComponent<Record<string, never>> | null>(null)
  const menuOpen = menuToggle && !!menuLayer.layer && menuLayer.layer.Component === openedComponent.current

  const openMenu = useCallback(() => {
    if (menuLayer.layer?.Component === openedComponent.current) return
    const dest = menuAnchorRef?.current ?? menuAnchor ?? ref.current
    const items = item.children
    const Component = item.Component
    if (!dest) return
    if (!items && !Component) return
    const render = () => <div ref={submenuRef} data-toolbar-submenu={inOverflow||undefined}>
      {items ? <Menu dest={dest} items={items} close={menuLayer.close} /> : Component ? <Component dest={dest} close={menuLayer.close} /> : null}
    </div>
    openedComponent.current = render
    menuLayer.open(render)
  }, [item, menuAnchor, menuAnchorRef, submenuRef, menuLayer.layer])

  const onClick = useCallback(() => {
    if (isDisabled) return
    if (item.action) {
      runMenuAction(item, staticEditor)
      // Color tools toggle their style immediately and then offer a palette.
      if (item.Component || item.children) openMenu()
      else if (inOverflow) { menuLayer.close(); closeOverflow?.() }
      return
    }
    openMenu()
  }, [item, isDisabled, inOverflow, closeOverflow, openMenu])

  return (
    <$ToolbarButton
      data-item-type="button"
      role={inOverflow ? 'menuitem' : 'button'}
      data-toolbar-title={item.title}
      aria-label={tooltip}
      data-tooltip-position="bottom"
      aria-pressed={menuToggle ? menuOpen : item.active ? !!isActive : undefined}
      aria-expanded={menuToggle ? menuOpen : undefined}
      aria-haspopup={menuToggle ? 'menu' : undefined}
      aria-disabled={isDisabled || undefined}
      ref={ref}
      onMouseDown={event => {
        if (event.button !== 0) return
        event.preventDefault()
        if (expandable) onClick()
      }}
      onClick={event => { if (!expandable || event.detail === 0) onClick() }}
      tabIndex={menuToggle ? 0 : undefined}
      onKeyDown={menuToggle ? event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); onClick() } } : undefined}
      className={clsx({
        "--active": isActive && !r(item?.title)?.includes('Depth'),
        "--menu-open": menuOpen,
        "--more": item.more,
        "--disabled": isDisabled,
        "blo-toolbar-overflow-item": inOverflow
      })}
    >
      <item.icon />
    </$ToolbarButton>
  )
}
