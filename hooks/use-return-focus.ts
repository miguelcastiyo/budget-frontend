"use client"

import { useCallback, useLayoutEffect, useRef } from "react"

/** For each tray on the page, what had focus when it opened, then what had focus when the tray around that opened. */
const openersOfTray = new WeakMap<Element, HTMLElement[]>()

/**
 * The openers of a tray removed in the update being applied right now. A tray that disappears at once, such as the
 * transaction detail when Edit is pressed, takes its focused button with it before the next tray can see it.
 */
let openersOfRemovedTray: HTMLElement[] = []

const TRAY = "[data-responsive-tray]"
const OPEN_DIALOG = "[role='dialog'][data-state='open'], [role='alertdialog'][data-state='open']"
// Focusing a field again would bring the phone keyboard back up. iOS keeps a field focused while you tap a button.
const FIELD = "input, textarea, select, [contenteditable='true']"

function currentOpeners(): HTMLElement[] {
  const opener = document.activeElement
  if (!(opener instanceof HTMLElement) || opener === document.body) return openersOfRemovedTray
  const tray = opener.closest(TRAY)
  return [opener, ...((tray && openersOfTray.get(tray)) ?? [])]
}

function returnFocus(openers: HTMLElement[]) {
  // Something took focus on purpose since the tray closed, such as another tray.
  if (document.activeElement && document.activeElement !== document.body) return
  const topDialog = [...document.querySelectorAll(OPEN_DIALOG)].at(-1)
  for (const opener of openers) {
    if (!opener.isConnected || opener.matches(FIELD) || (topDialog && !topDialog.contains(opener))) continue
    opener.focus({ preventScroll: true })
    if (document.activeElement === opener) return
  }
}

/**
 * Gives focus back to the button that opened a tray once the tray closes. Radix only does this for its own
 * `DialogTrigger`, and trays open from state. When that button is gone (it sat in a tray that closed as
 * this one opened), focus goes to the button that opened that tray.
 */
export function useReturnFocus(open: boolean) {
  const openersRef = useRef<HTMLElement[]>([])

  // Before the tray's content mounts, so a field with autoFocus can't be taken for the opener.
  useLayoutEffect(() => {
    if (open) openersRef.current = currentOpeners()
  }, [open])

  const contentRef = useCallback((node: HTMLElement | null) => {
    if (node) {
      openersOfTray.set(node, openersRef.current)
      return
    }
    openersOfRemovedTray = openersRef.current
    queueMicrotask(() => { openersOfRemovedTray = [] })
  }, [])

  const onCloseAutoFocus = useCallback((event: Event) => {
    event.preventDefault()
    returnFocus(openersRef.current)
  }, [])

  return { contentRef, onCloseAutoFocus }
}
