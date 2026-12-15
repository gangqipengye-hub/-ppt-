import { useEffect, useRef } from 'preact/hooks'
import type { ComponentChildren } from 'preact'
import { X } from 'lucide-preact'
import { type Progress } from './bank'
export function Brand() {
  return (
    <span class="brand">
      <svg width="35" height="35" viewBox="0 0 40 40" fill="none" aria-hidden="true">
        <g transform="rotate(-9 19 20)">
          <rect x="4" y="6" width="27" height="29" rx="6" fill="#242422" />
        </g>
        <rect
          x="9"
          y="4"
          width="27"
          height="29"
          rx="6"
          fill="#f05a29"
          stroke="var(--bg)"
          stroke-width="1.7"
        />
        <path
          d="M16 13h13m-13 5h6m-6 5h3m4 0 2.2 2.2L30 20"
          stroke="white"
          stroke-linecap="round"
          stroke-linejoin="round"
          stroke-width="2"
        />
      </svg>
      把ppt变为题库
    </span>
  )
}
export const message = (e: unknown) => (e instanceof Error ? e.message : '操作未完成，请重试。')
export function Modal({
  title,
  close,
  children,
  wide = false,
}: {
  title: string
  close: () => void
  children: ComponentChildren
  wide?: boolean
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = ref.current!
    d.showModal()
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      d.close()
      document.body.style.overflow = prev
    }
  }, [])
  return (
    <dialog
      aria-label={title}
      ref={ref}
      class={wide ? 'wide' : ''}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
    >
      <div class="modal">
        <div class="row spread">
          <h2>{title}</h2>
          <button class="icon" aria-label="关闭" onClick={close}>
            <X />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  )
}
export function loadProgress(): Progress {
  try {
    return JSON.parse(localStorage.getItem('p2q:record:v1') || '{}') || {}
  } catch {
    return {}
  }
}
export function saveProgress(p: Progress) {
  try {
    localStorage.setItem('p2q:record:v1', JSON.stringify(p))
  } catch {
    alert('浏览器无法保存进度，本次仍可继续练习。')
  }
}
export function download(name: string, data: string, type = 'application/json') {
  const a = document.createElement('a'),
    url = URL.createObjectURL(new Blob([data], { type: type + ';charset=UTF-8' }))
  a.href = url
  a.download = name.replace(/[\\\/:*?"<>|\x00-\x1f]/g, '_')
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 30000)
}
