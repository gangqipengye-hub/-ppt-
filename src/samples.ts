import { type Bank, type Kind } from './bank'
import { makePages } from './slides'
const units = [
  [
    '查看当前位置',
    'pwd 输出当前工作目录的绝对路径。ls -a 显示包括隐藏文件在内的所有条目。cd .. 返回上一级目录。',
  ],
  ['目录与文件', 'mkdir -p 可一次建立多级目录。cp 复制文件，mv 可以移动或重命名文件。'],
  [
    '权限表示',
    'r 表示读，w 表示写，x 表示执行，对应数值分别为 4、2、1。数字权限从左至右依次表示所有者、所属组和其他用户。',
  ],
  [
    '查看文本',
    'head 默认显示文件开头 10 行。tail -n 5 查看文件的最后 5 行。cat -n 从 1 开始为所有行编号。',
  ],
  [
    '重定向',
    '> 覆盖目标文件原有内容，>> 将标准输出追加到文件末尾。管道符 | 把前一个命令的标准输出送到下一个命令的标准输入。',
  ],
]
export const samplePages = () =>
  makePages(
    units.map(([a, b], i) => ({ page: i + 1, hidden: false, text: a + '\n' + b })),
    'Linux 基础命令',
  )
type Row = [Kind, string, string[], string, string, number]
const linux: Row[] = [
  [
    'single',
    '在终端里，哪个命令能显示当前工作目录的绝对路径？',
    ['ls', 'pwd', 'cd', 'mkdir'],
    'B',
    'pwd 用于定位当前所在目录。ls 列出目录条目。',
    1,
  ],
  [
    'multi',
    '以下哪些操作会改变文件系统中的文件名或目录结构？',
    ['用 mv 重命名文件', '用 pwd 查看路径', '用 mkdir 新建目录', '用 ls -a 查看条目'],
    'AC',
    'mv 能重命名文件，mkdir 会新建目录。另两条命令只用于查看。',
    2,
  ],
  ['judge', '在 Bash 中，cd .. 会返回上一级目录。', [], 'A', '.. 指向父目录。', 1],
  [
    'single',
    '一个普通文件的权限为 rwxr-x---，对应的八进制权限是？',
    ['740', '754', '750', '710'],
    'C',
    '所有者为 4+2+1=7，同组用户为 4+1=5，其他用户为 0。',
    3,
  ],
  [
    'blank',
    '要显示 system.log 末尾 5 行，请补全命令。\n____ -n 5 system.log',
    [],
    'tail',
    'tail 从文件末尾读取，-n 5 指定行数。',
    4,
  ],
  [
    'single',
    '需要保留原有日志，并把当前工作目录追加到末尾，应使用哪条命令？',
    ['pwd > log.txt', 'pwd >> log.txt', 'pwd | log.txt', 'pwd < log.txt'],
    'B',
    '>> 把标准输出追加到现有内容之后。',
    5,
  ],
  [
    'short',
    '用一条命令创建多级目录 week1/day1，并说明参数的作用。',
    [],
    'mkdir -p week1/day1\n-p 会在需要时创建缺失的父目录。',
    '已存在的父目录会被复用。',
    2,
  ],
  ['judge', '默认情况下，head 读取文件结尾的十行。', [], 'B', 'head 读取开头，tail 才读取结尾。', 4],
]
const net: Row[] = [
  [
    'single',
    '把域名解析为 IP 地址时，通常使用哪一种服务？',
    ['DHCP', 'DNS', 'SMTP', 'FTP'],
    'B',
    'DNS 提供域名解析服务。',
    1,
  ],
  ['judge', 'UDP 在发送每个数据报之前都需要建立连接。', [], 'B', 'UDP 提供无连接的数据报服务。', 2],
  [
    'multi',
    '下列哪些属于 TCP/IP 模型的应用层协议？',
    ['HTTP', 'IP', 'DNS', 'TCP'],
    'AC',
    'HTTP 和 DNS 位于应用层，IP 位于网际层，TCP 位于传输层。',
    3,
  ],
  [
    'single',
    '在普通以太网中，交换机主要根据什么信息转发已知单播帧？',
    ['目的端口号', '目的 MAC 地址', '源 IP 地址', '域名'],
    'B',
    '交换机查找目的 MAC 地址对应的端口。',
    4,
  ],
  ['blank', 'IPv4 地址的总长度为 ____ 位。', [], '32', 'IPv4 的四个八位组共 32 位。', 5],
  [
    'short',
    '简述 TCP 与 UDP 在数据交付方面的一项区别。',
    [],
    'TCP 提供有序、可靠的字节流，UDP 自身不保证可靠到达或顺序。',
    '对比交付保证，也可举例说明重传。',
    2,
  ],
]
export const examples: Bank[] = [linux, net].map((list, k) => ({
  id: 'sample-' + k,
  title: k ? '计算机网络基础' : 'Linux 基础命令',
  sample: true,
  modified: 0,
  questions: list.map(([type, stem, opts, answer, explanation, page], i) => ({
    id: 's' + k + '-' + i,
    type,
    stem,
    options: type === 'judge' ? ['正确', '错误'] : opts,
    answer,
    explanation,
    source: '示例 · 第 ' + page + ' 页',
    quote: k ? '' : units[page - 1][1],
    verified: !k,
    reviewed: true,
  })),
}))
