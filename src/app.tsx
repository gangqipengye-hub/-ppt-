import { render } from 'preact'
import { useEffect, useRef, useState } from 'preact/hooks'
import {
  KeyRound,
  FileInput,
  Upload,
  NotebookTabs,
  Clipboard,
  ChevronRight,
  Check,
  ArrowRight,
  FilePenLine,
  Network,
  Terminal,
  Trash2,
  Download,
  CircleHelp,
  LockKeyhole,
  BookOpenCheck,
  LoaderCircle,
  X,
  Database,
} from 'lucide-preact'
import { Brand, Modal, loadProgress, message } from './common'
import { type Bank, type Progress, importBank } from './bank'
import { parseSlides, makePages, splitText, type Page } from './slides'
import { examples, samplePages } from './samples'
import { storage } from './store'
import { Generator, KeyDialog, local } from './generator'
import { loadCredential } from './key-session'
import { WhaleHint } from './whale-hint'
import type { Point } from './pet-position'
import { Player } from './player'
import { Editor, ExportDialog } from './editor'
import { Paper } from './paper'
type Tab = '工作台' | '我的题库' | '错题本' | 'make' | 'edit' | 'play'
const tabs: Tab[] = ['工作台', '我的题库', '错题本']
function App() {
  const [tab, setTab] = useState<Tab>('工作台'),
    [content, setContent] = useState<Bank[]>([]),
    [progress, update] = useState<Progress>(loadProgress)
  const [keyUI, showKey] = useState(false),
    [credential, setCredential] = useState(loadCredential),
    [help, how] = useState(false)
  const { token } = credential
  const [petPosition, movePet] = useState<Point | null>(null)
  const hints = useRef(new Map<string, string>())
  const keyDialog = keyUI && (
    <KeyDialog credential={credential} setCredential={setCredential} close={() => showKey(false)} />
  )
  const [pasting, paste] = useState(false),
    [text, change] = useState(''),
    [pages, remember] = useState<Page[]>([])
  const [locked, lock] = useState(false),
    [loading, wait] = useState(''),
    [drag, hover] = useState(false)
  const [error, alertUser] = useState(''),
    [warning, warn] = useState(''),
    [id, pick] = useState(''),
    [share, exporting] = useState<Bank | null>(null)
  const [start, scope] = useState('全部'),
    [back, returnTo] = useState<Tab>('工作台')
  const input = useRef<HTMLInputElement>(null),
    bankInput = useRef<HTMLInputElement>(null)
  const banks = [...content, ...examples],
    active = banks.find((b) => b.id === id)
  const working = tab === 'make',
    home = tab === '工作台',
    wrong = tab === '错题本'
  const list = wrong
    ? banks.filter((b) => b.questions.some((q) => progress[q.id]?.wrong))
    : home
      ? banks.slice(0, 2)
      : banks
  const storageError = () => warn('当前浏览器无法保存题库，请在离开前导出 HTML 或 JSON 备份。')
  useEffect(() => {
    storage('read')
      .then((data) =>
        setContent((prev) =>
          [...prev, ...data.filter((b) => !prev.some((x) => x.id === b.id))].sort(
            (a, b) => b.modified - a.modified,
          ),
        ),
      )
      .catch(storageError)
  }, [])
  useEffect(() => {
    if (!locked) return
    const leave = (e: BeforeUnloadEvent) => {
      e.preventDefault()
      e.returnValue = true
    }
    window.addEventListener('beforeunload', leave)
    return () => window.removeEventListener('beforeunload', leave)
  }, [locked])
  function go(next: Tab) {
    if (locked || loading) return
    setTab(next)
    alertUser('')
    window.scrollTo(0, 0)
  }
  function save(b: Bank) {
    setContent((old) => [b, ...old.filter((a) => a.id !== b.id)])
    storage('put', b).catch(storageError)
  }
  function edit(b: Bank) {
    if (!b.sample) pick(b.id)
    setTab('edit')
    window.scrollTo(0, 0)
  }
  function play(b: Bank) {
    pick(b.id)
    scope(wrong ? '错题' : '全部')
    returnTo(tab)
    go('play')
  }
  function remove(b: Bank) {
    if (!confirm('删除「' + b.title + '」和本机作答记录？此操作无法撤销。')) return
    storage('delete', b)
      .then(() => {
        setContent((v) => v.filter((t) => t.id !== b.id))
        const p = { ...progress }
        b.questions.forEach((q) => {
          delete p[q.id]
          hints.current.delete(q.id)
        })
        update(p)
        try {
          localStorage.setItem('p2q:record:v1', JSON.stringify(p))
        } catch {
          storageError()
        }
      })
      .catch(storageError)
  }
  function create(p: Page[]) {
    remember(p)
    setTab('make')
    alertUser('')
    window.scrollTo(0, 0)
  }
  async function read(files: FileList | null) {
    if (!files?.length || locked || loading) return
    const src = Array.from(files),
      items: Page[] = [],
      seen = new Set<string>()
    alertUser('')
    try {
      if (src.length > 25 || src.reduce((s, f) => s + f.size, 0) > 200 * 1024 * 1024)
        throw Error('每次最多 25 份课件，合计不超过 200 MB。')
      for (const f of src) {
        if (!/\.pptx?$/i.test(f.name))
          throw Error('请选择 .ppt 或 .pptx 文件。其他资料可复制后使用「粘贴文字」。')
        if (f.size > 80 * 1024 * 1024) throw Error('每个课件不能超过 80 MB，请分章导入。')
        wait('正在读取 ' + f.name)
        await new Promise((r) => setTimeout(r, 15))
        const stem = f.name.replace(/\.pptx?$/i, '')
        let doc = stem,
          i = 2
        while (seen.has(doc)) doc = stem + ' (' + i++ + ')'
        seen.add(doc)
        try {
          items.push(...makePages(parseSlides(new Uint8Array(await f.arrayBuffer())), doc, items.length))
        } catch (e) {
          throw Error(f.name + '　' + message(e))
        }
      }
      create(items)
    } catch (e) {
      alertUser(message(e))
    } finally {
      wait('')
    }
  }
  async function restore(f?: File) {
    if (!f) return
    try {
      if (f.size > 40 * 1024 * 1024) throw Error('题库文件不能超过 40 MB。')
      const b = importBank(await f.text(), f.name.replace(/\.[^.]+$/, ''))
      save(b)
      remember([])
      edit(b)
      alertUser('')
    } catch (e) {
      alertUser(message(e))
    }
  }
  if (tab === 'play' && active)
    return (
      <>
        <Player
          key={active.id}
          bank={active}
          update={update}
          progress={progress}
          exit={() => go(back === '错题本' ? '错题本' : back)}
          start={start}
          renderHint={(q) => (
            <WhaleHint
              key={q.id}
              question={q}
              position={petPosition}
              move={movePet}
              token={token}
              local={local}
              openSettings={() => showKey(true)}
              cache={hints.current}
            />
          )}
        />
        {keyDialog}
      </>
    )
  const begin = (
    <button class="btn primary" onClick={() => input.current?.click()} disabled={!!loading}>
      <Upload />
      选择课件
    </button>
  )
  return (
    <>
      <header>
        <div class="frame bar">
          <button class="brandBtn" aria-label="回到工作台" disabled={locked} onClick={() => go('工作台')}>
            <Brand />
          </button>
          <nav>
            {tabs.map((t) => (
              <button
                class={
                  tab === t || (working && t === '工作台') || (tab === 'edit' && t === '我的题库')
                    ? 'selected'
                    : ''
                }
                disabled={locked || !!loading}
                onClick={() => go(t)}
              >
                {t}
              </button>
            ))}
          </nav>
          <div class="row headRight">
            <button class="icon help" aria-label="使用说明" onClick={() => how(true)}>
              <CircleHelp />
            </button>
            <button class="btn slim keyBtn" disabled={locked} onClick={() => showKey(true)}>
              {token ? <Check class="good" /> : <KeyRound />}DeepSeek {token ? '已配置' : '设置'}
            </button>
          </div>
        </div>
      </header>
      <input
        hidden
        type="file"
        multiple
        ref={input}
        accept=".ppt,.pptx"
        onChange={(e) => {
          read(e.currentTarget.files)
          e.currentTarget.value = ''
        }}
      />
      <input
        hidden
        type="file"
        ref={bankInput}
        accept=".json,.html,.htm"
        onChange={(e) => {
          restore(e.currentTarget.files?.[0])
          e.currentTarget.value = ''
        }}
      />
      {(warning || error) && (
        <div class="frame">
          <div class="notice warn row spread" role="alert">
            <span>{error || warning}</span>
            <button
              class="icon"
              onClick={() => {
                alertUser('')
                warn('')
              }}
            >
              <X />
            </button>
          </div>
        </div>
      )}
      {working ? (
        <Generator
          initial={pages}
          cache={save}
          token={token}
          remember={remember}
          openKey={() => showKey(true)}
          lock={lock}
          back={() => go('工作台')}
          save={(b) => {
            save(b)
            edit(b)
          }}
        />
      ) : tab === 'edit' && active ? (
        <Editor
          bank={active}
          pages={pages}
          save={save}
          back={() => go('我的题库')}
          practice={() => play(active)}
          share={() => exporting(active)}
        />
      ) : (
        <main class="frame home">
          {home && (
            <>
              <section
                class={'dropzone ' + (drag ? 'over' : '')}
                onDragOver={(e) => {
                  e.preventDefault()
                  hover(true)
                }}
                onDragLeave={(e) => {
                  if (!e.currentTarget.contains(e.relatedTarget as Node)) hover(false)
                }}
                onDrop={(e) => {
                  e.preventDefault()
                  hover(false)
                  read(e.dataTransfer?.files || null)
                }}
              >
                <Paper />
                <div class="dropcopy">
                  <h1>
                    {drag ? (
                      '松开，导入课件'
                    ) : (
                      <>
                        <span class="desktopTitle">把 PPT 拖到这里</span>
                        <span class="mobileTitle">选择课件，开始出题</span>
                      </>
                    )}
                  </h1>
                  <p>
                    选好课件页，由 DeepSeek 出题。
                    <br />
                    生成后可校对答案，导出离线刷题网页。
                  </p>
                  <div class="row wrap ctas">
                    {begin}
                    <button class="btn" disabled={!!loading} onClick={() => paste(true)}>
                      <Clipboard />
                      粘贴文字
                    </button>
                  </div>
                  <small>
                    {loading ? (
                      <span class="line">
                        <LoaderCircle class="spin" />
                        {loading}
                      </span>
                    ) : (
                      '支持 .pptx 和 .ppt，可同时导入多份课件'
                    )}
                  </small>
                </div>
              </section>
              <div class="row spread subbar wrap">
                <span class="line">
                  <LockKeyhole />
                  课件在本机解析，仅发送你确认的文字
                </span>
                <div class="row wrap">
                  {!!pages.length && (
                    <button class="bare" onClick={() => go('make')}>
                      继续上次选页
                    </button>
                  )}
                  <button class="bare" disabled={!!loading} onClick={() => create(samplePages())}>
                    试用示例课件 <ArrowRight />
                  </button>
                </div>
              </div>
            </>
          )}
          <section class="shelf">
            <div class="row spread wrap shelfTitle">
              <h2>{home ? '最近题库' : tab}</h2>
              <div class="row wrap">
                {!wrong && (
                  <button class="bare" disabled={!!loading} onClick={() => bankInput.current?.click()}>
                    <FileInput />
                    导入题库
                  </button>
                )}
                {home ? (
                  <button class="bare" onClick={() => go('我的题库')}>
                    查看全部 <ChevronRight />
                  </button>
                ) : wrong ? null : (
                  begin
                )}
              </div>
            </div>
            {list.length === 0 ? (
              <div class="panel empty">
                <BookOpenCheck />
                <h2>暂无错题</h2>
                <p>答错的题会按题库收在这里，重练答对后自动移出。</p>
                <button class="btn" onClick={() => go('我的题库')}>
                  去练习
                </button>
              </div>
            ) : (
              <div class="booklist">
                {list.map((b) => {
                  const marked = b.questions.filter((q) => progress[q.id]?.tries),
                    errors = marked.filter((q) => progress[q.id].wrong)
                  return (
                    <article class="book" key={b.id}>
                      <button class="openBook" disabled={!!loading} onClick={() => play(b)}>
                        <div
                          class={'bookIcon ' + (b.id === 'sample-1' ? 'teal' : !b.sample ? 'orange' : '')}
                        >
                          {b.id === 'sample-0' ? (
                            <Terminal />
                          ) : b.id === 'sample-1' ? (
                            <Network />
                          ) : (
                            <NotebookTabs />
                          )}
                        </div>
                        <div class="bookInfo">
                          <div class="row">
                            <h3>{b.title}</h3>
                            {b.sample && <span class="tag">示例</span>}
                          </div>
                          <small>
                            {wrong
                              ? errors.length + ' 道错题'
                              : b.questions.length +
                                ' 道题　·　' +
                                (marked.length
                                  ? '已练 ' + marked.length + ' 题'
                                  : new Set(b.questions.map((q) => q.type)).size + ' 种题型')}
                          </small>
                        </div>
                        <span class="circ">
                          <ArrowRight />
                        </span>
                      </button>
                      {!home && !wrong && (
                        <div class="row spread booktools">
                          <button class="bare" onClick={() => exporting(b)}>
                            <Download />
                            导出
                          </button>
                          {!b.sample && (
                            <button
                              class="bare"
                              onClick={() => {
                                remember([])
                                edit(b)
                              }}
                            >
                              <FilePenLine />
                              校对
                            </button>
                          )}
                          {!b.sample && (
                            <button class="icon danger" aria-label="删除题库" onClick={() => remove(b)}>
                              <Trash2 />
                            </button>
                          )}
                          <button class="bare" onClick={() => play(b)}>
                            开始练习 <ChevronRight />
                          </button>
                        </div>
                      )}
                    </article>
                  )
                })}
              </div>
            )}
          </section>
          {!home && (
            <small class="line info">
              <Database />
              题库和练习进度保存在当前浏览器，请定期导出备份。示例题库可以直接练习。
            </small>
          )}
        </main>
      )}
      <footer class="frame row spread wrap">
        <small>把ppt变为题库　v0.1.0　·　作者 朋也tomoya</small>
        <button class="bare" onClick={() => how(true)}>
          使用说明
        </button>
      </footer>
      {pasting && (
        <Modal title="粘贴课件文字" close={() => paste(false)} wide>
          <p>用单独一行的三个短横线 --- 分隔页面。下一步可以选页并修改原文。</p>
          <textarea
            value={text}
            rows={10}
            maxLength={400000}
            placeholder="在此粘贴课件文字…"
            onInput={(e) => change(e.currentTarget.value)}
          />
          <div class="row spread">
            <small>{text.length} 字符</small>
            <button
              class="btn primary"
              disabled={!text.trim()}
              onClick={() => {
                paste(false)
                create(makePages(splitText(text), '复习笔记'))
                change('')
              }}
            >
              选择出题范围 <ArrowRight />
            </button>
          </div>
        </Modal>
      )}
      {share && <ExportDialog bank={share} close={() => exporting(null)} />}
      {help && (
        <Modal title="使用说明" close={() => how(false)}>
          <div class="helpbody">
            <h3>1　先读课件</h3>
            <p>
              选择 PPTX 或旧版
              PPT，或粘贴文字。勾选需要的页面，点开查看原文。图片页可手动补录。旧文件读取异常时，请另存为
              PPTX。
            </p>
            <h3>2　接入自己的 DeepSeek</h3>
            <p>
              在「DeepSeek
              设置」中填写密钥，默认仅本次使用。题量、范围和引文均可核查。程序自动分批命题，若开启「让
              DeepSeek
              再审一遍」，会将生成的题目和对应课件原文再发给模型检查。每批多一次请求。生成时需要联网并按实际用量计费。浏览器无法直连时，可用本机启动脚本。
            </p>
            <h3>3　校对并分享</h3>
            <p>
              核对引用、答案和解析。导出 HTML 后直接发给同学练习。导入支持本工具导出的 JSON、HTML
              和兼容的旧版题库。文件中的答案可见，仅适合自测。
            </p>
            <h3>4　保留进度</h3>
            <p>
              题库留在当前浏览器。默认刷新后清除密钥，勾选「在本机记住」后仅在当前标签页的会话存储中保留。清理浏览器数据、移动文件或更换设备前请导出题库。导出的文件不含个人进度。
            </p>
            <h3>5　不会？问大肥鱼</h3>
            <p>
              轻点鲸鱼娘和她玩，拖动她可以换位置。「召回」会让她回到气泡旁。点「不会？问大肥鱼」预览题目，确认后只将本题题干和已有选项发送给
              DeepSeek。提示可在本页重看。模拟考试和离线分享文件不提供提示。收到分享文件的同学可以将其导入自己的工作台，再用自己的密钥提问。
            </p>
          </div>
          <button class="btn full" onClick={() => how(false)}>
            知道了
          </button>
        </Modal>
      )}
      {keyDialog}
    </>
  )
}
render(<App />, document.querySelector('#root')!)
