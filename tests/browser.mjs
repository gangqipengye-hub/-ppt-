import { chromium } from 'playwright'
import { randomUUID } from 'node:crypto'
import { testHints } from './hints.mjs'
import { createApp } from '../server.mjs'
import assert from 'node:assert/strict'
import { readFile, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
const temp = await mkdtemp(join(tmpdir(), 'p2q-check-'))
const fakeKey = randomUUID()
let draftCalls = 0,
  reviewCalls = 0
const faults = [],
  calls = []
const server = createApp(async (url, opt) => {
  calls.push(url)
  assert.ok(opt.headers.Authorization === 'Bearer ' + fakeKey)
  if (url.endsWith('/models')) return Response.json({ data: [{ id: 'deepseek-flash' }] })
  const data = JSON.parse(opt.body),
    spec = JSON.parse(data.messages[1].content)
  assert.ok(!opt.body.includes(fakeKey))
  assert.doesNotMatch(opt.body, /excluded-content|local-title/)
  const pageId = spec.pages[0].id,
    quote = spec.pages[0].text.slice(0, 8)
  assert.ok(spec.pages.every((p) => p.id === 1 || p.id === 3))
  let content
  if (spec.questions) {
    reviewCalls++
    if (reviewCalls === 1) return new Response('rate limit', { status: 429 })
    content = {
      reviews: spec.questions.map((q, i) => ({
        index: i + 1,
        verdict: i ? 'ok' : 'flag',
        reason: i ? '' : '请确认答案。',
      })),
    }
  } else {
    draftCalls++
    content = {
      questions: Array.from({ length: spec.count }, (_, i) => ({
        pageId,
        quote,
        type: 'single',
        options: ['查看路径', '创建目录', '列出文件', '移动文件'],
        answer: 'A',
        stem: '第 ' + draftCalls + ' 批测试题 ' + i + '，pwd 的功能是什么？',
        explanation: '显示目录。 </script><img src=x onerror=alert(1)>',
      })),
    }
  }
  return Response.json({
    choices: [{ message: { content: JSON.stringify(content) }, finish_reason: 'stop' }],
    usage: { total_tokens: 567 },
  })
})
await new Promise((r) => server.listen(0, '127.0.0.1', r))
const local = 'http://127.0.0.1:' + server.address().port + '/'
const browser = await chromium.launch({
  executablePath: process.env.BROWSER_PATH || undefined,
  headless: true,
})
try {
  const ctx = await browser.newContext({ acceptDownloads: true })
  const page = await ctx.newPage()
  page.setDefaultTimeout(5000)
  page.on('pageerror', (e) => {
    console.error(e)
    faults.push(e.message)
  })
  page.on('console', (m) => {
    if (m.text().includes(fakeKey)) faults.push('key leaked')
  })
  page.on('request', (req) => {
    if (/^https:/.test(req.url())) faults.push('unexpected external request')
  })
  const hit = (name) => page.getByRole('button', { name, exact: true }).first().click()
  const see = (s) => page.getByText(s, { exact: false }).first().waitFor()
  async function width(w) {
    await page.setViewportSize({ width: w, height: 844 })
    await page.waitForTimeout(100)
    assert.ok(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
      'overflow at ' + w,
    )
  }
  await page.goto(local)
  for (const w of [320, 390, 768, 1366]) await width(w)
  await hit('粘贴文字')
  await page
    .locator('dialog textarea')
    .fill('pwd 可显示当前目录。\n---\nexcluded-content\n---\n查看当前路径可使用 pwd。')
  await hit('选择出题范围')
  await width(390)
  await page.getByLabel('指定页码').fill('1,3')
  await hit('按页选取')
  await see('已选 2 页')
  await page.getByLabel('题库名称').fill('local-title')
  await page.getByLabel('题数', { exact: true }).fill('10')
  await page.getByLabel('让 DeepSeek 再审一遍').check()
  await hit('预览发送内容')
  await see('预计 4 次请求')
  assert.equal(calls.length, 0)
  assert.doesNotMatch(await page.locator('dialog').innerText(), /excluded-content/)
  await hit('填写 DeepSeek 密钥')
  await page.locator('#api-key').fill(fakeKey)
  await hit('测试连接')
  await see('成功获取模型列表')
  await hit('本次使用')
  await hit('确认生成')
  await see('生成已暂停')
  await see('请求过于频繁')
  assert.equal(draftCalls, 1)
  assert.equal(reviewCalls, 1)
  await hit('重试剩余批次')
  await see('预计 3 次请求')
  await hit('确认生成')
  await see('共 10 题')
  assert.equal(draftCalls, 2)
  assert.equal(reviewCalls, 3)
  await width(390)
  await width(1280)
  assert.equal(await page.locator('.question').count(), 10)
  assert.equal(await page.locator('.question .notice.warn').count(), 2)
  assert.equal(await page.locator('img').count(), 0)
  await hit('编辑')
  await page.locator('dialog textarea').first().fill('更新后的第一道题')
  await hit('保存并标记已校对')
  await see('更新后的第一道题')
  const html = join(temp, 'quiz.html')
  await hit('导出题库')
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.locator('.download').first().click(),
  ])
  await download.saveAs(html)
  const source = await readFile(html, 'utf8')
  assert.ok(!source.includes(fakeKey))
  assert.doesNotMatch(source, /excluded-content|api\.deepseek\.com|<img src=x/)
  assert.match(source, /更新后的第一道题/)
  assert.equal(await page.evaluate((k) => JSON.stringify(localStorage).includes(k), fakeKey), false)
  const stored = await page.evaluate(
    () =>
      new Promise((resolve) => {
        const r = indexedDB.open('ppt-to-quiz-1')
        r.onsuccess = () => {
          const get = r.result.transaction('banks').objectStore('banks').getAll()
          get.onsuccess = () => resolve(JSON.stringify(get.result))
        }
      }),
  )
  assert.ok(!stored.includes(fakeKey))
  assert.doesNotMatch(stored, /excluded-content/)
  await page.reload()
  await see('DeepSeek 设置')
  await see('local-title')
  await page.locator('input[type=file]').last().setInputFiles(html)
  await see('共 10 题')
  await ctx.setOffline(true)
  await page.goto(pathToFileURL(html).href)
  await see('更新后的第一道题')
  await width(375)
  await page.locator('.answer').nth(1).click()
  await hit('提交答案')
  await see('再看一遍')
  await page.getByLabel('练习范围').selectOption('错题')
  await page.locator('.answer').first().click()
  await hit('提交答案')
  await see('回答正确')
  await hit('查看结果')
  await see('100%')
  await hit('模拟考试')
  await hit('开始计时')
  await page.locator('.answer').first().click()
  page.once('dialog', (d) => d.accept())
  await hit('交卷')
  await see('练习完成')
  await see('需复习 9 题')
  console.log('PASS · offline export, grading, retry, masking, exam, mobile, persistence')
  await ctx.setOffline(false)
  await page.goto(pathToFileURL(join(process.cwd(), 'dist/index.html')).href)
  await see('Linux 基础命令')
  await page.locator('.openBook').first().click()
  await page.locator('.answer').nth(1).click()
  await hit('提交答案')
  await see('回答正确')
  await hit('下一题')
  await page.locator('.answer').nth(0).click()
  await page.locator('.answer').nth(2).click()
  await hit('提交答案')
  await see('回答正确')
  await page.getByLabel('第 5 题', { exact: true }).click()
  await page.locator('textarea').fill('tail')
  await hit('提交答案')
  await see('回答正确')
  await page.getByLabel('第 7 题', { exact: true }).click()
  await hit('对照答案')
  await hit('答对了')
  await see('回答正确')
  await hit('返回题库')
  await page.locator('input[type=file]').first().setInputFiles('examples/linux.pptx')
  await see('已选 5 页')
  console.log('PASS · bundled PPTX, single/multiple/blank/self-assessment')
  if (process.env.LOCAL_COURSE) {
    const root = process.env.LOCAL_COURSE
    await hit('返回工作台')
    const files = Array.from({ length: 8 }, (_, n) => join(root, 'lesson' + (n + 1) + '.pptx'))
    await page.locator('input[type=file]').first().setInputFiles(files)
    await page.getByText('已选 353 页').waitFor({ timeout: 25000 })
    assert.equal(await page.locator('.pageLine').count(), 355)
    await hit('返回工作台')
    await page.locator('input[type=file]').first().setInputFiles(join(root, 'legacy/lesson3.ppt'))
    await see('已选 51 页')
    await hit('返回工作台')
    await page.locator('input[type=file]').last().setInputFiles(join(root, 'Linux八章刷题.html'))
    await see('共 153 题')
    console.log('PASS · real course 355 slides, 353 selected, legacy PPT 51 slides and 153-question HTML')
  }
  assert.deepEqual(faults, [])
  await testHints(browser, temp)
  console.log('No page errors or external network requests')
} finally {
  await browser.close()
  server.close()
  await rm(temp, { recursive: true, force: true })
}
