/** Review card gestures: swipe right to finalize, swipe left to skip. Vertical movement scrolls the page. */
export type ReviewSwipeAction = "finalize" | "skip"

export const REVIEW_SWIPE_THRESHOLD = 90
export const REVIEW_SWIPE_EDGE = 28
/** Movement before a gesture picks an axis. */
export const REVIEW_SWIPE_SLOP = 10

/** Gestures that start at the screen edge belong to the browser (iOS back and forward). */
export function reviewSwipeStartAllowed(x: number, width: number): boolean { return x >= REVIEW_SWIPE_EDGE && x <= width - REVIEW_SWIPE_EDGE }

export interface ReviewSwipeStartTarget {
  pointerType: string
  /** The gesture starts on a text field, select or textarea. */
  onField: boolean
  /** That field already has focus, so a drag there moves the caret or selects text. */
  fieldFocused: boolean
  /** The gesture starts on a button, link or chip. */
  onControl: boolean
  /** The gesture starts on something that scrolls sideways itself, like the tag rail. */
  inSidewaysScroller: boolean
}

/**
 * Where a card swipe may start. On touch nearly the whole card is fields and chips, so a swipe may
 * start on them: a tap still reaches them, because the card only takes over once the finger moves
 * clearly sideways. A mouse keeps them for clicking and selecting text.
 */
export function reviewSwipeStartTargetAllowed(target: ReviewSwipeStartTarget): boolean {
  if (target.inSidewaysScroller || target.fieldFocused) return false
  if (target.pointerType === "mouse" && (target.onField || target.onControl)) return false
  return true
}

/** Locks a gesture to one axis once it has moved: "x" drags the card, "y" lets the page scroll. */
export function reviewSwipeAxis(x: number, y: number, slop = REVIEW_SWIPE_SLOP): "x" | "y" | null {
  if (Math.abs(x) < slop && Math.abs(y) < slop) return null
  return Math.abs(x) > Math.abs(y) ? "x" : "y"
}

/** A clearly sideways swipe past the threshold: right finalizes, left skips. */
export function reviewSwipeAction(x: number, y: number, threshold = REVIEW_SWIPE_THRESHOLD): ReviewSwipeAction | null {
  if (Math.abs(x) >= threshold && Math.abs(x) > Math.abs(y) * 1.2) return x > 0 ? "finalize" : "skip"
  return null
}
