import { useState } from 'react'
import { dbGet, dbSet, isLocal, logEvent } from './db'
import { newRoomCode } from './game'
import Host from './Host'
import Player from './Player'
import HowToPlay from './HowToPlay'
import { Ghost, WobbleDefs } from './doodles'

function readParams() {
  const p = new URLSearchParams(window.location.search)
  return { room: p.get('room')?.toUpperCase() || null, host: p.get('host')?.toUpperCase() || null }
}

function go(params) {
  const q = new URLSearchParams(params).toString()
  window.history.pushState({}, '', `${window.location.pathname}?${q}`)
}

export default function App() {
  const [params, setParams] = useState(readParams)

  const open = (p) => { go(p); setParams(readParams()) }

  let view
  if (params.host) view = <Host code={params.host} />
  else if (params.room) view = <Player code={params.room} onLeave={() => open({})} />
  else view = <Landing onJoin={(code) => open({ room: code })} onHost={(code) => open({ host: code })} />

  return (
    <>
      <WobbleDefs />
      {isLocal && (
        <div className="banner">Local demo mode: works across tabs of this browser only.</div>
      )}
      {view}
    </>
  )
}

function Landing({ onJoin, onHost }) {
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  async function join(e) {
    e.preventDefault()
    const c = code.trim().toUpperCase()
    if (c.length !== 4) return setErr('Room codes are 4 letters.')
    if (!(await dbGet(`rooms/${c}/meta`))) return setErr(`No room called ${c}. Check the code on the screen.`)
    onJoin(c)
  }

  async function host() {
    setBusy(true)
    let c
    do { c = newRoomCode() } while (await dbGet(`rooms/${c}/meta`))
    await dbSet(`rooms/${c}/meta`, {
      createdAt: Date.now(),
      status: 'lobby',
      mode: 'squiggle',
      groupSize: 3,
      rounds: 3,
      bingoBoxes: 9,
      bingoTarget: 1,
      maxWinners: 3,
    })
    await logEvent(c, 'room_created')
    onHost(c)
  }

  return (
    <main className="screen center">
      <Ghost size={96} className="float" />
      <h1 className="logo">Squiggle</h1>
      <p className="tagline">Draw monsters or play Social Bingo together.</p>
      <form className="card stack" onSubmit={join}>
        <label htmlFor="code">Room code</label>
        <input
          id="code" className="code-input" value={code} maxLength={4}
          autoCapitalize="characters" autoComplete="off" placeholder="ABCD"
          onChange={(e) => { setCode(e.target.value.toUpperCase()); setErr('') }}
        />
        {err && <p className="error">{err}</p>}
        <button className="primary">Join</button>
      </form>
      <button className="link" onClick={host} disabled={busy}>
        {busy ? 'Creating…' : 'Host a session on this screen'}
      </button>
      <HowToPlay />
    </main>
  )
}