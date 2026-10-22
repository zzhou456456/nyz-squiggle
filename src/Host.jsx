import { useEffect, useState } from 'react'
import QRCode from 'qrcode'
import { dbListen, dbUpdate, logEvent } from './db'
import { joinUrl, makeGroups, roundState } from './game'
import { exportSession } from './export'

// The shared screen. It carries the code, the rules and progress, never a name or an answer.
export default function Host({ code }) {
  const [meta, setMeta] = useState(undefined)
  const [players, setPlayers] = useState({})
  const [groups, setGroups] = useState({})
  const [survey, setSurvey] = useState({})
  const [qr, setQr] = useState('')

  useEffect(() => {
    const offs = [
      dbListen(`rooms/${code}/meta`, setMeta),
      dbListen(`rooms/${code}/players`, (v) => setPlayers(v || {})),
      dbListen(`rooms/${code}/groups`, (v) => setGroups(v || {})),
      dbListen(`rooms/${code}/survey`, (v) => setSurvey(v || {})),
    ]
    QRCode.toDataURL(joinUrl(code), { margin: 1, width: 360 }).then(setQr)
    return () => offs.forEach((off) => off())
  }, [code])

  if (meta === undefined) return <main className="screen center"><p className="muted">Loading…</p></main>
  if (meta === null) return <main className="screen center"><p className="error">Room {code} does not exist.</p></main>

  const playerCount = Object.keys(players).length
  const setting = (key, value) => dbUpdate(`rooms/${code}/meta`, { [key]: value })

  async function start() {
    const split = makeGroups(Object.keys(players), meta.groupSize)
    const now = Date.now()
    const updates = { 'meta/status': 'playing', 'meta/startedAt': now }
    split.forEach((pids, i) => {
      const gid = `g${i + 1}`
      updates[`groups/${gid}`] = {
        round: 0,
        members: Object.fromEntries(pids.map((pid, j) => [pid, now + j])),
      }
      pids.forEach((pid) => { updates[`players/${pid}/group`] = gid })
    })
    await dbUpdate(`rooms/${code}`, updates)
    await logEvent(code, 'session_start', { players: playerCount, groups: split.length })
  }

  async function end() {
    if (!window.confirm('End the game for everyone? Players will see their group roster and a short survey.')) return
    await dbUpdate(`rooms/${code}/meta`, { status: 'ended', endedAt: Date.now() })
    await logEvent(code, 'session_end')
  }

  return (
    <main className="host">
      <header className="host-head">
        <div>
          <p className="muted small">Join at {joinUrl(code).replace(/^https?:\/\//, '').split('?')[0]} with code</p>
          <p className="room-code">{code}</p>
        </div>
        {qr && <img className="qr" src={qr} alt={`QR code to join room ${code}`} />}
      </header>

      {meta.status === 'lobby' && (
        <section className="stack">
          <h2>{playerCount === 1 ? '1 person is in' : `${playerCount} people are in`}</h2>
          <div className="dots" aria-hidden="true">
            {Array.from({ length: playerCount }, (_, i) => <span key={i} className="dot" />)}
          </div>
          <div className="rules card">
            <h3>How it works</h3>
            <ol>
              <li>You'll be put in a small group. Everyone plays on their own phone at the same time.</li>
              <li>Each round, one person picks a prompt. Everyone types an answer privately.</li>
              <li>The group's goal is to <strong>write the same answer as someone else</strong>.</li>
              <li>Take your time. There is no timer, and you can always pass.</li>
            </ol>
          </div>
          <div className="row">
            <label>Group size
              <select value={meta.groupSize} onChange={(e) => setting('groupSize', Number(e.target.value))}>
                {[3, 4, 5].map((n) => <option key={n} value={n}>{n}</option>)}
              </select>
            </label>
            <label>Rounds
              <select value={meta.rounds} onChange={(e) => setting('rounds', Number(e.target.value))}>
                {[3, 4, 5, 6, 8].map((n) => <option key={n} value={n}>{n}</option>)}
              </select>
            </label>
            <button className="primary" disabled={playerCount < 2} onClick={start}>Start</button>
          </div>
        </section>
      )}

      {meta.status === 'playing' && (
        <section className="stack">
          <h2>Groups are playing</h2>
          <p className="muted">Late? Join with the code. You'll be added to a group at its next round.</p>
          <div className="group-grid">
            {Object.entries(groups).sort().map(([gid, g]) => (
              <GroupCard key={gid} gid={gid} group={g} rounds={meta.rounds} />
            ))}
          </div>
          <div className="row">
            <button onClick={end}>End game</button>
          </div>
        </section>
      )}

      {meta.status === 'ended' && (
        <section className="stack">
          <h2>Thanks for playing!</h2>
          <p className="muted">Check your phone for your group roster and a 30-second survey.</p>
          <p>{Object.keys(survey).length} of {playerCount} surveys in.</p>
        </section>
      )}

      <footer className="host-foot">
        <button className="link" onClick={() => exportSession(code)}>Download study data (CSV)</button>
      </footer>
    </main>
  )
}

function GroupCard({ gid, group, rounds }) {
  const size = Object.keys(group.members || {}).length
  const r = group.round || 0
  let status
  if (r >= rounds) status = 'Finished'
  else {
    const s = roundState(group.rounds?.[r])
    status = s.phase === 'picking' ? 'Picking a prompt'
      : s.phase === 'answering' ? `${s.answered.length} of ${s.expected.length} answered`
        : 'Comparing answers'
  }
  return (
    <div className="card group-card">
      <h3>Group {gid.slice(1)}</h3>
      <p className="muted small">{size} players</p>
      <p>Round {Math.min(r + 1, rounds)} of {rounds}</p>
      <p className="status">{status}</p>
    </div>
  )
}
