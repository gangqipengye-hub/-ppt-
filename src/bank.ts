export const names = {
  single: '单选题',
  multi: '多选题',
  judge: '判断题',
  blank: '填空题',
  short: '简答题',
}
export type Kind = keyof typeof names
export const kinds = Object.keys(names) as Kind[]
export type Question = {
  id: string
  type: Kind
  stem: string
  options: string[]
  answer: string
  explanation: string
  source: string
  quote: string
  verified: boolean
  reviewed: boolean
  pageId?: number
  audit?: string
  flagged?: boolean
}
export type Bank = {
  id: string
  title: string
  questions: Question[]
  modified: number
  sample?: boolean
  target?: number
  usage?: number
}
export type RecordItem = {
  tries: number
  correct: number
  wrong: boolean
  stars: boolean
  due: number
  streak: number
}
export type Progress = Record<string, RecordItem>
export const uid = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(9)), (b) => b.toString(16).padStart(2, '0')).join('')
export const norm = (s: string) => s.normalize('NFKC').replace(/\s/g, '')
export function letters(s: string) {
  return [
    ...new Set(
      s
        .normalize('NFKC')
        .toUpperCase()
        .replace(/[\s,，、;；|]/g, '')
        .split(''),
    ),
  ]
    .sort()
    .join('')
}
export function detail(q: Question) {
  return q.options.length
    ? q.answer
        .split('')
        .map((c) => c + '. ' + q.options[c.charCodeAt(0) - 65])
        .join('\n')
    : q.answer
}
export function issue(q: Question) {
  if (!kinds.includes(q.type)) return '未知题型'
  if (!q.stem.trim() || !q.answer.trim()) return '题干或答案为空'
  if (q.type === 'short' || q.type === 'blank') return q.options.length ? '此题型无需选项' : ''
  if (q.options.length < 2 || q.options.length > 8 || q.options.some((s) => !s.trim()))
    return '需要 2 至 8 个非空选项'
  if (new Set(q.options.map((s) => s.trim().normalize('NFC'))).size !== q.options.length)
    return '选项重复'
  if (!/^[A-H]+$/.test(q.answer) || [...q.answer].some((s) => s.charCodeAt(0) - 65 >= q.options.length))
    return '答案超出选项范围'
  if (q.type === 'judge' && q.options.length !== 2) return '判断题需要两个选项'
  if (q.type === 'multi' ? q.answer.length < 2 : q.answer.length !== 1) return '答案数量与题型不符'
  return ''
}
export const clean = (x: unknown, limit = 5000) => (typeof x === 'string' ? x.trim().slice(0, limit) : '')
export const isChoice = (type: Kind) => ['single', 'multi', 'judge'].includes(type)
export function readQuestion(x: any): Question {
  if (!x || typeof x !== 'object' || !kinds.includes(x.type)) throw Error('无法识别题型')
  let a = Array.isArray(x.answer) ? x.answer.join('') : clean(x.answer)
  if (x.type === 'judge') {
    if (x.answer === true || ['正确', '对', 'true', '√'].includes(a)) a = 'A'
    if (x.answer === false || ['错误', '错', 'false', '×'].includes(a)) a = 'B'
  }
  const options =
    x.type === 'judge'
      ? ['正确', '错误']
      : Array.isArray(x.options) && isChoice(x.type)
        ? x.options.map((s: any) => clean(s, 1600))
        : []
  const q: Question = {
    id: uid(),
    type: x.type,
    stem: clean(x.stem),
    options,
    answer: isChoice(x.type) ? letters(a) : a,
    explanation: clean(x.explanation),
    source: clean(x.source, 180),
    quote: clean(x.quote, 380),
    verified: x.verified === true,
    reviewed: x.reviewed === true,
    audit: clean(x.audit, 420) || undefined,
    flagged: x.flagged === true,
  }
  const problem = issue(q)
  if (problem) throw Error(problem)
  return q
}
export function importBank(text: string, title = '导入的题库'): Bank {
  if (text.trimStart().startsWith('<')) {
    // Extract inert text only. Never attach imported HTML to the document.
    const data = text.match(
      /<script\b(?=[^>]*\bid\s*=\s*["'](?:bank|quiz-data)["'])(?=[^>]*\btype\s*=\s*["']application\/json["'])[^>]*>([\s\S]*?)<\/script\s*>/i,
    )
    if (!data) throw Error('没有找到可读取的题库数据，支持本工具导出的 HTML 或 JSON。')
    text = data[1]
  }
  let b
  try {
    b = JSON.parse(text)
  } catch {
    throw Error('题库 JSON 无法解析，请检查文件内容。')
  }
  const list = Array.isArray(b) ? b : b?.questions
  if (!Array.isArray(list) || !list.length || list.length > 3000)
    throw Error('题库需要包含 1 至 3000 道题。')
  const questions = list.map((a: any, i: number) => {
    try {
      if (a?.prompt && ['S', 'M', 'T', 'C'].includes(a.type)) {
        a = {
          type: ({ S: 'single', M: 'multi', T: 'judge', C: 'short' } as any)[a.type],
          stem: a.prompt,
          options: a.options,
          answer: a.code || a.answers.map((n: number) => String.fromCharCode(65 + n)).join(''),
          source: [a.topic, a.ref].filter(Boolean).join(' · '),
          explanation: [a.explain, ...(a.points || [])].join('\n'),
        }
      }
      return readQuestion(a)
    } catch (e) {
      throw Error('第 ' + (i + 1) + ' 题格式有误，请检查题型、选项和答案。')
    }
  })
  return { id: uid(), title: clean(b.title, 100) || title, modified: Date.now(), questions }
}
export function exportBank(b: Bank, includeSource = true) {
  return {
    format: 'ppt-to-quiz/1',
    id: b.id,
    title: b.title,
    questions: b.questions.map((q) => ({
      id: q.id,
      type: q.type,
      stem: q.stem,
      options: q.options,
      answer: q.answer,
      explanation: q.explanation,
      source: includeSource ? q.source : '',
      quote: includeSource ? q.quote : '',
      verified: includeSource && q.verified,
      reviewed: q.reviewed,
    })),
  }
}
export function mark(old: RecordItem | undefined, right: boolean): RecordItem {
  const streak = right ? (old?.streak || 0) + 1 : 0
  return {
    tries: (old?.tries || 0) + 1,
    correct: (old?.correct || 0) + Number(right),
    wrong: !right,
    stars: old?.stars || false,
    streak,
    due: Date.now() + [1, 1, 3, 7, 14, 30][Math.min(5, streak)] * 86400000,
  }
}
export function shuffle<T>(a: T[]) {
  const b = [...a]
  for (let i = b.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[b[i], b[j]] = [b[j], b[i]]
  }
  return b
}
