import { useLayoutEffect, useRef, useState } from 'react'
import type { RefObject } from 'react'
import { observeAnchoredOverlay } from '../observe-anchored-overlay'
import type { AnchoredOverlayOptions } from '../observe-anchored-overlay'

/** Shared viewport, measurements and listeners for image/table context toolbars. */
export function useBlockToolbarPosition(anchor: HTMLElement | null, ref: RefObject<HTMLElement | null>, options: AnchoredOverlayOptions & { active?: boolean; close?: () => void } = {}) {
  const [position, setPosition] = useState({ left: 0, top: 0, maxWidth: undefined as number | undefined, maxHeight: undefined as number | undefined, visible: false })
  const refresh = useRef<(() => void) | undefined>(undefined)
  const selfUpdated = useRef(false)
  const current = useRef(options); current.current = options
  const { active = true, alignment, preferredSide, aboveGap, belowGap, allowResize, maxHeight, getAnchorRect, offsetX, offsetY, offsetParent } = options
  useLayoutEffect(() => {
    const panel = ref.current
    if (!active || !anchor || !panel) return
    const tracker = observeAnchoredOverlay(anchor, panel, next => {
      setPosition(old => {
        if (old.left === next.left && old.top === next.top && old.maxWidth === next.maxWidth && old.maxHeight === next.maxHeight && old.visible === next.visible) return old
        selfUpdated.current = true
        return next
      })
      if (!next.visible) current.current.close?.()
    }, { alignment, preferredSide, aboveGap, belowGap, allowResize, maxHeight, getAnchorRect, offsetX, offsetY, offsetParent })
    refresh.current = tracker.refresh
    tracker.place()
    return () => { tracker.dispose(); if (refresh.current === tracker.refresh) refresh.current = undefined }
  }, [anchor, active, ref, alignment, preferredSide, aboveGap, belowGap, allowResize, maxHeight, getAnchorRect, offsetX, offsetY, offsetParent])
  // Content edits can move an existing anchor without changing its dimensions; skip re-scheduling from our own setPosition render.
  useLayoutEffect(() => {
    if (selfUpdated.current) { selfUpdated.current = false; return }
    refresh.current?.()
  })
  return { ...position, visible: active && !!anchor && position.visible }
}

/**
 * Imperative variant for scroll-anchored context toolbars: writes style directly
 * to `ref.current` without React re-renders, and skips redundant DOM writes when
 * compositor-driven scroll leaves offsetParent-local coordinates unchanged.
 */
export function useImperativeBlockToolbarPosition(
  anchor: HTMLElement | null,
  ref: RefObject<HTMLElement | null>,
  options: AnchoredOverlayOptions & { active?: boolean; close?: () => void } = {},
) {
  const refresh = useRef<(() => void) | undefined>(undefined)
  const current = useRef(options); current.current = options
  const { active = true, alignment, preferredSide, aboveGap, belowGap, allowResize, maxHeight, getAnchorRect, offsetX, offsetY, offsetParent } = options
  useLayoutEffect(() => {
    const panel = ref.current
    if (!active || !anchor || !panel) return
    let lastLeft = NaN, lastTop = NaN, lastMaxWidth = NaN, lastVisible: boolean | null = null
    const tracker = observeAnchoredOverlay(anchor, panel, next => {
      const left = Math.round(next.left * 2) / 2
      const top = Math.round(next.top * 2) / 2
      const maxWidth = Math.round(next.maxWidth)
      if (left !== lastLeft) { panel.style.left = `${left}px`; lastLeft = left }
      if (top !== lastTop) { panel.style.top = `${top}px`; lastTop = top }
      if (maxWidth !== lastMaxWidth) { panel.style.maxWidth = `${maxWidth}px`; lastMaxWidth = maxWidth }
      if (next.visible !== lastVisible) {
        panel.style.visibility = next.visible ? 'visible' : 'hidden'
        panel.style.pointerEvents = next.visible ? 'auto' : 'none'
        lastVisible = next.visible
      }
      if (!next.visible) current.current.close?.()
    }, { alignment, preferredSide, aboveGap, belowGap, allowResize, maxHeight, getAnchorRect, offsetX, offsetY, offsetParent })
    refresh.current = tracker.refresh
    tracker.place()
    return () => { tracker.dispose(); if (refresh.current === tracker.refresh) refresh.current = undefined }
  }, [anchor, active, ref, alignment, preferredSide, aboveGap, belowGap, allowResize, maxHeight, getAnchorRect, offsetX, offsetY, offsetParent])
  useLayoutEffect(() => { refresh.current?.() })
}

export function useAnchoredPanelPosition(anchor: HTMLElement, ref: RefObject<HTMLElement | null>, options: AnchoredOverlayOptions & { close?: () => void } = {}) {
  const position = useBlockToolbarPosition(anchor, ref, { allowResize: true, preferredSide: anchor.dataset.overlayPlacement === 'below' ? 'below' : undefined, ...options })
  return { position: 'fixed' as const, left: position.left, top: position.top, maxWidth: position.maxWidth, maxHeight: position.maxHeight, overflowY: 'auto' as const, visibility: position.visible ? 'visible' as const : 'hidden' as const, pointerEvents: position.visible ? 'auto' as const : 'none' as const }
}
