import { useState, useEffect, useRef } from 'preact/hooks'
import type { ComponentChildren } from 'preact'
import {
  Star,
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronLeft,
  Shuffle,
  AlarmClock,
  RotateCcw,
  BookOpen,
} from 'lucide-preact'
import {
  type Question,
  type Bank,
  mark,
  names,
  detail,
  letters,
  shuffle,
  isChoice,
  type Progress,
} from './bank'
import { Brand, Modal, saveProgress } from './common'
type Results = Record<string, boolean>
type Props = {
  bank: Bank
  progress: Progress
  update: (p: Progress) => void
  exit?: () => void
  start?: string
  renderHint?: (q: Question) => ComponentChildren
}
const formatTime = (s: number) =>
  String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0')
function isRight(q: Question, v: string) {
  return isChoice(q.type)
    ? v === q.answer
    : !!v && v.trim().normalize('NFC') === q.answer.trim().normalize('NFC')
}
export function Player({ bank, progress, update, exit, start = '全部', renderHint }: Props) {
  const { questions } = bank
  const subset = (mode: string) =>
    questions.filter((q) =>
      mode === '错题'
        ? progress[q.id]?.wrong
        : mode === '收藏'
          ? progress[q.id]?.stars
          : mode === '待复习'
            ? !!progress[q.id]?.due && progress[q.id].due <= Date.now()
            : true,
    )
  const [mode, setMode] = useState(start),
    [list, setList] = useState(() => subset(start)),
    [pos, jump] = useState(0)
  const [vals, setVals] = useState<Record<string, string>>({}),
    [results, setResults] = useState<Results>({})
  const [done, setDone] = useState(false),
    [solution, showSolution] = useState(false),
    [setup, setSetup] = useState(false)
  const [mins, setMins] = useState(20),
    [end, setEnd] = useState(0),
    [left, setLeft] = useState(0),
    guard = useRef(false)
  const q = list[pos],
    exam = mode === '模拟考试',
    count = Object.keys(results).length,
    points = Object.values(results).filter(Boolean).length
  const answered = list.filter((t) => vals[t.id]?.trim()).length
  function setProgress(p: Progress) {
    update(p)
    saveProgress(p)
  }
  function grade(right: boolean) {
    if (!q || q.id in results) return
    const next = { ...results, [q.id]: right }
    setResults(next)
    showSolution(false)
    setProgress({ ...progress, [q.id]: mark(progress[q.id], right) })
  }
  function handIn() {
    if (guard.current) return
    guard.current = true
    const out: Results = {},
      p = { ...progress }
    for (const item of list) {
      if (item.type === 'short' && vals[item.id]?.trim()) continue
      const yes = isRight(item, vals[item.id] || '')
      out[item.id] = yes
      p[item.id] = mark(p[item.id], yes)
    }
    setProgress(p)
    setResults(out)
    setDone(true)
    setEnd(0)
    window.scrollTo(0, 0)
  }
  useEffect(() => {
    if (!end || done) return
    const id = setInterval(() => {
      const s = Math.max(0, Math.ceil((end - Date.now()) / 1000))
      setLeft(s)
      if (!s) handIn()
    }, 500)
    return () => clearInterval(id)
  }, [end, done, vals, progress, list])
  function go(i: number) {
    jump(i)
    showSolution(false)
    window.scrollTo(0, 0)
  }
  function reset(next: string, newList?: Question[]) {
    if (exam && !done && !confirm('离开后本次模拟考试的作答会丢失，确定退出？')) return
    if (
      !exam &&
      !done &&
      list.some((t) => vals[t.id]?.trim() && !(t.id in results)) &&
      !confirm('未提交的作答会丢失，继续切换？')
    )
      return
    setList(newList || subset(next))
    setVals({})
    setResults({})
    setMode(next)
    go(0)
    setDone(false)
    setSetup(false)
    guard.current = false
    setLeft(mins * 60)
    setEnd(next === '模拟考试' ? Date.now() + mins * 60000 : 0)
  }
  function star() {
    const current = progress[q.id] || { tries: 0, correct: 0, wrong: false, streak: 0, due: 0 }
    setProgress({ ...progress, [q.id]: { ...current, stars: !current.stars } })
  }
  const current = q ? vals[q.id] || '' : '',
    judged = q && q.id in results
  const setValue = (v: string) => setVals({ ...vals, [q.id]: v })
  function choose(n: number) {
    if (judged || solution) return
    const l = String.fromCharCode(65 + n)
    setValue(
      q.type === 'multi' ? (current.includes(l) ? current.replace(l, '') : letters(current + l)) : l,
    )
  }
  function next() {
    if (pos + 1 < list.length) go(pos + 1)
    else if (exam) {
      if (confirm('已作答 ' + answered + ' / ' + list.length + ' 题。现在交卷？')) handIn()
    } else if (count < list.length) go(list.findIndex((t) => !(t.id in results)))
    else {
      setDone(true)
      window.scrollTo(0, 0)
    }
  }
  const resultBox = (t: Question) => (
    <section class="feedback">
      <b>参考答案</b>
      <p>{detail(t)}</p>
      {t.explanation && (
        <>
          <b>解析</b>
          <p>{t.explanation}</p>
        </>
      )}
      {t.source && <small>{t.source}</small>}
      {t.quote && <blockquote>{t.quote}</blockquote>}
    </section>
  )
  const self = (item: Question) => (
    <div class="row wrap">
      <span>对照答案自评</span>
      {[false, true].map((r) => (
        <button
          class={r ? 'btn dark' : 'btn'}
          onClick={() => {
            if (done) {
              setResults({ ...results, [item.id]: r })
              setProgress({ ...progress, [item.id]: mark(progress[item.id], r) })
            } else grade(r)
          }}
        >
          {r ? '答对了' : '需复习'}
        </button>
      ))}
    </div>
  )
  const returnHome = () => {
    if (!exam || done || confirm('现在退出模拟考试？本次作答将不会计分。')) exit?.()
  }
  return (
    <div class="player">
      <header>
        <div class="frame bar">
          {exit ? (
            <button class="bare" onClick={returnHome}>
              <ArrowLeft />
              返回题库
            </button>
          ) : (
            <Brand />
          )}
          <div class="row">
            {exam && !done ? (
              <b class="timer">
                <AlarmClock />
                {formatTime(left)}
              </b>
            ) : (
              <button class="btn slim" onClick={() => setSetup(true)}>
                <AlarmClock />
                模拟考试
              </button>
            )}
            {exam && !done && (
              <button
                class="btn primary slim"
                onClick={() => {
                  if (confirm('确定交卷？未答题计入错题。')) handIn()
                }}
              >
                交卷
              </button>
            )}
          </div>
        </div>
      </header>
      <main class="frame practice">
        <div class="row spread wrap">
          <h1>{bank.title}</h1>
          {!exam && !done && (
            <div class="row wrap">
              <select aria-label="练习范围" value={mode} onChange={(e) => reset(e.currentTarget.value)}>
                {['全部', '错题', '收藏', '待复习'].map((m) => (
                  <option value={m}>
                    {m} · {subset(m).length}
                  </option>
                ))}
                {mode === '本次错题' && <option>本次错题</option>}
              </select>
              <button class="btn slim" onClick={() => reset(mode, shuffle(list))}>
                <Shuffle />
                乱序
              </button>
            </div>
          )}
        </div>
        {done ? (
          <section class="panel reviewResult">
            <div class="row spread wrap">
              <h2>{count === list.length ? '练习完成' : '请完成简答题自评'}</h2>
              <button class="btn" onClick={() => reset('全部')}>
                <RotateCcw />
                再来一轮
              </button>
            </div>
            <h1>
              {count === list.length
                ? Math.round((100 * points) / list.length) + '%'
                : '待自评 ' + (list.length - count) + ' 道'}
            </h1>
            <p>
              共 {list.length} 题，答对 {points} 题，需复习 {count - points} 题。
            </p>
            {count > points && count === list.length && (
              <button
                class="btn primary"
                onClick={() =>
                  reset(
                    '本次错题',
                    list.filter((t) => !results[t.id]),
                  )
                }
              >
                重练本次错题
              </button>
            )}
            {list.map((t, i) => (
              <details open={!(t.id in results)}>
                <summary>
                  <b class={results[t.id] ? 'good' : 'bad'}>
                    {t.id in results ? (results[t.id] ? '正确' : '错误') : '待评'}
                  </b>
                  　{i + 1}. {t.stem}
                </summary>
                <p>你的答案　{vals[t.id] || '未作答'}</p>
                {resultBox(t)}
                {!(t.id in results) && self(t)}
              </details>
            ))}
          </section>
        ) : !q ? (
          <div class="panel empty">
            <BookOpen />
            <h2>{mode === '待复习' ? '今天没有到期的题目' : '这里还没有题目'}</h2>
            <p>答错的题会进入错题本，重练答对后自动移出。复习间隔为 1、3、7、14、30 天。</p>
            <button class="btn" onClick={() => reset('全部')}>
              练习全部
            </button>
          </div>
        ) : (
          <div class={renderHint && !exam ? 'playgrid with-hint' : 'playgrid'}>
            <section class="panel playcard">
              <div class="row spread">
                <div class="row">
                  <span class="accent">{names[q.type]}</span>
                  <span class="muted">
                    {pos + 1} / {list.length}
                  </span>
                </div>
                <button
                  class={'icon ' + (progress[q.id]?.stars ? 'gold' : '')}
                  aria-label="收藏本题"
                  aria-pressed={!!progress[q.id]?.stars}
                  onClick={star}
                >
                  <Star fill={progress[q.id]?.stars ? 'currentColor' : 'none'} />
                </button>
              </div>
              <h2 class="stem">{q.stem}</h2>
              {isChoice(q.type) ? (
                <div class="answers">
                  {q.options.map((o, i) => {
                    const l = String.fromCharCode(65 + i),
                      sel = current.includes(l)
                    return (
                      <button
                        class={
                          'answer ' +
                          (judged && q.answer.includes(l)
                            ? 'right'
                            : sel
                              ? judged
                                ? 'wrong'
                                : 'chosen'
                              : '')
                        }
                        aria-pressed={sel}
                        disabled={judged}
                        onClick={() => choose(i)}
                      >
                        <span>{l}</span>
                        <span>{o}</span>
                        {judged && q.answer.includes(l) && <Check />}
                      </button>
                    )
                  })}
                </div>
              ) : (
                <textarea
                  value={current}
                  disabled={judged || solution}
                  rows={q.type === 'short' ? 5 : 2}
                  placeholder={
                    q.type === 'short' ? '写出要点，再对照参考答案自评' : '输入答案，保留大小写'
                  }
                  onInput={(e) => setValue(e.currentTarget.value)}
                />
              )}
              {(judged || solution) && (
                <div class="panelnote">
                  {judged && (
                    <strong class={results[q.id] ? 'good' : 'bad'}>
                      {results[q.id] ? '回答正确' : '再看一遍'}
                    </strong>
                  )}
                  {resultBox(q)}
                  {solution && self(q)}
                </div>
              )}
              <div class="row spread actions">
                <button class="bare" disabled={!pos} onClick={() => go(pos - 1)}>
                  <ChevronLeft />
                  上一题
                </button>
                {!exam && !judged && !solution ? (
                  <button
                    class="btn primary"
                    disabled={!current.trim() && q.type !== 'short'}
                    onClick={() => (q.type === 'short' ? showSolution(true) : grade(isRight(q, current)))}
                  >
                    {q.type === 'short' ? '对照答案' : '提交答案'}
                    <ArrowRight />
                  </button>
                ) : (
                  <button class="btn primary" disabled={solution} onClick={next}>
                    {pos + 1 === list.length
                      ? exam
                        ? '交卷'
                        : count < list.length
                          ? '继续未答题'
                          : '查看结果'
                      : '下一题'}
                    <ArrowRight />
                  </button>
                )}
              </div>
            </section>
            {!exam && renderHint?.(q)}
            <aside class="panel map">
              <div class="row spread">
                <b>答题卡</b>
                <span class="muted">
                  {exam ? answered : count} / {list.length}
                </span>
              </div>
              <progress max={list.length} value={exam ? answered : count} />
              <div class="numbergrid">
                {list.map((t, i) => (
                  <button
                    class={
                      (i === pos ? 'here ' : '') +
                      (t.id in results
                        ? results[t.id]
                          ? 'right'
                          : 'wrong'
                        : vals[t.id]?.trim()
                          ? 'chosen'
                          : '')
                    }
                    aria-label={'第 ' + (i + 1) + ' 题'}
                    onClick={() => go(i)}
                  >
                    {i + 1}
                  </button>
                ))}
              </div>
              <small>{exam ? '交卷后统一查看答案。' : '点题号跳转，答错后自动收进错题本。'}</small>
            </aside>
          </div>
        )}
      </main>
      {setup && (
        <Modal title="模拟考试" close={() => setSetup(false)}>
          <p>
            随机排列全部 {questions.length}{' '}
            道题，交卷后统一评分。简答题对照要点自评。考试过程中请勿刷新页面。
          </p>
          <label>
            考试时长（分钟）
            <input
              type="number"
              min="1"
              max="180"
              value={mins}
              onInput={(e) => setMins(Number(e.currentTarget.value))}
            />
          </label>
          <button
            class="btn primary full"
            disabled={mins < 1 || mins > 180 || !Number.isInteger(mins)}
            onClick={() => reset('模拟考试', shuffle(questions))}
          >
            开始计时
          </button>
        </Modal>
      )}
    </div>
  )
}
