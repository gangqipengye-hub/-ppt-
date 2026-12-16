import type { Ref } from 'preact'
import { useLayoutEffect, useRef, useState } from 'preact/hooks'
import { RotateCcw } from 'lucide-preact'
import { centre, placePet, type Point } from './pet-position'
import study from './whale-girl.webp'
import play from './whale-play.webp'

const frames = {
  wave: [study, 0],
  read: [study, 1],
  smile: [study, 2],
  blush: [play, 0],
  wink: [play, 1],
  cuddle: [play, 2],
} as const
type Pose = keyof typeof frames
type Reaction = 'blush' | 'wink' | 'cuddle' | 'land'
const taps = ['blush', 'wink', 'cuddle'] as const
const lines = {
  blush: '大肥鱼红着脸捧住了脸颊。',
  wink: '大肥鱼跳起来，朝你眨眼比耶！',
  cuddle: '大肥鱼抱着小鲸鱼打起了盹。',
  land: '大肥鱼落地啦。',
}

// A grounded shadow, a replaceable character layer and a small burst of local SVG particles.
function WhalePet({ pose, motion }: { pose: Pose; motion: string }) {
  const [sheet, column] = frames[pose]
  return (
    <span class="pet-art" data-motion={motion} aria-hidden="true">
      <svg
        class="whale-avatar"
        viewBox="0 0 204 228"
        data-pose={pose}
        focusable="false"
        fill="none"
        overflow="hidden"
      >
        <image x={-6 - 216 * column} y="2" width="648" height="216" href={sheet} />
      </svg>
      {motion && motion !== 'carry' && motion !== 'read' && (
        <svg key={motion} class="pet-fx" viewBox="0 0 204 228" focusable="false">
          {motion === 'blush' ? (
            <g fill="#f77198" stroke="#fff" stroke-width="3" stroke-linejoin="round">
              <path d="M24 70C-16 50 13 28 23 45C34 22 57 42 24 70Z" />
              <path d="M172 42C140 16 170 7 176 23C191 9 202 35 172 42Z" />
              <path d="M48 27C28 18 38 5 47 14C53 4 69 12 48 27Z" />
            </g>
          ) : motion === 'cuddle' ? (
            <g
              stroke="#5282ce"
              stroke-width="5"
              stroke-linecap="round"
              stroke-linejoin="round"
              fill="none"
            >
              <path d="M162 54h11l-11 12h12" />
              <path d="M172 28h15l-15 15h15" />
              <path d="M155 5h16l-16 15h16" />
            </g>
          ) : motion === 'land' ? (
            <g stroke="#3589bc" stroke-width="2" fill="#98e2fc">
              <circle cx="31" cy="187" r="9" />
              <circle cx="166" cy="200" r="8" />
              <circle cx="19" cy="169" r="5" />
              <circle cx="187" cy="178" r="6" />
            </g>
          ) : (
            <g fill="#ffc54b" stroke="#fff" stroke-width="2">
              <path d="M22 28Q24 46 40 48Q24 50 22 68Q20 50 4 48Q20 46 22 28" />
              <path d="M188 50Q190 66 203 67Q190 69 188 85Q186 69 173 67Q186 65 188 50" />
              <path d="M162 5Q164 16 175 18Q164 20 162 32Q160 20 150 18Q160 16 162 5" />
            </g>
          )}
        </svg>
      )}
    </span>
  )
}

type Props = {
  anchor: Ref<HTMLButtonElement>
  expanded: boolean
  busy: boolean
  hasHint: boolean
  toggle: () => void
  position: Point | null
  move: (position: Point | null) => void
}
type Grab = { id: number; start: Point; origin: Point; moved: boolean }
const steps: Record<string, Point> = {
  ArrowLeft: { x: -1, y: 0 },
  ArrowRight: { x: 1, y: 0 },
  ArrowUp: { x: 0, y: -1 },
  ArrowDown: { x: 0, y: 1 },
}

export function PetControls({ anchor, expanded, busy, hasHint, toggle, position, move }: Props) {
  const pet = useRef<HTMLButtonElement>(null)
  const grab = useRef<Grab>()
  const skipClick = useRef(false)
  const nextTap = useRef(0)
  const [reaction, reactTo] = useState<Reaction | null>(null)
  const [rest, place] = useState<Point | null>(null)
  const [drag, follow] = useState<Point | null>(null)
  const spot = drag ?? rest
  const reading = expanded && !hasHint
  const pose: Pose = drag
    ? 'wink'
    : reaction && reaction !== 'land'
      ? reaction
      : !expanded
        ? 'wave'
        : reading
          ? 'read'
          : 'smile'
  const motion = drag ? 'carry' : (reaction ?? (pose === 'wave' ? '' : pose))
  const label = busy
    ? '正在想提示…'
    : expanded
      ? '收起大肥鱼'
      : hasHint
        ? '重看大肥鱼提示'
        : '不会？问大肥鱼'
  useLayoutEffect(() => {
    if (!reaction) return
    const timer = window.setTimeout(
      () => reactTo(null),
      reaction === 'cuddle' ? 2250 : reaction === 'land' ? 550 : 1400,
    )
    return () => clearTimeout(timer)
  }, [reaction])
  useLayoutEffect(() => reactTo(null), [expanded, hasHint])

  // Only floating pets need observers. On crowded screens fitPet returns null
  // and the original in-flow slot remains available, including during zoom.
  useLayoutEffect(() => {
    const el = pet.current
    if (!el || !position) {
      place(null)
      return
    }
    const fit = () => {
      const p = placePet(el, position)
      place((old) => (old?.x === p?.x && old?.y === p?.y ? old : p))
    }
    fit()
    const resize = new ResizeObserver(fit)
    const player = el.closest('.player')
    player
      ?.querySelectorAll('.practice,.playcard,.whale-help,.map,.pet-tools')
      .forEach((n) => resize.observe(n))
    resize.observe(el)
    const targets = [window, window.visualViewport]
    for (const target of targets) {
      target?.addEventListener('resize', fit)
      target?.addEventListener('scroll', fit, { passive: true })
    }
    return () => {
      resize.disconnect()
      for (const target of targets) {
        target?.removeEventListener('resize', fit)
        target?.removeEventListener('scroll', fit)
      }
    }
  }, [position, expanded, hasHint, busy])

  function cancel() {
    if (!grab.current) return
    skipClick.current = true
    grab.current = undefined
    follow(null)
  }
  function recall() {
    cancel()
    move(null)
    reactTo('land')
    pet.current?.focus({ preventScroll: true })
    pet.current?.parentElement?.scrollIntoView({ block: 'nearest' })
  }
  function target(id: number, x: number, y: number) {
    const g = grab.current
    if (!g || g.id !== id) return
    const dx = x - g.start.x,
      dy = y - g.start.y
    if (!g.moved && Math.hypot(dx, dy) < 6) return
    g.moved = true
    skipClick.current = true
    return { x: g.origin.x + dx, y: g.origin.y + dy }
  }
  return (
    <div class="pet-stage" data-free={!!spot}>
      <div class="pet-slot">
        <button
          type="button"
          ref={pet}
          class={'pet-grip' + (spot ? ' floating' : '') + (drag ? ' carrying' : '')}
          style={spot ? { left: spot.x + 'px', top: spot.y + 'px' } : undefined}
          aria-label="摸摸大肥鱼"
          aria-describedby="pet-keys"
          aria-keyshortcuts="ArrowDown ArrowUp ArrowRight ArrowLeft Home"
          title="点我玩一会儿，拖动我换位置"
          onPointerDown={(e) => {
            if (grab.current || !e.isPrimary || e.button !== 0) return
            skipClick.current = false
            grab.current = {
              id: e.pointerId,
              start: { x: e.clientX, y: e.clientY },
              origin: centre(e.currentTarget.getBoundingClientRect()),
              moved: false,
            }
            e.currentTarget.setPointerCapture(e.pointerId)
          }}
          onPointerMove={(e) => {
            const p = target(e.pointerId, e.clientX, e.clientY)
            if (!p) return
            reactTo(null)
            follow(placePet(e.currentTarget, p, 'drag'))
          }}
          onTouchMove={(e) => {
            // Keep a fast swipe on the pet from swallowing the next tap.
            if (grab.current && e.cancelable && e.touches.length === 1) e.preventDefault()
          }}
          onPointerUp={(e) => {
            if (grab.current?.id !== e.pointerId) return
            const p = target(e.pointerId, e.clientX, e.clientY)
            grab.current = undefined
            if (!p) return
            follow(null)
            move(placePet(e.currentTarget, p))
            reactTo('land')
          }}
          onPointerCancel={cancel}
          onLostPointerCapture={cancel}
          onContextMenu={(e) => e.preventDefault()}
          onClick={(e) => {
            if (skipClick.current && e.detail) {
              skipClick.current = false
              return
            }
            if (!grab.current) reactTo(taps[nextTap.current++ % taps.length])
          }}
          onKeyDown={(e) => {
            if (e.ctrlKey || e.altKey || e.metaKey) return
            if (e.key === 'Escape' && grab.current) {
              cancel()
              return
            }
            if (e.key === 'Home') {
              e.preventDefault()
              recall()
              return
            }
            const direction = steps[e.key]
            if (!direction || grab.current) return
            e.preventDefault()
            const origin = centre(e.currentTarget.getBoundingClientRect())
            const step = e.shiftKey ? 48 : 12
            const next = placePet(
              e.currentTarget,
              {
                x: origin.x + direction.x * step,
                y: origin.y + direction.y * step,
              },
              'key',
            )
            if (next) move(next)
          }}
        >
          <WhalePet pose={pose} motion={motion} />
        </button>
      </div>
      <div class="pet-tools">
        <button
          ref={anchor}
          type="button"
          class="whale-toggle pet-bubble"
          disabled={busy}
          aria-expanded={expanded}
          aria-controls="whale-content"
          onClick={toggle}
        >
          {label}
        </button>
        {position && (
          <button type="button" class="pet-return" aria-label="召回大肥鱼" onClick={recall}>
            <RotateCcw aria-hidden="true" />
            召回
          </button>
        )}
      </div>
      <span class="pet-sr" id="pet-keys">
        轻点或按回车和她玩。拖动或按方向键移动，按 Home 归位。要提示请按旁边的按钮。
      </span>
      <span class="pet-sr" role="status" aria-live="polite">
        {reaction ? lines[reaction] : ''}
      </span>
    </div>
  )
}
