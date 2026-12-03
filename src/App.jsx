import { useEffect, useState } from 'react'
import { dbGet, dbSet, isLocal, logEvent } from './db'
import { newRoomCode } from './game'
import Host from './Host'
import Player from './Player'
import Dashboard from './Dashboard'
import HowToPlay from './HowToPlay'
import { Ghost, WobbleDefs } from './doodles'

function readParams() {
  const p = new URLSearchParams(window.location.search)
  return {
    room: p.get('room')?.toUpperCase() || null,
    host: p.get('host')?.toUpperCase() || null,
    dashboard: p.get('dashboard') === '1',
  }
}

function go(params) {
  const q = new URLSearchParams(params).toString()
  const next = q ? `${window.location.pathname}?${q}` : window.location.pathname
  window.history.pushState({}, '', next)
}

export default function App() {
  const [params, setParams] = useState(readParams)

  useEffect(() => {
    const onPop = () => setParams(readParams())
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])

  const open = (p) => { go(p); setParams(readParams()) }

  let view
  if (params.dashboard) {
    view = <Dashboard onBack={() => open({})} onOpenHost={(code) => open({ host: code })} />
  } else if (params.host) {
    view = <Host code={params.host} onOpenDashboard={() => open({ dashboard: '1' })} />
  } else if (params.room) {
    view = <Player code={params.room} onLeave={() => open({})} />
  } else {
    view = (
      <Landing
        onJoin={(code) => open({ room: code })}
        onHost={(code) => open({ host: code })}
        onOpenDashboard={() => open({ dashboard: '1' })}
      />
    )
  }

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

function Landing({ onJoin, onHost, onOpenDashboard }) {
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
      <h1 className="logo">Pocket Games</h1>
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
      <div className="row" style={{ justifyContent: 'center' }}>
        <button className="link" onClick={host} disabled={busy}>
          {busy ? 'Creating…' : 'Host a session'}
        </button>
        <span className="muted">·</span>
        <button className="link" onClick={onOpenDashboard}>
          Operations Dashboard
        </button>
      </div>
      <HowToPlay />
    </main>
  )
}