import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { format } from 'node:util'
import { createApp } from '../server.mjs'

const clue = '先想想，显示当前位置和列出目录内容有什么区别？'
const makeResponse = (hint) =>
  Response.json({
    choices: [{ finish_reason: 'stop', message: { content: JSON.stringify({ hint }) } }],
  })

export async function testHints(browser, temp) {
  const token = randomUUID()
  const faults = [],
    sent = [],
    requests = []
  const noSecret = (text, label) => {
    if (text.includes(token)) faults.push('unexpected credential in ' + label)
  }
  let response = () => makeResponse(clue)
  let release
  function hold() {
    response = () =>
      new Promise((resolve) => {
        release = () => resolve(makeResponse('这条迟到的提示必须被忽略。'))
      })
  }
  const app = createApp(async (url, opt) => {
    if (
      url !== 'https://api.deepseek.com/chat/completions' ||
      opt.headers.Authorization !== 'Bearer ' + token ||
      opt.method !== 'POST' ||
      opt.redirect !== 'error'
    )
      faults.push('unexpected destination or authorization')
    noSecret(url, 'URL')
    noSecret(opt.body, 'upstream request body')
    const body = JSON.parse(opt.body)
    if (
      body.messages.length !== 2 ||
      body.messages[0].role !== 'system' ||
      body.messages[1].role !== 'user' ||
      body.max_tokens !== 200 ||
      body.stream ||
      body.model !== 'deepseek-flash'
    )
      faults.push('unexpected hint format')
    sent.push(JSON.parse(body.messages[1].content))
    return response()
  })
  await new Promise((r) => app.listen(0, '127.0.0.1', r))
  const base = 'http://127.0.0.1:' + app.address().port + '/'
  const ctx = await browser.newContext({
    hasTouch: true,
    acceptDownloads: true,
    viewport: { width: 1366, height: 900 },
  })
  const page = await ctx.newPage()
  const originals = new Map()
  for (const method of ['log', 'error', 'warn', 'info', 'debug']) {
    const original = console[method]
    originals.set(method, original)
    console[method] = (...args) => {
      const line = format(...args)
      noSecret(line, 'local service log')
      if (!line.includes(token)) original(...args)
    }
  }
  page.setDefaultTimeout(6000)
  page.on('pageerror', () => faults.push('page script error'))
  page.on('console', (msg) => noSecret(msg.text(), 'console'))
  page.on('request', (req) => {
    noSecret(req.url(), 'browser URL')
    noSecret(req.postData() || '', 'outgoing body')
    if (req.url().startsWith(base + 'api/')) requests.push(req.url().slice(base.length))
  })
  // Even an accidental real network call must fail without leaving the browser.
  await ctx.route(/^https?:\/\//, (route) => {
    if (route.request().url().startsWith(base)) return route.continue()
    faults.push('external request')
    return route.abort()
  })
  const btn = (name) => page.getByRole('button', { name, exact: true }).first()
  const click = (name) => btn(name).click()
  const see = (text) => page.getByText(text, { exact: false }).first().waitFor()
  const ask = () => click('不会？问大肥鱼')
  const confirm = () => click('确认发送')
  const jump = (n) => click('第 ' + n + ' 题')
  const open = () => page.locator('.openBook').first().click()
  const mode = () => page.getByLabel('在本机记住', { exact: true })
  const progress = () => page.evaluate(() => JSON.stringify(localStorage))
  const waitForCalls = async (n) => {
    for (let i = 0; i < 100 && sent.length < n; i++) await page.waitForTimeout(25)
    assert.equal(sent.length, n)
  }
  const checkView = async (width, label) => {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 })
    const avatar = page.locator('.pet-grip svg.whale-avatar')
    const pose = { closed: 'wave', preview: 'read', hint: 'smile' }[label]
    assert.equal(await avatar.getAttribute('data-pose'), pose)
    const valid = await avatar.evaluate(async (el) => {
      const img = new Image()
      img.src = el.querySelector('image').getAttribute('href')
      await img.decode()
      const rect = el.getBoundingClientRect()
      const button = el.closest('button').getBoundingClientRect()
      return (
        img.src.startsWith('data:image/webp;base64,') &&
        img.naturalWidth === img.naturalHeight * 3 &&
        img.naturalHeight >= 200 &&
        rect.width >= 64 &&
        rect.height >= 80 &&
        rect.top >= button.top - 12 &&
        rect.bottom <= button.bottom + 12
      )
    })
    assert.ok(valid, 'whale girl must render from the local bundle inside the button')
    await page.waitForTimeout(80)
    const result = await page.evaluate(() => {
      const box = (s) => document.querySelector(s).getBoundingClientRect()
      const h = box('.whale-help'),
        card = box('.playcard'),
        actions = box('.actions'),
        map = box('.map')
      const elements = document.querySelectorAll('.answer,.actions button,.numbergrid,.map')
      const overlap = Array.from(elements).some((el) => {
        const r = el.getBoundingClientRect()
        return (
          Math.min(r.right, h.right) - Math.max(r.left, h.left) > 1 &&
          Math.min(r.bottom, h.bottom) - Math.max(r.top, h.top) > 1
        )
      })
      return {
        fit: document.documentElement.scrollWidth <= innerWidth + 1,
        overlap,
        position:
          innerWidth > 790
            ? h.left >= card.right && Math.abs(h.top - card.top) < 2 && map.top >= h.bottom
            : h.top >= actions.bottom && h.top - actions.bottom < 35 && h.bottom <= map.top,
        visible: h.width > 0 && h.height > 0,
        animation: document
          .querySelector('.whale-help')
          .getAnimations({ subtree: true })
          .some((a) => a.effect.getTiming().iterations === Infinity),
      }
    })
    assert.deepEqual(
      result,
      { fit: true, overlap: false, position: true, visible: true, animation: false },
      label + ' at ' + width,
    )
    if (process.env.P2Q_SHOTS && [390, 1366].includes(width)) {
      assert.equal(await page.locator('input[type=password], dialog').count(), 0)
      noSecret(await page.locator('body').innerText(), 'visible page')
      assert.equal(faults.length, 0)
      await mkdir(process.env.P2Q_SHOTS, { recursive: true })
      await page.evaluate(() => window.scrollTo(0, 0))
      await page.screenshot({
        path: join(process.env.P2Q_SHOTS, 'whale-' + label + '-' + width + '.png'),
        fullPage: true,
        animations: 'disabled',
      })
    }
  }
  const pet = page.locator('.whale-toggle')
  const grip = page.getByRole('button', { name: '摸摸大肥鱼', exact: true })
  const pose = (value) => page.locator('.whale-avatar[data-pose=' + value + ']').waitFor()
  const centre = async (el) => {
    const r = await el.boundingBox()
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 }
  }
  const at = async (x, y) => {
    const p = await centre(grip)
    assert.ok(
      Math.hypot(p.x - x, p.y - y) < 1.5,
      'pet at ' + JSON.stringify(p) + ', expected ' + x + ',' + y,
    )
  }
  const clear = async () => {
    // Measure actual interactive areas and text independently of the solver.
    await page.waitForTimeout(60)
    const collision = await grip.evaluate((el) => {
      const p = el.getBoundingClientRect()
      if (p.left < 0 || p.right > innerWidth || p.top < 0 || p.bottom > innerHeight) return 'viewport'
      const areas = document.querySelectorAll(
        '.player button:not(.pet-grip), .player select, .player textarea, .practice h1, .stem, .map, .panelnote, #whale-content',
      )
      for (const node of areas) {
        const b = node.getBoundingClientRect()
        if (
          b.width &&
          b.height &&
          p.left < b.right &&
          p.right > b.left &&
          p.top < b.bottom &&
          p.bottom > b.top
        )
          return node.className || node.tagName
      }
      return ''
    })
    assert.equal(collision, '')
  }
  async function dragTo(x, y) {
    const p = await centre(grip)
    await page.mouse.move(p.x, p.y)
    await page.mouse.down()
    await page.mouse.move(x, y, { steps: 6 })
    await page.locator('.carrying .pet-art[data-motion=carry]').waitFor()
    if (x > 66 && x < 1300 && y > 73 && y < 827) await at(x, y)
    await page.mouse.up()
    await page.locator('.pet-art[data-motion=land]').waitFor()
    await clear()
    assert.equal(await pet.getAttribute('aria-expanded'), 'false')
  }
  async function touchPet() {
    // Exercise pointer capture, a cancelled touch, and a tap immediately after a drag.
    const session = await ctx.newCDPSession(page)
    const touch = (type, touchPoints = []) =>
      session.send('Input.dispatchTouchEvent', { type, touchPoints })
    try {
      await page.evaluate(() => window.scrollTo(0, 0))
      await grip.scrollIntoViewIfNeeded()
      const original = await centre(grip)
      const end = { x: 315, y: Math.round(original.y) }
      await touch('touchStart', [original])
      await touch('touchMove', [end])
      await page.locator('.pet-grip.carrying').waitFor()
      await touch('touchCancel')
      await page.locator('.pet-grip:not(.floating)').waitFor()
      await at(original.x, original.y)
      await touch('touchStart', [original])
      await touch('touchMove', [end])
      await touch('touchEnd')
      await clear()
      await at(end.x, end.y)
      await grip.tap()
      await pose('blush')
      assert.equal(await pet.getAttribute('aria-expanded'), 'false')
      // Release on an answer. A touch must neither select it nor hide it.
      const option = await centre(page.locator('.answer').first())
      await touch('touchStart', [await centre(grip)])
      await touch('touchMove', [option])
      await touch('touchEnd')
      await clear()
      assert.equal(await page.locator('.answer[aria-pressed=true]').count(), 0)
      await page.setViewportSize({ width: 320, height: 650 })
      await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight))
      await clear()
      await page.setViewportSize({ width: 390, height: 844 })
      await page.evaluate(() => window.scrollTo(0, 0))
      await clear()
      await click('召回大肥鱼')
      await page.locator('.pet-grip:not(.floating)').waitFor()
      await at(original.x, original.y)
      // The bubble cannot trap keyboard-only users on the left.
      await grip.press('Shift+ArrowRight')
      await grip.press('Shift+ArrowRight')
      await clear()
      assert.ok((await centre(grip)).x > (await centre(pet)).x)
      await grip.press('Home')
      await at(original.x, original.y)
    } finally {
      await session.detach()
    }
  }
  async function checkPet() {
    const prev = await progress()
    const original = await centre(grip)
    await grip.click()
    await pose('blush')
    await page.getByRole('status').filter({ hasText: '脸颊' }).waitFor()
    assert.ok(
      await grip.evaluate((el) =>
        el.getAnimations({ subtree: true }).some((a) => a.effect.getTiming().iterations === 1),
      ),
    )
    await grip.press('Enter')
    await pose('wink')
    await grip.press('Space')
    await pose('cuddle')
    await pose('wave')
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await grip.click()
    await pose('blush')
    assert.equal(await grip.evaluate((el) => el.getAnimations({ subtree: true }).length), 0)
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    assert.equal(await pet.getAttribute('aria-expanded'), 'false')
    await dragTo(730, 788)
    await at(730, 788)
    await dragTo(395, 812)
    await at(395, 812)
    await grip.press('ArrowRight')
    await at(407, 812)
    await grip.press('Shift+ArrowLeft')
    await at(359, 812)
    await jump(2)
    await at(359, 812)
    await jump(1)
    await at(359, 812)
    for (const s of ['.answer', '.actions .primary', '.numbergrid button', '.stem']) {
      const target = await centre(page.locator(s).first())
      await dragTo(target.x, target.y)
    }
    await dragTo(1, 1)
    await grip.press('Home')
    await at(original.x, original.y)
    assert.equal(await page.locator('.pet-return,.panelnote,.answer[aria-pressed=true]').count(), 0)
    await see('1 / 8')
    await checkView(791, 'closed')
    await checkView(390, 'closed')
    await touchPet()
    assert.equal(await progress(), prev)
    assert.equal(requests.length, 0)
    assert.equal(sent.length, 0)
    console.log(
      'PASS · free mouse/touch drag, obstacle avoidance, viewport, cancel, recall, keyboard, cross-question position, 3 reactions, reduced motion, no progress or requests',
    )
  }
  const checkPrivate = async () => {
    const text = await page.evaluate(async () => {
      const banks = await new Promise((resolve, reject) => {
        const r = indexedDB.open('ppt-to-quiz-1')
        r.onsuccess = () => {
          const get = r.result.transaction('banks').objectStore('banks').getAll()
          get.onsuccess = () => {
            resolve(get.result)
            r.result.close()
          }
          get.onerror = () => reject(get.error)
        }
      })
      return {
        db: JSON.stringify(banks),
        history: JSON.stringify(localStorage),
        dom: document.documentElement.outerHTML,
      }
    })
    for (const [label, value] of Object.entries(text)) noSecret(value, label)
    assert.ok(!text.db.includes(clue) && !text.history.includes(clue))
    return text.db
  }
  try {
    await page.goto(base)
    await open()
    await checkView(1366, 'closed')
    await checkPet()
    assert.equal(await page.locator('#whale-content').isVisible(), false)
    assert.equal(await page.locator('.whale-help button:visible').count(), 2)
    assert.equal(requests.length, 0)
    await btn('不会？问大肥鱼').focus()
    await page.keyboard.press('Enter')
    await see('还没有配置 DeepSeek API Key')
    await click('打开 DeepSeek 设置')
    await see('未配置')
    assert.equal(await mode().isChecked(), false)
    await page.locator('#api-key').fill(token)
    await click('本次使用')
    await see('确认发送')
    assert.equal(await page.evaluate(() => sessionStorage.length), 0)
    await click('密钥设置')
    await see('本次 · 刷新后清除')
    assert.equal(await page.locator('#api-key').inputValue(), '')
    await page.reload()
    await see('DeepSeek 设置')
    await click('DeepSeek 设置')
    await see('未配置')
    await page.locator('#api-key').fill(token)
    await mode().check()
    await click('保存并使用')
    await page.reload()
    await click('DeepSeek 已配置')
    await see('本机已配置')
    assert.equal(await page.locator('#api-key').inputValue(), '')
    assert.equal(await page.locator('input[type=password]').count(), 1)
    await click('关闭')
    const isolated = await ctx.newPage()
    try {
      await isolated.goto(base)
      await isolated
        .getByRole('button', { name: 'DeepSeek 设置', exact: true })
        .waitFor({ timeout: 4500 })
    } finally {
      await isolated.close()
    }
    await open()
    await page.locator('.answer').first().click()
    const before = await progress()
    await grip.tap()
    await pose('blush')
    assert.equal(await pet.getAttribute('aria-expanded'), 'false')
    assert.equal(requests.length, 0)
    await ask()
    await see('题干和选项')
    await checkView(1366, 'preview')
    await checkView(390, 'preview')
    assert.equal(requests.length, 0)
    assert.equal(sent.length, 0)
    const q1 = {
      stem: await page.locator('.stem').innerText(),
      options: await page.locator('.answer span:nth-child(2)').allTextContents(),
    }
    assert.equal(await page.locator('.whale-preview p').innerText(), q1.stem)
    assert.deepEqual(await page.locator('.whale-preview li').allTextContents(), q1.options)
    let resolveFirst
    response = () =>
      new Promise((resolve) => {
        resolveFirst = () => resolve(makeResponse(clue))
      })
    await btn('确认发送').evaluate((el) => {
      el.click()
      el.click()
      el.click()
    })
    await waitForCalls(1)
    await page.getByRole('status').filter({ hasText: '正在向 DeepSeek' }).waitFor()
    assert.equal(await page.locator('.whale-toggle').isDisabled(), true)
    assert.equal(await page.locator('.whale-send').count(), 0)
    assert.equal(await page.locator('.whale-avatar').getAttribute('data-pose'), 'read')
    assert.deepEqual(sent[0], q1)
    resolveFirst()
    await see(clue)
    await checkView(1366, 'hint')
    await checkView(390, 'hint')
    await checkView(320, 'hint')
    assert.equal(await progress(), before)
    assert.equal(await page.locator('.answer[aria-pressed=true]').count(), 1)
    assert.equal(await page.locator('.panelnote').count(), 0)
    await click('收起大肥鱼')
    await click('重看大肥鱼提示')
    await see(clue)
    await jump(2)
    await jump(1)
    await click('重看大肥鱼提示')
    await see(clue)
    await jump(2)
    assert.equal(sent.length, 1)
    assert.equal(requests.length, 1)
    console.log(
      'PASS · 1366/390/320 layout, keyboard, opt-in tab reload, exact hint payload, single flight, in-memory replay',
    )

    hold()
    await ask()
    await confirm()
    await waitForCalls(2)
    await jump(3)
    release()
    await page.waitForTimeout(100)
    assert.equal(await page.getByText('迟到的提示', { exact: false }).count(), 0)
    await jump(2)
    await ask()
    await see('确认发送')
    hold()
    await confirm()
    await waitForCalls(3)
    await click('取消请求')
    release()
    await see('已取消')
    await jump(3)
    await ctx.setOffline(true)
    await ask()
    await confirm()
    await see('当前处于离线状态')
    await ctx.setOffline(false)
    assert.equal(sent.length, 3)
    for (const [status, expected] of [
      [401, '密钥无效'],
      [402, '账户余额不足'],
      [429, '请求过于频繁'],
      [504, '请求超时'],
    ]) {
      const n = sent.length
      response = () => new Response('private server detail', { status })
      await confirm()
      await page.getByRole('alert').filter({ hasText: expected }).waitFor()
      await page.waitForTimeout(150)
      assert.equal(sent.length, n + 1)
      assert.equal(await page.getByText('private server detail').count(), 0)
    }
    await jump(4)
    await ask()
    response = () => makeResponse('答案为 C，直接选第三项。')
    await confirm()
    await see('未通过检查')
    assert.equal(await page.getByText('答案为 C', { exact: false }).count(), 0)
    await jump(5)
    await page.locator('textarea').fill('private-scratch-answer')
    await ask()
    await see('仅发送本题题干给')
    response = () => makeResponse('先回想从文件末尾取行的命令。')
    await btn('确认发送').focus()
    await page.keyboard.press('Space')
    await see('先回想从文件末尾取行的命令。')
    assert.deepEqual(sent.at(-1), { stem: await page.locator('.stem').innerText() })
    assert.equal(await page.locator('textarea').inputValue(), 'private-scratch-answer')
    assert.equal(await progress(), before)
    const n = sent.length
    assert.equal(n, 9)
    await click('模拟考试')
    page.once('dialog', (d) => d.accept())
    await click('开始计时')
    await page.locator('.timer').waitFor()
    assert.equal(await page.locator('.whale-help').count(), 0)
    await jump(2)
    assert.equal(sent.length, n)
    assert.equal(requests.length, n)
    page.once('dialog', (d) => d.accept())
    await click('返回题库')
    await click('我的题库')
    console.log(
      'PASS · stale response, cancel, offline, 401/402/429/504, rejected answer, fill-in privacy, exam exclusion',
    )

    const file = join(temp, 'shared-example.html')
    for (const [ext, index] of [
      ['html', 0],
      ['json', 1],
    ]) {
      await click('导出')
      const [d] = await Promise.all([
        page.waitForEvent('download'),
        page.locator('.download').nth(index).click(),
      ])
      const dest = ext === 'html' ? file : join(temp, 'editable.json')
      await d.saveAs(dest)
      const body = await readFile(dest, 'utf8')
      noSecret(body, ext)
      assert.ok(!body.includes(clue) && !body.includes('private-scratch-answer'))
      assert.doesNotMatch(
        body,
        /大肥鱼|鲸鱼娘|whale-avatar|whale-play|pet-grip|data:image\/webp|api\.deepseek\.com|p2q:deepseek|whale-toggle|sessionStorage/,
      )
      if (ext === 'html') assert.match(body, /connect-src 'none'/)
    }
    await page.locator('input[type=file]').last().setInputFiles(file)
    await see('共 8 题')
    const db = await checkPrivate()
    assert.ok(JSON.parse(db).length > 0)
    await click('开始练习')
    await ask()
    await see('确认发送')
    await click('返回题库')
    await click('DeepSeek 已配置')
    await click('清除已保存 Key')
    await page.reload()
    await see('DeepSeek 设置')
    assert.equal(await page.evaluate(() => sessionStorage.length), 0)
    await open()
    await ask()
    await see('还没有配置 DeepSeek API Key')
    await checkPrivate()
    assert.equal(requests.length, n)
    await ctx.setOffline(true)
    await page.goto(pathToFileURL(file).href)
    await page.locator('.answer').first().waitFor()
    assert.equal(await page.locator('.whale-help').count(), 0)
    await page.locator('.answer').first().click()
    await click('提交答案')
    await see('再看一遍')
    await page.reload()
    await page.getByLabel('练习范围').selectOption('错题')
    await see('1 / 1')
    await page.locator('.answer').nth(1).click()
    await click('提交答案')
    await see('回答正确')
    await click('查看结果')
    await see('100%')
    await click('模拟考试')
    await click('开始计时')
    page.once('dialog', (d) => d.accept())
    await click('交卷')
    await see('练习完成')
    assert.equal(requests.length, n)
    // A file-based workbench calls the fixed API origin. Fulfil entirely
    // inside Playwright and keep every other external destination blocked.
    await ctx.setOffline(false)
    let direct = 0
    await page.route('https://api.deepseek.com/chat/completions', async (route) => {
      const r = route.request()
      if (r.method() !== 'POST' || r.headers().authorization !== 'Bearer ' + token)
        faults.push('unexpected direct request')
      const body = r.postDataJSON()
      assert.deepEqual(JSON.parse(body.messages[1].content), q1)
      direct++
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        headers: { 'access-control-allow-origin': '*' },
        body: await makeResponse(clue).text(),
      })
    })
    await page.goto(pathToFileURL(join(process.cwd(), 'dist/index.html')).href)
    await open()
    await ask()
    await click('打开 DeepSeek 设置')
    await page.locator('#api-key').fill(token)
    await click('本次使用')
    assert.equal(direct, 0)
    await confirm()
    await see(clue)
    assert.equal(direct, 1)
    await click('返回题库')
    await open()
    await click('重看大肥鱼提示')
    await see(clue)
    assert.equal(direct, 1)
    assert.deepEqual(faults, [])
    console.log(
      'PASS · separate tab, clear and reload, key-free DB, JSON/HTML, URLs and logs, offline wrong-answer recovery and submission, mock file-mode request',
    )
  } finally {
    for (const [method, original] of originals) console[method] = original
    release?.()
    await ctx.close()
    app.closeAllConnections()
    await new Promise((r) => app.close(r))
  }
}
