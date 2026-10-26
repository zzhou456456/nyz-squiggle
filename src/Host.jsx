import { useEffect, useState } from 'react'
import QRCode from 'qrcode'
import { dbListen, dbTransaction, dbUpdate, logEvent } from './db'
import { hasDrawing, joinUrl, makeGroups, roundState, themeFor } from './game'
import { Critter, Monster } from './doodles'
import { exportSession } from './export'
import HowToPlay from './HowToPlay'

// The shared screen. It carries the code, the rules and progress, never a name or an answer.
export default function Host({ code }) {
  const [meta, setMeta] = useState(undefined)
  const [players, setPlayers] = useState({})
  const [groups, setGroups] = useState({})
  const [survey, setSurvey] = useState({})
  const [votes, setVotes] = useState({})
  const [qr, setQr] = useState('')

  useEffect(() => {
    const offs = [
      dbListen(`rooms/${code}/meta`, setMeta),
      dbListen(`rooms/${code}/players`, (v) => setPlayers(v || {})),
      dbListen(`rooms/${code}/groups`, (v) => setGroups(v || {})),
      dbListen(`rooms/${code}/survey`, (v) => setSurvey(v || {})),
      dbListen(`rooms/${code}/votes`, (v) => setVotes(v || {})),
    ]
    QRCode.toDataURL(joinUrl(code), { margin: 1, width: 360 }).then(setQr)
    return () => offs.forEach((off) => off())
  }, [code])

  // When every group has finished its monsters, the room moves to the parade on its own.
  const allDone = meta?.status === 'playing' && Object.values(groups).length > 0
    && Object.values(groups).every((g) => (g.round || 0) >= meta.rounds)
  useEffect(() => {
    if (!allDone) return
    dbTransaction(`rooms/${code}/meta/status`, (cur) => {
      if (cur === null) return cur
      return cur === 'playing' ? 'parade' : undefined
    }).then((ok) => ok && logEvent(code, 'parade_start'))
  }, [allDone, code])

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

  async function end(ask = true) {
    if (ask && !window.confirm('End the game for everyone? Players will see their monsters and a short survey.')) return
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
          <h2 className="hand">{playerCount === 1 ? '1 person is in' : `${playerCount} people are in`}</h2>
          <div className="dots" aria-hidden="true">
            {Array.from({ length: playerCount }, (_, i) => <span key={i} className="dot" />)}
          </div>
          <HowToPlay big />
          <Script lines={['“Scan the code or type it in. No app needed.”', '“Everyone secretly draws one part of a monster. Start your lines on the dots.”', '“Bad drawings are the best ones.”']} />
          <div className="row">
            <label>Group size
              <select value={meta.groupSize} onChange={(e) => setting('groupSize', Number(e.target.value))}>
                {[2, 3, 4, 5].map((n) => <option key={n} value={n}>{n}</option>)}
              </select>
            </label>
            <label>Monsters
              <select value={meta.rounds} onChange={(e) => setting('rounds', Number(e.target.value))}>
                {[2, 3, 4, 5].map((n) => <option key={n} value={n}>{n}</option>)}
              </select>
            </label>
            <button className="primary" disabled={playerCount < 2} onClick={start}>Start</button>
          </div>
        </section>
      )}

      {meta.status === 'playing' && (
        <section className="stack">
          <h2 className="hand">Groups are drawing</h2>
          <p className="muted">Late? Join with the code. You'll be added to a group at its next monster.</p>
          <Script title="Host tip" lines={['Walk around and laugh at the reveals. Don\'t explain more, the reveal does the work.']} />
          <div className="group-grid">
            {Object.entries(groups).sort().map(([gid, g]) => (
              <GroupCard key={gid} gid={gid} group={g} rounds={meta.rounds} />
            ))}
          </div>
          <div className="row">
            <button onClick={() => end()}>End game</button>
          </div>
        </section>
      )}

      {meta.status === 'parade' && (
        <Parade groups={groups} votes={votes} playerCount={playerCount} onFinish={() => end(false)} />
      )}

      {meta.status === 'ended' && (
        <section className="stack">
          <h2 className="hand">Thanks for playing!</h2>
          <Critter size={110} color="#e8432e" />
          <p className="muted">Check your phone: your monsters, who you made them with, and a 30-second survey.</p>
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
    status = s.phase === 'starting' ? 'Getting ready'
      : s.phase === 'drawing' ? `Drawing · ${s.answered.length} of ${s.expected.length} done`
        : 'Looking at their monster 👀'
  }
  return (
    <div className="card group-card">
      <h3>Group {gid.slice(1)}</h3>
      <p className="muted small">{size} players</p>
      <p>Monster {Math.min(r + 1, rounds)} of {rounds}</p>
      <p className="status">{status}</p>
    </div>
  )
}

function Script({ title = 'Say this', lines }) {
  return (
    <div className="script card">
      <p className="script-title">🎤 {title}</p>
      {lines.map((l) => <p key={l}>{l}</p>)}
    </div>
  )
}

// Every monster in the room, by group only, with live votes. The group with the most wins.
function Parade({ groups, votes, playerCount, onFinish }) {
  const tally = {}
  Object.values(votes).forEach((k) => { tally[k] = (tally[k] || 0) + 1 })
  const all = Object.entries(groups).flatMap(([g, grp]) => Object.entries(grp.rounds || {})
    .filter(([, rd]) => hasDrawing(rd))
    .map(([r, rd]) => ({ key: `${g}:${r}`, g, r: Number(r), rd, n: tally[`${g}:${r}`] || 0 })))
  const top = Math.max(0, ...all.map((m) => m.n))
  const voted = Object.keys(votes).length
  return (
    <section className="stack">
      <h2 className="hand">Monster parade 🏆</h2>
      <p className="muted">Vote for your favourite on your phone · {voted} of {playerCount} votes in</p>
      <div className="parade">
        {all.map((m) => (
          <figure key={m.key} className={m.n && m.n === top ? 'card parade-item lead' : 'card parade-item'}>
            {m.n > 0 && m.n === top && <span className="trophy" aria-label="Leading">🏆</span>}
            <Monster round={m.rd} animate={false} width="100%" />
            <figcaption><span className="hand">Group {m.g.slice(1)} · {themeFor(m.g, m.r).emoji}</span> <strong>{m.n}</strong></figcaption>
          </figure>
        ))}
      </div>
      <div className="row"><button className="primary" onClick={onFinish}>Finish → survey</button></div>
    </section>
  )
}
