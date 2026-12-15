import test from 'node:test'
import assert from 'node:assert/strict'
import { build } from 'esbuild'
import { DOMParser } from '@xmldom/xmldom'
import { zipSync, strToU8 } from 'fflate'
import { createRequire } from 'node:module'
import { createApp } from '../server.mjs'
import { readFile } from 'node:fs/promises'
const require = createRequire(import.meta.url)
globalThis.DOMParser = DOMParser
const result = await build({
  stdin: {
    contents:
      "export * from './src/agent';export * from './src/bank';export * from './src/slides';export * from './src/deepseek';export * from './src/samples'",
    resolveDir: process.cwd(),
    loader: 'ts',
  },
  platform: 'node',
  bundle: true,
  format: 'cjs',
  write: false,
})
const m = { exports: {} }
new Function('module', 'exports', 'require', result.outputFiles[0].text)(m, m.exports, require)
const {
  parseSlides,
  makePages,
  samplePages,
  plan,
  defaults,
  requestBody,
  decode,
  exportBank,
  importBank,
  readQuestion,
  issue,
  examples,
  mark,
} = m.exports
const xml = (s, hidden = false) =>
  strToU8(
    '<p:sld xmlns:p="p" xmlns:a="urn:drawingml" show="' +
      Number(!hidden) +
      '"><p:sp><a:p><a:r><a:t>' +
      s +
      '</a:t></a:r></a:p></p:sp></p:sld>',
  )
const bytes = zipSync({
  'ppt/presentation.xml': strToU8(
    '<p:presentation xmlns:p="p" xmlns:r="a/relationships"><p:sldIdLst><p:sldId r:id="s2"/><p:sldId r:id="s1"/><p:sldId r:id="s3"/></p:sldIdLst></p:presentation>',
  ),
  'ppt/_rels/presentation.xml.rels': strToU8(
    '<Relationships>' +
      [1, 2, 3]
        .map((i) => '<Relationship Type="p/slide" Id="s' + i + '" Target="slides/slide' + i + '.xml"/>')
        .join('') +
      '</Relationships>',
  ),
  'ppt/slides/slide1.xml': xml('隐藏内容', true),
  'ppt/slides/slide2.xml': xml('A &amp; B'),
  'ppt/slides/slide3.xml': xml(''),
  'ppt/notesSlides/notesSlide1.xml': xml('不提取备注'),
})
test('presentation order, hidden slides, no notes, empty page', () => {
  const a = makePages(parseSlides(bytes), 'local-file-name')
  assert.deepEqual(
    a.map((s) => s.text),
    ['A & B', '隐藏内容', ''],
  )
  assert.deepEqual(
    a.map((s) => s.selected),
    [true, false, false],
  )
  const req = requestBody(plan(a, defaults)[0], defaults)
  assert.equal(req.model, 'deepseek-flash')
  assert.equal(req.response_format.type, 'json_object')
  assert.doesNotMatch(JSON.stringify(req), /local-file-name|隐藏内容|不提取备注/)
})
test('corrupt and incomplete files fail closed', () => {
  assert.throws(() => parseSlides(new Uint8Array([1, 2, 3])))
  assert.throws(() => parseSlides(zipSync({ fake: strToU8('not a ppt') })))
})
test('all selected pages covered and quantity bounded with long inputs', () => {
  const pages = makePages(
    Array.from({ length: 355 }, (_, i) => ({ page: i + 1, text: '文'.repeat(160), hidden: i === 42 })),
    't',
  )
  const tasks = plan(pages, { ...defaults, count: 24 })
  assert.equal(
    tasks.reduce((n, t) => n + t.count, 0),
    24,
  )
  assert.equal(new Set(tasks.flatMap((t) => t.pages.map((p) => p.id))).size, 354)
  assert.ok(tasks.every((t) => t.count <= 8 && t.count >= 1))
  assert.throws(() => plan(pages, { ...defaults, count: 1 }))
  assert.throws(() => plan([], { ...defaults, count: 2 }))
  assert.throws(() => plan(pages, { ...defaults, types: [] }))
})
test('JSON evidence, bad reference, duplicates and invalid answers', () => {
  const b = { pages: samplePages(), count: 5 }
  const q = { ...examples[0].questions[0], pageId: 1, quote: 'pwd 输出当前工作目录' }
  const qs = [
    q,
    q,
    { ...q, stem: '不匹配', quote: '来源中没有这个短语' },
    { ...q, stem: '无效页码', pageId: 900 },
    { ...q, stem: '越界', answer: 'F' },
  ]
  const payload = { choices: [{ message: { content: JSON.stringify({ questions: qs }) } }] }
  const a = decode(payload, b, defaults)
  assert.equal(a.length, 2)
  assert.equal(a[0].verified, true)
  assert.equal(a[1].verified, false)
  assert.equal(a[0].reviewed, false)
  assert.throws(() => decode({ choices: [{ message: { content: '  ' } }] }, b, defaults))
  assert.throws(() => decode({ choices: [{ finish_reason: 'length' }] }, b, defaults))
  assert.throws(() => decode({ choices: [{ message: { content: 'invalid' } }] }, b, defaults))
})
test('judge, multiple answers, empty answers and repeated options', () => {
  const q = examples[0].questions[1]
  assert.equal(readQuestion({ ...q, answer: 'C、A' }).answer, 'AC')
  assert.equal(readQuestion({ ...q, type: 'judge', answer: false }).answer, 'B')
  assert.throws(() => readQuestion({ ...q, answer: '' }))
  assert.throws(() => readQuestion({ ...q, options: ['x', 'x'] }))
  assert.equal(issue(examples[0].questions[4]), '')
})
test('roundtrip and private field allowlist', () => {
  const b = {
    ...examples[0],
    apiKey: 'not-real',
    courseText: 'private',
    questions: examples[0].questions.map((q) => ({ ...q, raw: 'private' })),
  }
  const exported = JSON.stringify(exportBank(b, false))
  assert.doesNotMatch(exported, /not-real|private|示例 · 第/)
  const copy = importBank(exported)
  assert.equal(copy.questions.length, 8)
  assert.notEqual(copy.questions[0].id, b.questions[0].id)
  const old = importBank(
    '<script type="application/json" id="bank">' +
      JSON.stringify({
        questions: [{ type: 'S', answers: [1], prompt: '题目', options: ['甲', '乙'] }],
      }) +
      '</script>',
  )
  assert.equal(old.questions[0].answer, 'B')
  assert.throws(() => importBank('<script>alert(1)</script>'))
})
test('wrong question recovery', () => {
  const a = mark(undefined, false)
  assert.ok(a.wrong)
  const b = mark(a, true)
  assert.ok(!b.wrong)
  assert.equal(b.tries, 2)
  assert.ok(mark(b, true).due >= b.due + 86400000)
})
test('local relay accepts only matching origin, valid input and fixed routes', async () => {
  const calls = []
  const s = createApp(async (url, opt) => {
    calls.push([url, opt])
    return Response.json({ choices: [] })
  })
  await new Promise((r) => s.listen(0, '127.0.0.1', r))
  try {
    const base = 'http://127.0.0.1:' + s.address().port
    const request = (
      path,
      origin = base,
      body = requestBody(plan(samplePages(), defaults)[0], defaults),
    ) =>
      fetch(base + path, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: origin,
          Authorization: 'Bearer demo-test',
        },
        body: JSON.stringify(body),
      })
    assert.equal((await request('/api/chat/completions', 'https://elsewhere.test')).status, 403)
    assert.equal((await request('/api/new')).status, 404)
    assert.equal((await request('/api/chat/completions', base, {})).status, 400)
    const valid = await request('/api/chat/completions')
    assert.equal(valid.status, 200)
    assert.equal(calls.length, 1)
    assert.equal(calls[0][0], 'https://api.deepseek.com/chat/completions')
    assert.equal(calls[0][1].redirect, 'error')
    assert.doesNotMatch(await valid.text(), /demo-test/)
  } finally {
    s.close()
  }
})
test('whitespace in command choices is meaningful', () => {
  const q = { ...examples[0].questions[0], options: ['path = "$(pwd)"', 'path="$(pwd)"'] }
  assert.equal(issue(q), '')
})
test('review cannot silently approve an unsupported quote', () => {
  const { reviewed } = m.exports
  const draft = [{ ...examples[0].questions[0], verified: false, reviewed: false }]
  const [q] = reviewed(draft, {
    choices: [{ message: { content: '{"reviews":[{"index":1,"verdict":"ok"}]}' } }],
  })
  assert.ok(q.flagged)
  assert.equal(q.reviewed, false)
})
test('no paid automatic retry and resumable review stage', async () => {
  const { begin, remaining, step } = m.exports
  const c = { ...defaults, count: 1 },
    s = new AbortController().signal
  const job = begin(samplePages(), c, true)
  const response = (content) => async () => ({
    choices: [{ message: { content: JSON.stringify(content) } }],
  })
  const output = await step(
    job,
    c,
    'test',
    s,
    false,
    response({ questions: [{ ...examples[0].questions[0], pageId: 1 }] }),
  )
  assert.equal(remaining(output), 1)
  let calls = 0
  await assert.rejects(
    step(output, c, 'test', s, false, async () => {
      calls++
      throw Error('blocked')
    }),
  )
  assert.equal(calls, 1)
  assert.equal(remaining(output), 1)
  const fin = await step(
    output,
    c,
    'test',
    s,
    false,
    response({ reviews: [{ index: 1, verdict: 'flag', reason: '需要复核' }] }),
  )
  assert.equal(remaining(fin), 0)
  assert.ok(fin.qs[0].flagged)
  assert.equal(fin.qs[0].audit, '需要复核')
})
