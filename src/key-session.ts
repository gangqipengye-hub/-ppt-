// One opt-in, tab-scoped copy shared by generation, review and hints.
// Never persist credentials with the bank or the practice record.
const slot = 'p2q:deepseek:tab:v1'
export type Credential = { token: string; remembered: boolean }

export function validToken(value: string) {
  return /^[\x21-\x7e]{1,512}$/.test(value)
}

export function loadCredential(): Credential {
  try {
    const token = sessionStorage.getItem(slot)
    if (token && validToken(token)) return { token, remembered: true }
  } catch {
    // Some browsers deny session storage for local files or private tabs.
  }
  return { token: '', remembered: false }
}

export function storeCredential(token: string, remember: boolean, previous: Credential): Credential {
  if (token && !validToken(token)) throw Error('请先填写有效的 DeepSeek API Key。')
  if (token && remember) {
    try {
      sessionStorage.setItem(slot, token)
      if (sessionStorage.getItem(slot) !== token) throw Error()
    } catch {
      throw Error('此标签页无法保存密钥，请取消勾选并选择「本次使用」。')
    }
    return { token, remembered: true }
  }
  try {
    sessionStorage.removeItem(slot)
    if (sessionStorage.getItem(slot) !== null) throw Error()
  } catch {
    if (previous.remembered) throw Error('无法清除已保存的密钥。请检查浏览器权限并清除本站会话数据。')
  }
  return { token, remembered: false }
}
