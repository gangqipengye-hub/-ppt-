import { useLayoutEffect, useRef, useState } from 'preact/hooks'
import { type Question } from './bank'
import { askHint, hintInput, offlineMessage } from './hint'
import { PetControls } from './whale'
import type { Point } from './pet-position'
import { message } from './common'

type Props = {
  position: Point | null
  move: (position: Point | null) => void
  question: Question
  token: string
  local: boolean
  openSettings: () => void
  cache: Map<string, string>
}

// Mounted once per active question, only inside the workbench practice view.
export function WhaleHint({ position, move, question, token, local, openSettings, cache }: Props) {
  const [expanded, show] = useState(false)
  const [error, report] = useState('')
  const [busy, wait] = useState(false)
  const [hint, display] = useState(() => cache.get(question.id) || '')
  const active = useRef<AbortController>()
  const toggle = useRef<HTMLButtonElement>(null)
  const cancelButton = useRef<HTMLButtonElement>(null)
  // A phone can fit the pet just above the fold while the preview is still below it.
  useLayoutEffect(() => {
    if (expanded) toggle.current?.closest('.whale-help')?.scrollIntoView({ block: 'nearest' })
  }, [expanded, token])
  // Keep keyboard focus in this section when the invoking button disappears.
  useLayoutEffect(() => {
    if (document.activeElement === document.body && expanded)
      (busy ? cancelButton : toggle).current?.focus({ preventScroll: true })
  }, [busy])
  const input = hintInput(question)
  useLayoutEffect(
    () => () => {
      active.current?.abort()
      active.current = undefined
    },
    [question.id, token],
  )
  function cancel() {
    const task = active.current
    active.current = undefined
    task?.abort()
    wait(false)
    report('已取消，发出的请求仍可能计费。')
    toggle.current?.focus()
  }
  async function send() {
    if (active.current || hint || !expanded || !token) return
    const task = new AbortController()
    active.current = task
    wait(true)
    report('')
    try {
      const result = await askHint(question, token, task.signal, local)
      if (task.signal.aborted || task !== active.current) return
      cache.set(question.id, result)
      display(result)
    } catch (e) {
      if (task.signal.aborted || task !== active.current) return
      report(navigator.onLine ? message(e) : offlineMessage)
    } finally {
      if (task === active.current) {
        active.current = undefined
        wait(false)
      }
    }
  }
  return (
    <section class={'whale-help' + (expanded ? ' open' : '')} aria-label="大肥鱼提示">
      <PetControls
        anchor={toggle}
        expanded={expanded}
        busy={busy}
        hasHint={!!hint}
        position={position}
        move={move}
        toggle={() => {
          if (!active.current) show(!expanded)
        }}
      />
      <div id="whale-content" hidden={!expanded}>
        <div role="status" aria-live="polite" aria-atomic="true" class="whale-status">
          {busy
            ? '正在向 DeepSeek 请求提示，请稍候。'
            : hint
              ? hint
              : !token
                ? '还没有配置 DeepSeek API Key。'
                : ''}
        </div>
        {error && (
          <p class="whale-error bad" role="alert">
            {error}
          </p>
        )}
        {busy ? (
          <button ref={cancelButton} class="bare" onClick={cancel}>
            取消请求
          </button>
        ) : (
          !hint && (
            <>
              {!token ? (
                <button class="btn slim" onClick={openSettings}>
                  打开 DeepSeek 设置
                </button>
              ) : (
                <>
                  <p>
                    仅发送本题{input.options ? '题干和选项' : '题干'}给
                    DeepSeek。每次确认请求一次，使用你的 API 额度。
                  </p>
                  <div class="whale-preview" role="region" aria-label="将发送的内容" tabIndex={0}>
                    <p>{input.stem}</p>
                    {input.options && (
                      <ul>
                        {input.options.map((text) => (
                          <li>{text}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                  <div class="row spread wrap">
                    <button
                      class="bare"
                      onClick={() => {
                        report('')
                        openSettings()
                      }}
                    >
                      密钥设置
                    </button>
                    <button class="btn slim whale-send" disabled={busy} onClick={send}>
                      确认发送
                    </button>
                  </div>
                </>
              )}
            </>
          )
        )}
        {hint && <small>AI 提示仅供参考，答案由你决定。</small>}
      </div>
    </section>
  )
}
