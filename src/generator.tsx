import { useState, useRef, useEffect } from 'preact/hooks'
import {
  Check,
  KeyRound,
  ArrowRight,
  BookOpen,
  ChevronRight,
  Search,
  ArrowLeft,
  Minus,
  Plus,
  ExternalLink,
  LoaderCircle,
  LockKeyhole,
} from 'lucide-preact'
import { Modal, message } from './common'
import { storeCredential, validToken, type Credential } from './key-session'
import { callAPI, MODELS, defaults, plan, type Config } from './deepseek'
import { begin, step, remaining, type Job } from './agent'
import { names, kinds, type Bank } from './bank'
import type { Page } from './slides'
export const local =
  location.hostname === '127.0.0.1' && location.protocol === 'http:' && location.pathname === '/'
type KeyProps = { credential: Credential; setCredential: (v: Credential) => void; close: () => void }
export function KeyDialog({ credential, setCredential, close }: KeyProps) {
  const { token, remembered } = credential
  // A stored key is usable, but is never copied into the input or displayed.
  const [value, change] = useState(''),
    [remember, choose] = useState(remembered),
    [status, note] = useState(''),
    [checking, wait] = useState(false)
  const kill = useRef<AbortController>()
  const candidate = value.trim() || token
  useEffect(() => () => kill.current?.abort(), [])
  function applyCredential(next: string, persist: boolean) {
    try {
      setCredential(storeCredential(next, persist, credential))
      close()
    } catch (e) {
      note(message(e))
    }
  }
  async function test() {
    if (kill.current) return
    wait(true)
    note('')
    kill.current = new AbortController()
    try {
      await callAPI(candidate, undefined, kill.current.signal, local)
      note('已连接，成功获取模型列表。')
    } catch (e) {
      note(message(e))
    } finally {
      wait(false)
      kill.current = undefined
    }
  }
  return (
    <Modal title="连接 DeepSeek" close={close}>
      <div class="row spread wrap">
        <b>当前状态</b>
        <span class={token ? 'good' : 'muted'}>
          {remembered ? '本机已配置 · 仅本标签页' : token ? '本次 · 刷新后清除' : '未配置'}
        </span>
      </div>
      <p>命题、审题和大肥鱼提示共用这份密钥。费用由你的 DeepSeek 账户承担。</p>
      <div class="field">
        <div class="row spread">
          <label for="api-key">API Key</label>
          <a target="_blank" rel="noopener noreferrer" href="https://platform.deepseek.com/api_keys">
            获取密钥 <ExternalLink />
          </a>
        </div>
        <input
          autoComplete="off"
          autoCapitalize="off"
          type="password"
          value={value}
          placeholder={token ? '已配置，留空可继续使用' : '粘贴你的 API Key'}
          id="api-key"
          spellcheck={false}
          disabled={checking}
          onInput={(e) => {
            change(e.currentTarget.value)
            note('')
          }}
        />
        <small class="line">
          <LockKeyhole />
          {local
            ? '通过本机服务向 api.deepseek.com 发送请求。'
            : '直接连接 api.deepseek.com。若跨域受限，请用源码包里的启动脚本。'}
        </small>
      </div>
      <div class="audit">
        <label class="row">
          <input
            type="checkbox"
            checked={remember}
            disabled={checking}
            aria-describedby="memory-info"
            onChange={(e) => {
              choose(e.currentTarget.checked)
              note('')
            }}
          />
          在本机记住
        </label>
        <small id="memory-info">
          默认仅本次使用，刷新即清除。勾选后，密钥以明文存入当前标签页的会话存储，刷新后仍可用。会话存储不提供加密保护。关闭标签页通常会清除，恢复浏览器会话或复制标签页时可能保留。共用设备请勿勾选，离开前请清除已保存
          Key。
        </small>
      </div>
      {status && (
        <div role="status" class={'notice ' + (status.startsWith('已连接') ? 'ok' : 'warn')}>
          {status}
        </div>
      )}
      <div class="row spread wrap">
        {token ? (
          <button disabled={checking} class="bare danger" onClick={() => applyCredential('', false)}>
            {remembered ? '清除已保存 Key' : '清除密钥'}
          </button>
        ) : (
          <span />
        )}
        <div class="row">
          <button class="btn" disabled={checking || !validToken(candidate)} onClick={test}>
            {checking ? '连接中…' : '测试连接'}
          </button>
          <button
            class="btn primary"
            disabled={checking || !validToken(candidate)}
            onClick={() => applyCredential(candidate, remember)}
          >
            {remember ? '保存并使用' : '本次使用'}
          </button>
        </div>
      </div>
    </Modal>
  )
}
type Props = {
  cache: (b: Bank) => void
  initial: Page[]
  token: string
  openKey: () => void
  back: () => void
  save: (b: Bank) => void
  remember: (p: Page[]) => void
  lock: (v: boolean) => void
}
export function Generator({ cache, initial, token, openKey, back, save, remember, lock }: Props) {
  const [pages, update] = useState(initial),
    [cfg, config] = useState<Config>(defaults)
  const [doc, filter] = useState(''),
    [query, search] = useState(''),
    [range, input] = useState(''),
    [studied, view] = useState<Page | null>(null)
  const docs = Array.from(new Set(pages.map((p) => p.doc)))
  const [title, rename] = useState(docs.length === 1 ? docs[0] : '综合复习 · ' + docs.length + ' 份课件')
  const [error, note] = useState(''),
    [preview, open] = useState(false),
    [busy, run] = useState(false)
  const [job, setJob] = useState<Job | null>(null),
    [review, audit] = useState(false)
  const stop = useRef<AbortController>(),
    task = useRef(false)
  const chosen = pages.filter((p) => p.selected && p.text.trim()),
    visible = pages.filter(
      (p) => (!doc || p.doc === doc) && p.text.toLowerCase().includes(query.toLowerCase()),
    )
  const sum = chosen.reduce((n, p) => n + p.text.length, 0),
    hidden = pages.filter((p) => p.hidden).length,
    empty = pages.filter((p) => !p.text.trim()).length
  function change(up: Partial<Config>) {
    config({ ...cfg, ...up })
    note('')
  }
  function select(p: Page, checked: boolean) {
    update(pages.map((x) => (p.id === x.id ? { ...x, selected: checked } : x)))
  }
  function bulk(which: boolean) {
    const ids = new Set(visible.map((p) => p.id))
    update(
      pages.map((p) => (ids.has(p.id) ? { ...p, selected: which && !p.hidden && !!p.text.trim() } : p)),
    )
  }
  function byRange() {
    const all = new Set<number>(),
      max = pages.filter((p) => p.doc === (doc || docs[0])).length
    for (const bit of range.replace(/\s/g, '').split(/[,，、]/)) {
      if (!/^\d+(-\d+)?$/.test(bit)) {
        note('页码写法示例为 2-8,12。')
        return
      }
      const [a, b = a] = bit.split('-').map(Number)
      if (a < 1 || a > b || b > max) {
        note('页码需在 1 到 ' + max + ' 之间。')
        return
      }
      for (let i = a; i <= b; i++) all.add(i)
    }
    update(
      pages.map((p) =>
        p.doc === (doc || docs[0])
          ? { ...p, selected: !!p.text.trim() && !p.hidden && all.has(p.page) }
          : p,
      ),
    )
    note('')
  }
  function ready() {
    try {
      if (!title.trim()) throw Error('请填写题库名称。')
      plan(pages, cfg)
      open(true)
      note('')
    } catch (e) {
      note(message(e))
    }
  }
  function keep(j: NonNullable<typeof job>) {
    if (!j.qs.length) return
    remember(pages)
    save({
      id: j.bankId,
      title: title.trim(),
      modified: Date.now(),
      questions: j.qs,
      target: cfg.count,
      usage: j.usage,
    })
  }
  async function generate() {
    if (task.current || !token) return
    task.current = true
    run(true)
    lock(true)
    open(false)
    note('')
    let j = job
    if (!j) {
      j = begin(pages, cfg, review)
    }
    setJob(j)
    const controller = (stop.current = new AbortController())
    try {
      while (j.todo.length) {
        j = await step(j, cfg, token, controller.signal, local)
        setJob(j)
        if (j.todo.length)
          cache({
            id: j.bankId,
            modified: Date.now(),
            title: title.trim() + '（部分生成）',
            questions: j.qs,
            target: cfg.count,
            usage: j.usage,
          })
        if (controller.signal.aborted) break
      }
      if (!j.todo.length) keep(j)
    } catch (e) {
      note(message(e))
    } finally {
      run(false)
      lock(false)
      task.current = false
    }
  }
  useEffect(() => () => stop.current?.abort(), [])
  const chunks =
    job?.todo ||
    (() => {
      try {
        return plan(pages, cfg)
      } catch {
        return []
      }
    })()
  const numCalls = job ? remaining(job) : chunks.length * (review ? 2 : 1)
  const target = chunks
    .flatMap((g) => g.pages)
    .filter((p, i, a) => a.findIndex((t) => t.id === p.id) === i)
  return (
    <main class="frame">
      <div class="row spread wrap titleline">
        <div class="row">
          <button
            class="icon"
            disabled={busy}
            onClick={() => {
              remember(pages)
              back()
            }}
            aria-label="返回工作台"
          >
            <ArrowLeft />
          </button>
          <h1>选择出题范围</h1>
        </div>
        <span class="muted">
          {docs.length} 份课件　{pages.length} 页{hidden ? '　含 ' + hidden + ' 张隐藏页' : ''}
        </span>
      </div>
      {job ? (
        <section class="panel statusBox">
          {busy ? <LoaderCircle class="spin" /> : <BookOpen />}
          <h2>
            {busy
              ? (job.pending ? '正在审查第 ' : '正在生成第 ') +
                Math.min(job.done + 1, job.total) +
                ' / ' +
                job.total +
                ' 批'
              : '生成已暂停'}
          </h2>
          <progress max={job.total} value={job.done} />
          <p>
            已保留 {job.qs.length} 道题
            {job.usage > 0 ? '，已返回的用量合计 ' + job.usage + ' tokens' : ''}。
            {busy ? '请保持窗口打开。' : '已完成的步骤不会重复请求。'}
          </p>
          {error && (
            <p class="bad" role="alert">
              {error}
            </p>
          )}
          {busy ? (
            <button class="btn" onClick={() => stop.current?.abort()}>
              停止生成
            </button>
          ) : (
            <div class="row wrap center">
              {job.qs.length ? (
                <button class="btn primary" onClick={() => keep(job!)}>
                  校对已生成的题
                </button>
              ) : (
                <button
                  class="btn"
                  onClick={() => {
                    setJob(null)
                    note('')
                  }}
                >
                  修改设置
                </button>
              )}
              <button class="btn" onClick={openKey}>
                更换密钥
              </button>
              <button class="btn dark" onClick={() => open(true)}>
                重试剩余批次
              </button>
            </div>
          )}
        </section>
      ) : (
        <div class="makegrid">
          <section class="panel pages">
            <div class="row spread">
              <h2>课件原文</h2>
              <b class="accent">已选 {chosen.length} 页</b>
            </div>
            <div class="row wrap">
              {docs.length > 1 && (
                <select
                  aria-label="筛选课件"
                  value={doc}
                  onChange={(e) => {
                    filter(e.currentTarget.value)
                    input('')
                  }}
                >
                  <option value="">全部课件</option>
                  {docs.map((d) => (
                    <option value={d}>{d}</option>
                  ))}
                </select>
              )}
              <div class="inputIcon grow">
                <input
                  placeholder="搜索课件关键词"
                  aria-label="搜索课件"
                  value={query}
                  onInput={(e) => search(e.currentTarget.value)}
                />
                <Search />
              </div>
            </div>
            <div class="row spread wrap filters">
              <div class="row">
                <button class="bare" onClick={() => bulk(true)}>
                  全选当前列表
                </button>
                <button class="bare" onClick={() => bulk(false)}>
                  清空当前列表
                </button>
              </div>
              {(docs.length === 1 || doc) && (
                <div class="row">
                  <input
                    placeholder="如 2-8,12"
                    aria-label="指定页码"
                    value={range}
                    onInput={(e) => input(e.currentTarget.value)}
                  />
                  <button disabled={!range.trim()} class="bare" onClick={byRange}>
                    按页选取
                  </button>
                </div>
              )}
            </div>
            <div class="pagelist">
              {visible.map((p) => (
                <article key={p.id} class={'pageLine ' + (p.selected ? 'selected' : '')}>
                  <input
                    type="checkbox"
                    disabled={!p.text}
                    checked={p.selected}
                    aria-label={p.doc + ' 第 ' + p.page + ' 页'}
                    onChange={(e) => select(p, e.currentTarget.checked)}
                  />
                  <button onClick={() => view({ ...p })}>
                    <span class="pagenum">{p.page.toString().padStart(2, '0')}</span>
                    <span class="extract">
                      {docs.length > 1 && <small>{p.doc}</small>}
                      <b>
                        {p.hidden ? '[隐藏页] ' : ''}
                        {p.text.split('\n')[0] || '没有检测到文字'}
                      </b>
                      <small>{p.text.split('\n').slice(1).join(' ') || '点此查看或补充原文'}</small>
                    </span>
                    <ChevronRight />
                  </button>
                </article>
              ))}
              {!visible.length && <p>没有匹配页面，试试其他关键词。</p>}
            </div>
            <small>
              {empty ? empty + ' 页未检测到文字。' : ''}
              点击各页可校订内容。图片、备注和动画不会发送，截图中的文字请手动补充。全选会跳过隐藏页。
            </small>
          </section>
          <section class="panel settings">
            <h2>出题设置</h2>
            <label>
              题库名称
              <input value={title} maxLength={100} onInput={(e) => rename(e.currentTarget.value)} />
            </label>
            <div class="row spread wrap">
              <b>题目数量</b>
              <div class="stepper">
                <button
                  aria-label="减少题数"
                  disabled={cfg.count <= 1}
                  onClick={() => change({ count: cfg.count - 1 })}
                >
                  <Minus />
                </button>
                <input
                  aria-label="题数"
                  type="number"
                  min="1"
                  max="100"
                  value={cfg.count || ''}
                  onInput={(e) => change({ count: Number(e.currentTarget.value) })}
                />
                <button
                  aria-label="增加题数"
                  disabled={cfg.count >= 100}
                  onClick={() => change({ count: cfg.count + 1 })}
                >
                  <Plus />
                </button>
              </div>
            </div>
            <div class="field">
              <b>题型</b>
              <div class="row wrap choices">
                {kinds.map((t) => (
                  <button
                    aria-pressed={cfg.types.includes(t)}
                    class={cfg.types.includes(t) ? 'pick on' : 'pick'}
                    onClick={() =>
                      change({
                        types: cfg.types.includes(t)
                          ? cfg.types.filter((v) => v !== t)
                          : [...cfg.types, t],
                      })
                    }
                  >
                    {cfg.types.includes(t) && <Check />}
                    {names[t]}
                  </button>
                ))}
              </div>
            </div>
            <div class="field">
              <b>难度</b>
              <div class="seg">
                {['基础', '适中', '进阶'].map((d) => (
                  <button
                    class={cfg.difficulty === d ? 'active' : ''}
                    onClick={() => change({ difficulty: d })}
                  >
                    {d}
                  </button>
                ))}
              </div>
            </div>
            <label>
              DeepSeek 模型
              <select
                value={cfg.model}
                onChange={(e) => change({ model: e.currentTarget.value as Config['model'] })}
              >
                {MODELS.map((m, i) => (
                  <option value={m}>{i ? 'DeepSeek V4 Pro' : 'DeepSeek Flash'}</option>
                ))}
              </select>
            </label>
            <div class="audit">
              <label class="row">
                <input
                  type="checkbox"
                  checked={review}
                  onChange={(e) => audit(e.currentTarget.checked)}
                />
                让 DeepSeek 再审一遍
              </label>
              <small>每批多调用一次，标出答案或依据存疑的题。</small>
            </div>
            <label>
              补充要求 <span class="muted">（可选）</span>
              <textarea
                rows={2}
                value={cfg.extra}
                maxLength={500}
                placeholder="例如，侧重易混淆的命令和实际操作。"
                onInput={(e) => change({ extra: e.currentTarget.value })}
              />
            </label>
            <div class="field">
              {error && (
                <p class="bad" role="alert">
                  {error}
                </p>
              )}
              <button class="btn primary full" onClick={ready}>
                预览发送内容 <ArrowRight />
              </button>
              <small class="center">
                {sum.toLocaleString()} 字符　·　预计 {numCalls} 次请求　·　确认后发送
              </small>
            </div>
          </section>
        </div>
      )}
      {studied && (
        <Modal title={'第 ' + studied.page + ' 页 · 校订文字'} close={() => view(null)} wide>
          <small>{studied.doc}</small>
          <textarea
            rows={12}
            aria-label="原文编辑"
            value={studied.text}
            onInput={(e) => view({ ...studied, text: e.currentTarget.value })}
          />
          <div class="row spread wrap">
            <label class="row">
              <input
                type="checkbox"
                checked={studied.selected}
                onChange={(e) => view({ ...studied, selected: e.currentTarget.checked })}
              />
              用这页出题
            </label>
            <button
              class="btn primary"
              onClick={() => {
                update(
                  pages.map((p) =>
                    p.id === studied.id
                      ? {
                          ...studied,
                          text: studied.text.trim(),
                          selected: !!studied.text.trim() && studied.selected,
                        }
                      : p,
                  ),
                )
                view(null)
              }}
            >
              保存这一页
            </button>
          </div>
        </Modal>
      )}
      {preview && (
        <Modal title="确认发送到 DeepSeek" close={() => open(false)} wide>
          <p>
            将 {target.length} 页文字和出题要求分 {chunks.length} 批发送至 api.deepseek.com，目标{' '}
            {chunks.reduce((a, b) => a + b.count, 0)} 题。费用由你的 DeepSeek
            账户承担，实际题数以有效返回为准。
          </p>
          <div class="notice ok">
            预计 {numCalls} 次请求。
            {review
              ? job?.pending
                ? '从审题继续，不会重新生成本批。审题将发送草稿及对应页文字。'
                : '每批先命题，再发送草稿与对应页文字审题。'
              : '命题后在本机检查格式与引文。'}
          </div>
          <small>
            模型 {cfg.model}　·　{cfg.difficulty}　·　{cfg.types.map((t) => names[t]).join('、')}
            {cfg.extra ? '　·　' + cfg.extra : ''}
          </small>
          <div class="previewText">
            {target.map((p) => (
              <section>
                <b>
                  {p.doc} · 第 {p.page} 页
                </b>
                <p>{p.text}</p>
              </section>
            ))}
          </div>
          <small>
            文件名只在本机显示。同一页分批出题时会附上该页已生成的部分题干以减少重复。请先检查并删去个人信息。
          </small>
          <div class="row spread wrap">
            <button class="bare" onClick={() => open(false)}>
              返回修改
            </button>
            {token ? (
              <button class="btn primary" onClick={generate}>
                确认生成 <ArrowRight />
              </button>
            ) : (
              <button class="btn primary" onClick={openKey}>
                <KeyRound />
                填写 DeepSeek 密钥
              </button>
            )}
          </div>
        </Modal>
      )}
    </main>
  )
}
