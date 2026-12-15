import { unzipSync, strFromU8 } from 'fflate'
import * as CFB from 'cfb'

export type Slide = { page: number; text: string; hidden: boolean }
export type Page = Slide & { doc: string; id: number; selected: boolean }
const tidy = (s: string) =>
  s
    .replace(/\r\n?|\v/g, '\n')
    .replace(/[\x00-\x08\x0c\x0e-\x1f]/g, '')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .join('\n')
const fail = (msg: string): never => {
  throw new Error(msg)
}
const elems = (n: Element | Document, tag: string) => Array.from(n.getElementsByTagNameNS('*', tag))

// Follow presentation relationships, not numeric filenames. Notes and masters are excluded.
function pptx(bytes: Uint8Array): Slide[] {
  let size = 0
  const parts = unzipSync(bytes, {
    filter: (f) => {
      if (!/^ppt\/(presentation\.xml|_rels\/presentation\.xml\.rels|slides\/[^/]+\.xml)$/i.test(f.name))
        return false
      size += f.originalSize
      if (f.originalSize > 8e6 || size > 64e6) fail('课件中的文字层过大，请分章导入。')
      return true
    },
  })
  function xml(name: string) {
    const bin = parts[name]
    if (!bin) fail('课件缺少页面或目录，请用 PowerPoint 另存为标准 PPTX 后重试。')
    const text =
      bin[0] === 255 && bin[1] === 254 ? new TextDecoder('utf-16le').decode(bin) : strFromU8(bin)
    if (/<!DOCTYPE|<!ENTITY/i.test(text)) fail('此课件含有不支持的 XML 声明。')
    const d = new DOMParser().parseFromString(text, 'application/xml')
    if (elems(d, 'parsererror').length) fail('无法读取此课件的 XML。')
    return d
  }
  const rels = new Map<string, string>()
  for (const r of elems(xml('ppt/_rels/presentation.xml.rels'), 'Relationship')) {
    if (!r.getAttribute('Type')?.endsWith('/slide') || r.getAttribute('TargetMode') === 'External')
      continue
    const path = (r.getAttribute('Target') || '').replace(/^\/ppt\/|^\.\//, '')
    if (/^slides\/[^/]+\.xml$/i.test(path)) rels.set(r.getAttribute('Id')!, 'ppt/' + path)
  }
  const ids = elems(xml('ppt/presentation.xml'), 'sldIdLst')[0]
  if (!ids) fail('课件中没有幻灯片。')
  const ordered = elems(ids, 'sldId')
  if (ordered.length > 1500) fail('单份课件请控制在 1500 页以内。')
  return ordered.map((id, i) => {
    const rid = Array.from(id.attributes).find(
      (a) => a.localName === 'id' && a.namespaceURI?.endsWith('/relationships'),
    )?.value
    const path = rels.get(rid || '') || fail('未能定位第 ' + (i + 1) + ' 页，请重新保存课件。')
    const doc = xml(path)
    const text = elems(doc, 'p')
      .filter((p) => p.namespaceURI?.includes('drawingml'))
      .map((p) => {
        for (
          let node: Element | null = p;
          node;
          node = node.parentNode?.nodeType === 1 ? (node.parentNode as Element) : null
        ) {
          if (node.localName === 'Fallback') return ''
          if (node.localName === 'sp') {
            const ph = elems(node, 'ph')[0]?.getAttribute('type')
            if (ph && ['sldNum', 'ftr', 'dt', 'hdr'].includes(ph)) return ''
            if (['1', 'true'].includes(elems(node, 'cNvPr')[0]?.getAttribute('hidden') || '')) return ''
            break
          }
        }
        return elems(p, '*')
          .filter((t) => t.localName === 't' || t.localName === 'br')
          .map((t) => (t.localName === 'br' ? '\n' : t.textContent || ''))
          .join('')
      })
      .join('\n')
    return {
      page: i + 1,
      text: tidy(text),
      hidden: ['0', 'false'].includes(doc.documentElement.getAttribute('show') || ''),
    }
  })
}

// MS-PPT records are little endian. Traverse the current persist directory only.
// A raw search for text atoms would also expose deleted slides and speaker notes.
function ppt(data: Uint8Array): Slide[] {
  const bad = () => fail('无法读取这个旧版 PPT，请用 WPS 或 PowerPoint 另存为 .pptx。')
  const container = CFB.read(data, { type: 'array' })
  const stream = (n: string) => new Uint8Array(CFB.find(container, n)?.content || [])
  const bytes = stream('PowerPoint Document'),
    current = stream('Current User')
  if (current.length < 20 || bytes.length < 32) return bad()
  const view = new DataView(bytes.buffer),
    u32 = (p: number) => view.getUint32(p, true),
    u16 = (p: number) => view.getUint16(p, true)
  function rec(pos: number, limit = bytes.length) {
    if (pos < 0 || pos + 8 > limit) return bad()
    const end = pos + 8 + u32(pos + 4)
    if (end > limit) return bad()
    return { type: u16(pos + 2), ins: u16(pos) >> 4, nested: (u16(pos) & 15) === 15, start: pos + 8, end }
  }
  type Rec = ReturnType<typeof rec>
  function* children(r: Rec) {
    for (let p = r.start; p + 8 <= r.end;) {
      const a = rec(p, r.end)
      yield a
      p = a.end
    }
  }
  const refs = new Map<number, number>(),
    visited = new Set<number>()
  let offset = new DataView(current.buffer).getUint32(16, true),
    docId = 0
  while (offset) {
    if (visited.has(offset) || visited.size > 5000) return bad()
    visited.add(offset)
    const edit = rec(offset)
    if (edit.type !== 4085 || edit.end - edit.start < 24) return bad()
    docId ||= u32(edit.start + 16)
    const dir = rec(u32(edit.start + 12))
    if (![6001, 6002].includes(dir.type)) return bad()
    for (let p = dir.start; p < dir.end;) {
      const a = u32(p),
        first = a & 0xfffff,
        count = a >>> 20
      p += 4
      if (p + count * 4 > dir.end) return bad()
      for (let j = 0; j < count; j++, p += 4) if (!refs.has(first + j)) refs.set(first + j, u32(p))
    }
    offset = u32(edit.start + 8)
  }
  const block = (id: number) => rec(refs.get(id) ?? -1)
  const doc = block(docId)
  const list = [...children(doc)].find((a) => a.type === 4080 && a.ins === 0)
  if (!list) return bad()
  const decode = (a: Rec) =>
    new TextDecoder(a.type === 4000 ? 'utf-16le' : 'windows-1252').decode(bytes.subarray(a.start, a.end))
  const slides: Array<{ ref: number; lines: string[] }> = []
  for (const a of children(list)) {
    if (a.type === 1011) slides.push({ ref: u32(a.start), lines: [] })
    if (a.type === 4000 || a.type === 4008) slides.at(-1)?.lines.push(decode(a))
  }
  if (!slides.length || slides.length > 1500) return bad()
  return slides.map(({ ref, lines }, i) => {
    const s = block(ref)
    if (s.type !== 1006) return bad()
    let hidden = false
    function scan(r: Rec, depth: number) {
      if (depth > 32) return bad()
      for (const a of children(r)) {
        if (a.type === 4000 || a.type === 4008) lines.push(decode(a))
        else if (a.type === 1017 && a.end - a.start >= 14) hidden = !!(u16(a.start + 12) & 4)
        else if (a.nested || a.type === 0xf00d) scan(a, depth + 1)
      }
    }
    scan(s, 0)
    return { page: i + 1, text: tidy([...new Set(lines)].join('\n')), hidden }
  })
}

export function parseSlides(bytes: Uint8Array): Slide[] {
  if (bytes.length > 80 * 1024 * 1024) fail('单个课件不能超过 80 MB。')
  try {
    const slides =
      bytes[0] === 80 && bytes[1] === 75
        ? pptx(bytes)
        : bytes[0] === 208 && bytes[1] === 207
          ? ppt(bytes)
          : []
    if (!slides.length) fail('未找到幻灯片，请选择有效的 .pptx 或 .ppt 课件。')
    return slides
  } catch (e) {
    if (e instanceof Error && /[\u4e00-\u9fff]/.test(e.message)) throw e
    return fail('课件可能已加密、损坏或格式不兼容，请另存为无密码的 PPTX。')
  }
}
export function makePages(slides: Slide[], doc: string, start = 0): Page[] {
  return slides.map((s, i) => ({ ...s, doc, id: start + i + 1, selected: !!s.text && !s.hidden }))
}
export function splitText(s: string): Slide[] {
  return s
    .trim()
    .split(/\n\s*---+\s*\n/)
    .map((t, i) => ({ text: tidy(t), page: i + 1, hidden: false }))
}
