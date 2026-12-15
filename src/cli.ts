import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { basename } from 'node:path'
import { parseArgs } from 'node:util'
import { DOMParser } from '@xmldom/xmldom'
import { makePages, parseSlides } from './slides'
import { defaults } from './deepseek'
import { begin, step, remaining } from './agent'
import { exportBank } from './bank'

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      count: { type: 'string', default: '10' },
      pages: { type: 'string' },
      out: { type: 'string' },
      review: { type: 'boolean' },
      send: { type: 'boolean' },
      help: { type: 'boolean' },
    },
  })
  if (values.help || positionals.length !== 1) {
    console.log(
      'node dist/cli.cjs lesson.pptx [--pages 2-6,9] [--count 10] [--review] [--send --out questions.json]\n默认仅在本机预览，显式指定 --send 后才使用环境变量 DEEPSEEK_API_KEY。',
    )
    return
  }
  Object.assign(globalThis, { DOMParser })
  const path = positionals[0],
    title = basename(path).replace(/\.pptx?$/i, '')
  const pages = makePages(parseSlides(readFileSync(path)), title)
  if (values.pages !== undefined) {
    const sel = new Set<number>()
    for (const part of values.pages.split(',')) {
      const [n, m = n] = part.split('-').map(Number)
      if (!/^\d+(-\d+)?$/.test(part) || n < 1 || m > pages.length || n > m) throw Error('页码范围有误。')
      for (let i = n; i <= m; i++) sel.add(i)
    }
    for (const p of pages) p.selected = p.selected && sel.has(p.page)
  }
  const cfg = { ...defaults, count: Number(values.count) }
  let job = begin(pages, cfg, !!values.review)
  if (!values.send) {
    console.log(
      JSON.stringify(
        {
          requests: remaining(job),
          count: cfg.count,
          pages: pages.filter((p) => p.selected).map(({ page, text }) => ({ page, text })),
        },
        null,
        2,
      ),
    )
    return
  }
  const key = process.env.DEEPSEEK_API_KEY?.trim(),
    output = values.out
  if (!key || !output || !output.endsWith('.json') || existsSync(output))
    throw Error('请设置 DEEPSEEK_API_KEY，并指定新的 .json 输出路径。')
  let first = true
  while (job.todo.length) {
    job = await step(job, cfg, key, new AbortController().signal)
    const bank = { id: job.bankId, title, modified: Date.now(), questions: job.qs }
    const file = { ...exportBank(bank, true), questions: job.qs }
    writeFileSync(output, JSON.stringify(file, null, 2), { flag: first ? 'wx' : 'w', mode: 0o600 })
    first = false
    console.log('已保存 ' + job.qs.length + ' 题。剩余请求 ' + remaining(job) + ' 次。')
  }
}
main().catch((e) => {
  console.error(e.message)
  process.exitCode = 1
})
