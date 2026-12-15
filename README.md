# 把ppt变为题库

把课堂 PPT 做成一份能发给同学的刷题网页。你决定考哪几页，DeepSeek 按原文出题，工具标出引文和对应页码。校对完成后导出一个 HTML 文件，断网也能作答。

[下载完整项目](https://github.com/gangqipengye-hub/-ppt-/archive/refs/heads/main.zip) · [下载单文件版](https://github.com/gangqipengye-hub/-ppt-/raw/refs/heads/main/dist/index.html) · [MIT 许可](LICENSE)

**先试试，不用密钥**　下载单文件版并用浏览器打开，点击 Linux 或计算机网络示例题库即可练习。也可以导入 [5 页示例课件](examples/linux.pptx) 试选页。生成新题需要使用者自己的 DeepSeek API Key。

## 第一次生成

1. 在电脑安装 Node.js 20 或更高版本。解压整个项目。Windows 双击 `启动.cmd`，macOS 或 Linux 在项目根目录运行 `node server.mjs --open`。已附构建文件，无需安装 npm 依赖就能使用。
2. 打开 [本机工作台](http://127.0.0.1:32186/)，在右上角的「DeepSeek 设置」中输入自己在 [DeepSeek 开放平台](https://platform.deepseek.com/api_keys) 创建的 API Key。可以先「测试连接」，再点「本次使用」。测试连接只请求模型列表，不能据此判断账户余额。
3. 选择 PPTX、PPT 或粘贴文字。可一次导入多章，在列表中点开原文增删内容。筛选单个文件后，可以用 `2-8,12` 指定页码。隐藏页和无文字页默认跳过。首次建议先选 2 至 3 页，试出 3 道题。
4. 设置题型、难度和数量。选择「预览发送内容」核对文本及预计请求次数，明确确认后才会请求命题。API 用量由填写密钥的 DeepSeek 账户承担。可按需开启「让 DeepSeek 再审一遍」，每批额外调用一次。
5. 对照原文、答案和解析逐题校对。导出 HTML 用于刷题，或导出 JSON 备份。题库保存在当前浏览器的 IndexedDB 中，默认导出的文件不包含 API Key、作答记录、来源文件名或原文引文。

只打开 HTML 也可以运行，程序会尝试从浏览器直连官方 API。浏览器或服务端若限制跨域，请换成本机启动方式。部分手机文件预览器不能运行 JavaScript，需用浏览器打开。手机可直接使用电脑上导出的离线题库。

## 程序如何命题

没有独立的桌面智能体依赖。程序负责组织任务、检查结果、处理失败与导出文件，模型负责写题和可选的二次审题。两次请求使用同一个模型，审题也可能出错。

| 阶段 | 处理方式 | 对应文件 |
| --- | --- | --- |
| 读课件 | 按放映顺序解读文本和表格，保留来源与页号 | [slides.ts](src/slides.ts) |
| 计划 | 按文字量分组，每批最多请求 8 题。单次目标 1 至 100 题 | [deepseek.ts](src/deepseek.ts) |
| 命题 | 按题型、难度和补充要求，请求结构化 JSON | [deepseek.ts](src/deepseek.ts) |
| 检查 | 校验题型、来源、答案与选项，过滤无效和重复题，标出未匹配引文 | [bank.ts](src/bank.ts) |
| 可选审题 | 用新上下文对照原文再解题，标出依据不足和歧义 | [agent.ts](src/agent.ts) |
| 人工确认 | 逐题编辑、校对、筛选存疑项，导出离线练习 | [editor.tsx](src/editor.tsx) |

材料不完整、模型少出题或格式校验失败时，成品可能少于目标题数。程序不自动追加付费请求。审题失败时可在当前页面仅重试该步，或直接校对已有题目。已成功的阶段会写入本地题库，刷新后可找回题目，但无法自动恢复请求队列。停止请求只会阻止后续调用，已经发送的请求仍可能计费。

## 自测与分享

- 单选、多选、判断、填空和简答。多选需全部选对。填空保留大小写和内部空格。简答题按参考答案自评。
- 支持顺序或乱序练习、收藏、错题复练和计时模拟考试。答对后从错题本移出。按连续答对次数安排 1、3、7、14、30 天后复习。
- 练习统计仅在当前浏览器保存，离线文件的存储行为受浏览器和文件位置影响。刷新将结束当前答题轮次。HTML 内含答案，适用于学习自测。
- 「导入题库」支持本工具的 JSON、HTML 和含有特定 JSON 数据块的旧题库。不会执行被导入文件的脚本。

## 数据边界和限制

- 密钥仅在当前页面内存中使用。请在自己信任的本机副本填写，不要写入源码、公开站点、命令行参数、课件或聊天。刷新或选择「清除密钥」即可移除。使用服务版时，仅通过本机回环接口向固定的 DeepSeek 官方地址转发。请勿转发本机端口或用作多人服务。
- 生成发送选中的文字、页标识、出题要求及必要的已出题题干。审题还会发送对应的题目、答案及原文。文件本体、备注、未勾选页面和其他题库不作为模型输入。页面本身写有个人信息时，务必先删改。模型生成的题干与解析中也可能含原文。
- 主要支持标准文本型 PPTX。支持常见 PowerPoint 97–2003 二进制 PPT，旧版兼容性依赖文件结构。加密文件需先解密另存。图片、扫描页、嵌入对象、复杂公式和部分图示无法可靠提取，可手动补充文字。每次最多 25 份、合计 200 MB，单个最多 80 MB。只处理可信文件。
- 题库与 API 账单独立。导出前请确认材料可分享并核对答案。清理浏览器数据前先导出备份。原始课件文字在当前选页和生成校对阶段暂存于内存，来源引文会随题目保存。
- 模型默认 `deepseek-flash`，可选 `deepseek-v4-pro`。参考 [首次调用](https://api-docs.deepseek.com/zh-cn/)、[JSON 输出](https://api-docs.deepseek.com/zh-cn/guides/json_mode/)、[模型列表](https://api-docs.deepseek.com/zh-cn/api/list-models/) 和 [当前计费](https://api-docs.deepseek.com/zh-cn/quick_start/pricing/)。

## 命令行与自动化

命令行入口可从脚本或其他智能体调用。先只读预览。命令行每次处理一份课件。

```sh
node dist/cli.cjs examples/linux.pptx --pages 1-3 --count 5
```

需要生成时，在本机安全设置环境变量 `DEEPSEEK_API_KEY`，再显式添加 `--send` 和新的 JSON 输出路径。可选的 `--review` 会让审题额外计费。命令行输出保留来源与审题意见，输出完成后可导入网页校对。命令行中断后会保留已写出的结果，重跑不会覆盖已有文件。

```sh
node dist/cli.cjs examples/linux.pptx --pages 1-3 --count 5 --send --out questions.json
```

## 本地开发

界面使用 TypeScript、Preact 和自绘 SVG。Node.js 本机服务仅依赖内置模块。以下命令用于修改代码、重新构建和运行测试。

```sh
npm ci
npm run check
npm run build
npm test
npx playwright install chromium
npm run test:browser
npm start
```

已安装 Chromium 时也可用环境变量 `BROWSER_PATH` 指定浏览器可执行文件。浏览器回归测试使用模拟的上游响应，无需 API Key。见 [测试说明](docs/validation.md)、[设计参考](docs/design.md) 与 [第三方许可](THIRD_PARTY_NOTICES.txt)。

## 参与开发

欢迎提交问题和改进。报告解析问题时，请附上可公开的最小示例、浏览器版本和复现步骤。请勿上传真实密钥、包含个人信息的课件或未经授权的资料。

项目代码采用 [MIT 许可证](LICENSE)。第三方组件保留各自的[许可声明](THIRD_PARTY_NOTICES.txt)。
