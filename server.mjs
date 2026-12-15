import http from 'node:http'
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { spawn } from 'node:child_process'
const page = readFileSync(new URL('./dist/index.html', import.meta.url))
const home = 'https://api.deepseek.com'
export function createApp(upstream = fetch) {
  return http.createServer(async (req, res) => {
    const host = '127.0.0.1:' + req.socket.localPort
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('Referrer-Policy', 'no-referrer')
    res.setHeader('X-Frame-Options', 'DENY')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin')
    const end = (code, payload = '{}', type = 'application/json') => {
      if (res.destroyed || res.writableEnded) return
      res.writeHead(code, { 'Content-Type': type + '; charset=utf-8' })
      res.end(payload)
    }
    if (req.headers.host !== host) return end(403)
    if (req.method === 'GET' && req.url === '/') return end(200, page, 'text/html')
    const generate = req.url === '/api/chat/completions' && req.method === 'POST'
    if (!generate && !(req.url === '/api/models' && req.method === 'GET')) return end(404)
    if (
      (req.headers.origin && req.headers.origin !== 'http://' + host) ||
      (generate && !req.headers.origin) ||
      (req.headers['sec-fetch-site'] && req.headers['sec-fetch-site'] !== 'same-origin')
    )
      return end(403)
    const auth = req.headers.authorization || ''
    if (!/^Bearer [!-~]{1,512}$/.test(auth)) return end(401)
    const abort = new AbortController(),
      timer = setTimeout(() => abort.abort(), 155000)
    res.once('close', () => abort.abort())
    try {
      let body
      if (generate) {
        if (!req.headers['content-type']?.startsWith('application/json')) return end(400)
        let len = 0,
          chunks = []
        for await (const chunk of req) {
          len += chunk.length
          if (len > 500000) return end(413)
          chunks.push(chunk)
        }
        try {
          body = JSON.parse(Buffer.concat(chunks).toString())
        } catch {
          return end(400)
        }
        if (
          !['deepseek-flash', 'deepseek-v4-pro'].includes(body?.model) ||
          !Number.isInteger(body.max_tokens) ||
          body.max_tokens > 8000 ||
          body.max_tokens < 1 ||
          !Array.isArray(body.messages) ||
          body.messages.length !== 2 ||
          body.messages.some((m, i) => m?.role !== ['system', 'user'][i] || typeof m.content !== 'string')
        )
          return end(400)
        body = JSON.stringify({
          model: body.model,
          messages: body.messages.map(({ role, content }) => ({ role, content })),
          max_tokens: body.max_tokens,
          response_format: { type: 'json_object' },
          thinking: { type: 'disabled' },
          stream: false,
        })
      }
      const remote = await upstream(home + (generate ? '/chat/completions' : '/models'), {
        method: req.method,
        headers: { Authorization: auth, 'Content-Type': 'application/json' },
        body,
        signal: abort.signal,
        redirect: 'error',
      })
      if (!remote.ok) {
        await remote.body?.cancel()
        return end(remote.status)
      }
      const response = await remote.json()
      return end(
        200,
        JSON.stringify(
          generate ? { choices: response.choices, usage: response.usage } : { data: response.data },
        ),
      )
    } catch {
      return end(abort.signal.aborted ? 504 : 502)
    } finally {
      clearTimeout(timer)
    }
  })
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const app = createApp()
  app.on('error', (e) => {
    console.error(
      e.code === 'EADDRINUSE'
        ? '端口已被占用，请打开已有窗口或更改 PORT 环境变量。'
        : '本机服务未能启动。',
    )
    process.exitCode = 1
  })
  app.listen(Number(process.env.PORT || 32186), '127.0.0.1', () => {
    const url = 'http://127.0.0.1:' + app.address().port + '/'
    console.log('把ppt变为题库   ' + url + '\n按 Ctrl+C 退出。')
    if (process.argv.includes('--open')) {
      const [cmd, ...args] =
        process.platform === 'win32'
          ? ['rundll32', 'url.dll,FileProtocolHandler', url]
          : [process.platform === 'darwin' ? 'open' : 'xdg-open', url]
      const child = spawn(cmd, args, { stdio: 'ignore', detached: true })
      child.on('error', () => console.log('请在本机浏览器访问以上地址。'))
      child.unref()
    }
  })
}
