import { type Bank, exportBank } from './bank'
import { download } from './common'
declare const OFFLINE_HTML: string
export function writeBank(b: Bank, mode: 'html' | 'json', source: boolean) {
  const data = JSON.stringify(exportBank(b, source))
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
  if (mode === 'html')
    download(
      b.title + '.html',
      OFFLINE_HTML.replace('<!--BANK_DATA-->', () => data),
      'text/html',
    )
  else download(b.title + '.json', data)
}
function dbOpen(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const r = indexedDB.open('ppt-to-quiz-1', 1)
    r.onupgradeneeded = () => r.result.createObjectStore('banks', { keyPath: 'id' })
    r.onsuccess = () => resolve(r.result)
    r.onerror = () => reject(r.error)
    r.onblocked = () => reject(Error())
  })
}
export async function storage(action: 'read' | 'put' | 'delete', arg?: Bank): Promise<Bank[]> {
  const db = await dbOpen()
  return new Promise((resolve, reject) => {
    const tx = db.transaction('banks', action === 'read' ? 'readonly' : 'readwrite'),
      s = tx.objectStore('banks')
    const op = action === 'read' ? s.getAll() : action === 'put' ? s.put(arg) : s.delete(arg!.id)
    tx.oncomplete = () => {
      db.close()
      resolve(action === 'read' ? (op.result as Bank[]) : [])
    }
    tx.onabort = () => {
      db.close()
      reject(tx.error)
    }
    tx.onerror = () => {
      db.close()
      reject(tx.error)
    }
  })
}
