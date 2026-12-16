// Positions are viewport-relative centres in CSS pixels. The user's drop point
// stays unchanged when a temporarily visible control pushes the pet aside.
export type Point = { x: number; y: number }
type Size = { width: number; height: number }
type Box = { left: number; top: number; right: number; bottom: number }
export const centre = (r: Box): Point => ({ x: (r.left + r.right) / 2, y: (r.top + r.bottom) / 2 })

export function viewport(): Box {
  const v = window.visualViewport
  const left = v?.offsetLeft ?? 0,
    top = v?.offsetTop ?? 0
  return {
    left,
    top,
    right: left + (v?.width ?? document.documentElement.clientWidth),
    bottom: top + (v?.height ?? document.documentElement.clientHeight),
  }
}

// The closest point outside a union of axis-aligned rectangles lies on the
// requested coordinate or one of their edges, independently for each axis.
export function fitPet(
  wanted: Point,
  size: Size,
  view: Box,
  avoid: Box[],
  fromKey?: Point,
): Point | null {
  const dx = size.width / 2 + 6,
    dy = size.height / 2 + 6
  const x0 = view.left + dx,
    x1 = view.right - dx
  const y0 = view.top + dy,
    y1 = view.bottom - dy
  if (x1 < x0 || y1 < y0) return null
  const px = Math.min(x1, Math.max(x0, wanted.x)),
    py = Math.min(y1, Math.max(y0, wanted.y))
  const boxes = avoid
    .map((r) => ({
      left: r.left - dx,
      right: r.right + dx,
      top: r.top - dy,
      bottom: r.bottom + dy,
    }))
    .filter((r) => r.left < x1 && r.right > x0 && r.top < y1 && r.bottom > y0)
  const clear = (x: number, y: number) => {
    // An arrow key at the edge of a barrier should get to the other side,
    // not keep choosing the spot it is already on.
    if (fromKey) {
      const dx = wanted.x - fromKey.x,
        dy = wanted.y - fromKey.y
      if ((x - fromKey.x) * dx + (y - fromKey.y) * dy <= 0) return false
    }
    return !boxes.some((r) => x > r.left && x < r.right && y > r.top && y < r.bottom)
  }
  if (clear(px, py)) return { x: px, y: py }
  const xs = [px, ...boxes.flatMap((r) => [r.left, r.right])].filter((x) => x >= x0 && x <= x1)
  const ys = [py, ...boxes.flatMap((r) => [r.top, r.bottom])].filter((y) => y >= y0 && y <= y1)
  let best: Point | null = null,
    distance = Infinity
  for (const x of xs)
    for (const y of ys) {
      const d = (x - wanted.x) ** 2 + (y - wanted.y) ** 2
      if (d < distance && clear(x, y)) {
        best = { x, y }
        distance = d
      }
    }
  return best
}

const protect = [
  'header button',
  '.practice > .row > *',
  '.playcard > .row:first-child > *',
  '.stem',
  '.answers',
  '.playcard textarea',
  '.panelnote',
  '.actions button',
  '.map',
  '.pet-tools',
  '#whale-content:not([hidden])',
].join(',')

export function placePet(pet: HTMLElement, wanted: Point, mode: 'drag' | 'drop' | 'key' = 'drop') {
  const area = pet.closest('.player')
  const obstacles =
    mode === 'drag' || !area
      ? []
      : Array.from(area.querySelectorAll(protect), (el) => el.getBoundingClientRect())
  const rect = pet.getBoundingClientRect()
  return fitPet(wanted, rect, viewport(), obstacles, mode === 'key' ? centre(rect) : undefined)
}
