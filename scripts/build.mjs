import { build } from 'esbuild'
import { writeFile, mkdir, readFile } from 'node:fs/promises'
await mkdir('dist', { recursive: true })
const css = (await build({ entryPoints: ['src/style.css'], minify: true, write: false })).outputFiles[0]
  .text
const workbenchCSS = (await build({ entryPoints: ['src/whale.css'], minify: true, write: false }))
  .outputFiles[0].text
const bundle = async (name, define = {}) =>
  (
    await build({
      entryPoints: ['src/' + name + '.tsx'],
      bundle: true,
      platform: 'browser',
      loader: { '.webp': 'dataurl' },
      target: 'es2022',
      jsx: 'automatic',
      jsxImportSource: 'preact',
      minify: true,
      write: false,
      define,
      legalComments: 'none',
    })
  ).outputFiles[0].text
const html = (js, offline) =>
  '<!DOCTYPE html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="author" content="朋也tomoya"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="referrer" content="no-referrer"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'unsafe-inline\'; style-src \'unsafe-inline\'; connect-src ' +
  (offline ? "\'none\'" : "\'self\' https://api.deepseek.com") +
  "; img-src data:; base-uri 'none'; form-action 'none'\"><title>把ppt变为题库</title><style>" +
  css +
  (offline ? '' : workbenchCSS) +
  '</style></head><body><div id="root"></div><noscript>请使用启用 JavaScript 的浏览器打开本文件。</noscript>' +
  (offline ? '<script id="quiz-data" type="application/json"><!--BANK_DATA--></script>' : '') +
  '<script>' +
  js.replace(/<\/script/gi, '<\\/script') +
  '</script></body></html>'
const offline = html(await bundle('standalone'), true)
const ownLicense = await readFile('LICENSE', 'utf8')
const notices = []
for (const pkg of ['preact', 'lucide-preact', 'fflate', 'cfb', 'adler-32', 'crc-32', '@xmldom/xmldom']) {
  const folder = 'node_modules/' + pkg + '/'
  const version = JSON.parse(await readFile(folder + 'package.json')).version
  let content = ''
  for (const file of ['LICENSE', 'LICENSE.md', 'LICENSE.txt', 'LICENSE-MIT'])
    try {
      content = await readFile(folder + file, 'utf8')
      break
    } catch {}
  if (!content) throw Error('License missing for ' + pkg)
  notices.push(pkg + ' ' + version + '\n' + content)
}
const credits = notices.join('\n\n')
const embed = (page, licenses) =>
  page.replace(
    /<\/body>(?=<\/html>$)/,
    () =>
      '<script type="text/plain" id="third-party-notices">' +
      licenses.replace(/</g, '&lt;') +
      '</script></body>',
  )
await writeFile('THIRD_PARTY_NOTICES.txt', credits)
const offlineWithCredits = embed(offline, [ownLicense, ...notices.slice(0, 2)].join('\n'))
await writeFile(
  'dist/index.html',
  embed(
    html(await bundle('app', { OFFLINE_HTML: JSON.stringify(offlineWithCredits) }), false),
    ownLicense + '\n' + credits,
  ),
)
console.log('Built dist/index.html')
await build({
  entryPoints: ['src/cli.ts'],
  outfile: 'dist/cli.cjs',
  banner: { js: '/*!\n' + ownLicense + '\nSee THIRD_PARTY_NOTICES.txt for bundled dependencies.\n*/' },
  bundle: true,
  minify: true,
  platform: 'node',
  format: 'cjs',
  target: 'node20',
  legalComments: 'none',
})
