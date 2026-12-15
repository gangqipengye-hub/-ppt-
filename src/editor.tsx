import { useState } from 'preact/hooks'
import {
  ArrowLeft,
  Check,
  Download,
  Play,
  Plus,
  Trash2,
  FileJson,
  Monitor,
  Search,
  Pencil,
} from 'lucide-preact'
import {
  type Bank,
  type Question,
  type Kind,
  issue,
  detail,
  isChoice,
  letters,
  names,
  kinds,
  uid,
} from './bank'
import { Modal } from './common'
import { writeBank } from './store'
import type { Page } from './slides'
export function ExportDialog({ bank, close }: { bank: Bank; close: () => void }) {
  const [source, include] = useState(false)
  return (
    <Modal title="导出题库" close={close}>
      <p>
        {bank.title} · {bank.questions.length} 道题
      </p>
      <label class="row">
        <input type="checkbox" checked={source} onChange={(e) => include(e.currentTarget.checked)} />
        附上来源文件名、页码和引文
      </label>
      <div class="field">
        {(['html', 'json'] as const).map((type) => (
          <button
            class="tile download"
            onClick={() => {
              writeBank(bank, type, source)
              close()
            }}
          >
            {type === 'html' ? <Monitor /> : <FileJson />}
            <div>
              <b>{type === 'html' ? '离线刷题网页 .html' : '可编辑题库 .json'}</b>
              <small>
                {type === 'html'
                  ? '分享给同学，打开后可直接练习，无需密钥。'
                  : '备份到电脑，稍后导入继续校对。'}
              </small>
            </div>
            <Download />
          </button>
        ))}
      </div>
      <small>文件含题目、答案和解析，不含密钥、原始课件或作答历史。分享前请核实题目及引用内容。</small>
    </Modal>
  )
}
type EditorProps = {
  bank: Bank
  pages: Page[]
  save: (b: Bank) => void
  back: () => void
  practice: () => void
  share: () => void
}
export function Editor({ bank, save, back, practice, share, pages }: EditorProps) {
  const [edit, set] = useState<Question | null>(null),
    [open, rename] = useState(false),
    [val, input] = useState(bank.title)
  const [query, search] = useState(''),
    [filter, mode] = useState('全部')
  const { questions } = bank
  const patch = (changed: Partial<Bank>) => save({ ...bank, ...changed, modified: Date.now() })
  function update(changes: Partial<Question>) {
    set({ ...edit!, ...changes })
  }
  function remove(q: Question) {
    if (confirm('确定删除这一题？')) patch({ questions: questions.filter((t) => t.id !== q.id) })
  }
  function commit() {
    if (!edit || issue(edit)) return
    const old = questions.find((t) => t.id === edit.id),
      changed =
        old &&
        (old.answer !== edit.answer ||
          old.stem !== edit.stem ||
          JSON.stringify(old.options) !== JSON.stringify(edit.options) ||
          old.type !== edit.type)
    const revised = {
      ...edit,
      id: changed ? uid() : edit.id,
      reviewed: true,
      ...(changed || old?.explanation !== edit.explanation ? { audit: undefined, flagged: false } : {}),
    }
    patch({
      questions: old ? questions.map((t) => (t.id === edit.id ? revised : t)) : [...questions, revised],
    })
    set(null)
  }
  const shown = questions.filter(
    (q) =>
      [q.stem, q.source, ...q.options].join(' ').toLowerCase().includes(query.toLowerCase()) &&
      (filter === '全部' ||
        (filter === '待校对'
          ? !q.reviewed
          : filter === '审题存疑'
            ? q.flagged && !q.reviewed
            : !q.verified)),
  )
  const unreviewed = questions.filter((q) => !q.reviewed).length
  return (
    <main class="frame">
      <div class="titleline row spread wrap">
        <div class="row min">
          <button class="icon" aria-label="返回题库" onClick={back}>
            <ArrowLeft />
          </button>
          <h1>{bank.title}</h1>
          <button aria-label="重命名" class="icon" onClick={() => rename(true)}>
            <Pencil />
          </button>
        </div>
        <div class="row wrap">
          <button class="btn" onClick={share}>
            <Download />
            导出题库
          </button>
          <button class="btn primary" onClick={practice}>
            <Play />
            开始练习
          </button>
        </div>
      </div>
      <div class="editgrid">
        <aside class="panel toolcol">
          <h2>题目校对</h2>
          <p>
            共 {questions.length} 题，{unreviewed}{' '}
            题待校对。引文匹配仅代表能在原文中找到这段文字，请自行核对答案。
          </p>
          {!!bank.target && (
            <small>
              目标 {bank.target} 题
              {bank.usage ? '　·　已返回 ' + bank.usage.toLocaleString() + ' tokens' : ''}
              {questions.length < bank.target
                ? '。可能因材料有限或题目不合规而少于目标。未自动付费补题。'
                : ''}
            </small>
          )}
          <div class="inputIcon">
            <input
              placeholder="搜索题干或来源"
              aria-label="搜索题干或来源"
              value={query}
              onInput={(e) => search(e.currentTarget.value)}
            />
            <Search />
          </div>
          <div class="field menu">
            {[
              '全部',
              '待校对',
              '引文未匹配',
              ...(questions.some((q) => q.audit) ? ['审题存疑'] : []),
            ].map((m) => (
              <button class={filter === m ? 'sel' : ''} onClick={() => mode(m)}>
                {m}
                <span>
                  {m === '全部'
                    ? questions.length
                    : m === '待校对'
                      ? unreviewed
                      : m === '审题存疑'
                        ? questions.filter((q) => q.flagged && !q.reviewed).length
                        : questions.filter((q) => !q.verified).length}
                </span>
              </button>
            ))}
          </div>
          <button
            class="btn full"
            onClick={() =>
              set({
                id: uid(),
                type: 'single',
                stem: '',
                options: ['', '', '', ''],
                answer: 'A',
                source: '手动添加',
                quote: '',
                verified: false,
                explanation: '',
                reviewed: false,
              })
            }
          >
            <Plus />
            手动加题
          </button>
        </aside>
        <div class="field">
          {shown.map((q) => {
            const page =
              q.pageId &&
              pages.find((p) => p.id === q.pageId && q.source === p.doc + ' · 第 ' + p.page + ' 页')
            return (
              <article class="panel question" key={q.id}>
                <div class="row spread wrap">
                  <div class="row wrap">
                    <b class="accent">
                      {String(questions.indexOf(q) + 1).padStart(2, '0')}　{names[q.type]}
                    </b>
                    <small>{q.source || '无来源信息'}</small>
                  </div>
                  {q.reviewed && (
                    <span class="line good">
                      <Check />
                      已校对
                    </span>
                  )}
                </div>
                <h3 class="stem">{q.stem}</h3>
                {q.options.map((o, i) => (
                  <p class={q.answer.includes(String.fromCharCode(65 + i)) ? 'green' : ''}>
                    {String.fromCharCode(65 + i)}.　{o}
                  </p>
                ))}
                <div class="feedback">
                  <b>答案　{detail(q)}</b>
                  <p>{q.explanation}</p>
                </div>
                {q.audit && (
                  <div class={'notice ' + (q.flagged ? 'warn' : 'ok')}>
                    <b>DeepSeek 审题　</b>
                    {q.audit}
                  </div>
                )}
                <details>
                  <summary class={q.verified ? '' : 'bad'}>
                    {q.verified ? '核对原文' : '引文未匹配，需人工核对'}
                  </summary>
                  {q.quote && <blockquote>{q.quote}</blockquote>}
                  {page ? <p>{page.text}</p> : <small>该页全文只在生成后的本次校对中可见。</small>}
                </details>
                <div class="row spread wrap">
                  <button
                    class="icon danger"
                    disabled={questions.length === 1}
                    aria-label="删除题目"
                    onClick={() => remove(q)}
                  >
                    <Trash2 />
                  </button>
                  <div class="row">
                    <button class="btn slim" onClick={() => set({ ...q })}>
                      <Pencil />
                      编辑
                    </button>
                    <button
                      class="btn slim"
                      onClick={() =>
                        patch({
                          questions: questions.map((t) =>
                            t.id === q.id ? { ...q, reviewed: !q.reviewed } : t,
                          ),
                        })
                      }
                    >
                      {q.reviewed ? '撤销校对' : '确认无误'}
                    </button>
                  </div>
                </div>
              </article>
            )
          })}
          {!shown.length && <div class="panel empty">没有符合条件的题目。</div>}
        </div>
      </div>
      {open && (
        <Modal title="题库名称" close={() => rename(false)}>
          <input
            aria-label="题库名称"
            value={val}
            maxLength={100}
            onInput={(e) => input(e.currentTarget.value)}
          />
          <button
            class="btn primary"
            disabled={!val.trim()}
            onClick={() => {
              patch({ title: val.trim() })
              rename(false)
            }}
          >
            保存
          </button>
        </Modal>
      )}
      {edit && (
        <Modal title="编辑题目" close={() => set(null)} wide>
          <label>
            题型
            <select
              value={edit.type}
              onChange={(e) => {
                const type = e.currentTarget.value as Kind
                update({
                  type,
                  options: type === 'judge' ? ['正确', '错误'] : isChoice(type) ? ['', '', '', ''] : [],
                  answer: '',
                })
              }}
            >
              {kinds.map((k) => (
                <option value={k}>{names[k]}</option>
              ))}
            </select>
          </label>
          <label>
            题干
            <textarea
              value={edit.stem}
              rows={3}
              onInput={(e) => update({ stem: e.currentTarget.value })}
            />
          </label>
          {edit.options.length > 0 ? (
            <div class="field">
              <b>选项与正确答案</b>
              {edit.options.map((s, i) => {
                const a = String.fromCharCode(65 + i)
                return (
                  <div class="row">
                    <input
                      aria-label={'正确答案 ' + a}
                      type={edit.type === 'multi' ? 'checkbox' : 'radio'}
                      name="right"
                      checked={edit.answer.includes(a)}
                      onChange={() =>
                        update({
                          answer:
                            edit.type === 'multi'
                              ? edit.answer.includes(a)
                                ? edit.answer.replace(a, '')
                                : letters(edit.answer + a)
                              : a,
                        })
                      }
                    />
                    <b>{a}</b>
                    <input
                      aria-label={'选项 ' + a}
                      disabled={edit.type === 'judge'}
                      value={s}
                      onInput={(e) =>
                        update({
                          options: edit.options.map((v, j) => (j === i ? e.currentTarget.value : v)),
                        })
                      }
                    />
                  </div>
                )
              })}
              {edit.type !== 'judge' && (
                <div class="row">
                  <button
                    class="bare"
                    disabled={edit.options.length >= 8}
                    onClick={() => update({ options: edit.options.concat('') })}
                  >
                    增加选项
                  </button>
                  <button
                    class="bare"
                    disabled={edit.options.length <= 2}
                    onClick={() =>
                      update({
                        options: edit.options.slice(0, -1),
                        answer: edit.answer.replace(String.fromCharCode(64 + edit.options.length), ''),
                      })
                    }
                  >
                    移除末项
                  </button>
                </div>
              )}
            </div>
          ) : (
            <label>
              参考答案
              <textarea
                value={edit.answer}
                rows={3}
                onInput={(e) => update({ answer: e.currentTarget.value })}
              />
            </label>
          )}
          <label>
            解析
            <textarea
              value={edit.explanation}
              rows={3}
              onInput={(e) => update({ explanation: e.currentTarget.value })}
            />
          </label>
          {issue(edit) && <small class="bad">{issue(edit)}</small>}
          <button class="btn primary full" disabled={!!issue(edit)} onClick={commit}>
            保存并标记已校对
          </button>
        </Modal>
      )}
    </main>
  )
}
