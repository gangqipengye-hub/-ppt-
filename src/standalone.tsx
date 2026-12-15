import { render } from 'preact'
import { useState } from 'preact/hooks'
import { Player } from './player'
import { loadProgress } from './common'
const bank = JSON.parse(document.getElementById('quiz-data')!.textContent!)
document.title = bank.title + ' · 离线练习'
function Offline() {
  const [progress, update] = useState(loadProgress)
  return <Player bank={bank} progress={progress} update={update} />
}
render(<Offline />, document.querySelector('#root')!)
