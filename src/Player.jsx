import { useEffect, useRef, useState } from 'react'
import { dbGet, dbListen, dbSet, dbTransaction, dbUpdate, logEvent } from './db'
import {
  assignSlots, hasDrawing, inkLength, newId, orderedMembers, partName, roundState, seamsFor, themeFor,
} from './game'
import { Critter, Monster, PartDiagram } from './doodles'
import DrawPad from './DrawPad'
import HowToPlay from './HowToPlay'

const pidKey = (code) => `squiggle:${code}`

export default function Player({ code, onLeave }) {
  const [pid, setPid] = useState(() => sessionStorage.getItem(pidKey(code)))
  const [meta, setMeta] = useState(undefined)
  const [players, setPlayers] = useState({})
  const [groups, setGroups] = useState({})

  useEffect(() => {
    const offs = [
      dbListen(`rooms/${code}/meta`, setMeta),
      dbListen(`rooms/${code}/players`, (v) => setPlayers(v || {})),
      dbListen(`rooms/${code}/groups`, (v) => setGroups(v || {})),
    ]
    return () => offs.forEach((off) => off())
  }, [code])

  const me = pid ? players[pid] : null

  // Anyone who arrives after the start (or slipped in during it) goes to the smallest group.
  useEffect(() => {
    if (!me || me.group || meta?.status !== 'playing') return
    addToSmallestGroup(code, pid)
  }, [me, meta?.status, code, pid])

  if (meta === undefined) return <main className="screen center"><p className="muted">Loading…</p></main>
  if (meta === null) {
    return (
      <main className="screen center stack">
        <Critter color="#e8432e" />
        <p className="error">There's no room called {code}.</p>
        <button onClick={onLeave}>Try another code</button>
      </main>
    )
  }

  if (!pid || !me) {
    if (meta.status === 'ended') {
      return <main className="screen center"><p>This game has already ended.</p></main>
    }
    return (
      <NameEntry onJoin={async (name) => {
        const id = newId()
        await dbSet(`rooms/${code}/players/${id}`, { name, joinedAt: Date.now() })
        await logEvent(code, 'join', { pid: id, late: meta.status === 'playing' })
        sessionStorage.setItem(pidKey(code), id)
        setPid(id)
      }} />
    )
  }

  if (meta.status === 'lobby' || !me.group || !groups[me.group]) {
    const n = Object.keys(players).length
    return (
      <main className="screen center stack">
        <p className="muted small">Room {code}</p>
        <Critter />
        <h2 className="hand">You're in, {me.name}!</h2>
        <p className="muted">{n === 1 ? 'Waiting for others…' : `${n} people here · waiting for the host`}</p>
        <HowToPlay />
      </main>
    )
  }

  const gid = me.group
  const group = groups[gid]
  if (meta.status === 'ended') {
    return <Finale code={code} pid={pid} gid={gid} group={group} players={players} />
  }
  if (meta.status === 'parade') {
    return <Vote code={code} pid={pid} gid={gid} groups={groups} />
  }
  if ((group.round || 0) >= meta.rounds) {
    return (
      <main className="screen stack center">
        <h2 className="hand big-title">All done!</h2>
        <p className="muted">Waiting for the other groups. Then: the monster parade on the big screen 🏆</p>
        <Gallery gid={gid} group={group} />
      </main>
    )
  }
  return <Round code={code} pid={pid} gid={gid} group={group} players={players} rounds={meta.rounds} />
}

async function addToSmallestGroup(code, pid) {
  let chosen = null
  const ok = await dbTransaction(`rooms/${code}/groups`, (groups) => {
    if (!groups) return groups
    const sizes = Object.entries(groups).map(([gid, g]) => [gid, Object.keys(g.members || {}).length])
    if (sizes.some(([gid]) => groups[gid].members?.[pid])) return undefined
    sizes.sort((a, b) => a[1] - b[1])
    chosen = sizes[0]?.[0] || 'g1'
    const g = groups[chosen] || { round: 0, members: {} }
    return {
      ...groups,
      [chosen]: { ...g, members: { ...(g.members || {}), [pid]: Date.now() } },
    }
  })
  if (ok && chosen) {
    await dbUpdate(`rooms/${code}/players/${pid}`, { group: chosen })
    await logEvent(code, 'late_join', { pid, gid: chosen })
  }
}

function NameEntry({ onJoin }) {
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  return (
    <main className="screen center">
      <h1 className="logo">Squiggle</h1>
      <form className="card stack" onSubmit={async (e) => {
        e.preventDefault()
        if (!name.trim()) return
        setBusy(true)
        await onJoin(name.trim().slice(0, 20))
      }}>
        <label htmlFor="name">Your name</label>
        <input id="name" value={name} maxLength={20} autoComplete="given-name"
          placeholder="First name or nickname" onChange={(e) => setName(e.target.value)} />
        <p className="muted small">Only your group sees it. It's never saved with the study data.</p>
        <button className="primary" disabled={busy || !name.trim()}>Join →</button>
      </form>
    </main>
  )
}

const nameOf = (players, pid) => players[pid]?.name || 'Someone'

function Round({ code, pid, gid, group, players, rounds }) {
  const r = group.round || 0
  const round = group.rounds?.[r]
  const st = roundState(round)
  const base = `rooms/${code}/groups/${gid}`
  const theme = themeFor(gid, r)

  // The first phone to get here sets up the round: who draws which strip.
  useEffect(() => {
    if (round?.slots) return
    const members = orderedMembers(group)
    dbTransaction(`${base}/rounds/${r}`, (cur) => {
      if (cur?.slots) return undefined
      return { ...(cur || {}), startedAt: Date.now(), slots: assignSlots(members, r) }
    }).then((ok) => ok && logEvent(code, 'round_start', { gid, r, size: members.length }))
  }, [round?.slots, base, r, group, code, gid])

  return (
    <main className="screen stack">
      <header className="round-head">
        <span>Monster {r + 1} of {rounds}</span>
        <span className="theme"><span aria-hidden="true">{theme.emoji}</span> {theme.word}</span>
      </header>
      <ul className="chips">
        {orderedMembers(group).map((m) => <li key={m} className={m === pid ? 'chip me' : 'chip'}>{nameOf(players, m)}</li>)}
      </ul>

      {st.phase === 'starting' && <p className="muted center">Getting paper ready…</p>}
      {st.phase === 'drawing' && (
        <Drawing key={r} code={code} base={base} pid={pid} gid={gid} r={r} round={round} st={st} theme={theme} />
      )}
      {st.phase === 'revealed' && (
        <Reveal code={code} base={base} gid={gid} r={r} round={round} players={players} pid={pid} last={r + 1 >= rounds} />
      )}
    </main>
  )
}

function Drawing({ code, base, pid, gid, r, round, st, theme }) {
  const shownAt = useRef(Date.now())
  const [busy, setBusy] = useState(false)
  const slot = round.slots[pid]
  const n = Object.keys(round.slots).length
  const mine = round.answers?.[pid]
  const seams = seamsFor(gid, r, n)

  async function submit(strokes) {
    setBusy(true)
    const ms = Date.now() - shownAt.current
    const answer = strokes ? { strokes, ms, at: Date.now() } : { pass: true, ms, at: Date.now() }
    await dbSet(`${base}/rounds/${r}/answers/${pid}`, answer)
    await logEvent(code, strokes ? 'draw_submit' : 'pass', {
      pid, gid, r, slot, ms,
      strokes: strokes ? strokes.length : 0,
      ink: strokes ? inkLength(strokes) : 0,
      colors: strokes ? new Set(strokes.map((s) => s.c)).size : 0,
    })
  }

  async function revealNow() {
    await dbUpdate(`${base}/rounds/${r}`, { forcedReveal: true })
    await logEvent(code, 'force_reveal', { pid, gid, r, answered: st.answered.length, expected: st.expected.length })
  }

  if (slot === undefined) {
    return (
      <div className="card center stack">
        <Critter />
        <p>You'll join from the next monster. Watch along!</p>
        <p className="big">{st.answered.length} / {st.expected.length} done</p>
      </div>
    )
  }

  if (mine) {
    return (
      <div className="card center stack">
        <Critter color="#f2b705" />
        <p className="big">{st.answered.length} / {st.expected.length} done</p>
        <p className="muted">No peeking. Wait for the reveal!</p>
        {st.majority && !st.all && <button onClick={revealNow}>Reveal now</button>}
      </div>
    )
  }

  return (
    <section className="stack">
      <div className="draw-head">
        <PartDiagram n={n} slot={slot} />
        <p className="hint">
          Draw the <strong>{partName(n, slot).toLowerCase()}</strong> of a {theme.emoji} monster.
          {n > 1 && <> Start your lines on the <span className="dot-icon" aria-hidden="true" /> dots.</>}
        </p>
      </div>
      <DrawPad
        top={slot > 0 ? seams[slot - 1] : null}
        bottom={slot < n - 1 ? seams[slot] : null}
        busy={busy}
        onDone={submit}
        onPass={() => submit(null)}
      />
    </section>
  )
}

function Reveal({ code, base, gid, r, round, players, pid, last }) {
  const n = Object.keys(round.slots).length
  const order = Object.entries(round.slots).sort((a, b) => a[1] - b[1])
  const shown = round.credits || {}
  const ready = Object.keys(round.ready || {})
  const need = Math.ceil(n / 2)
  const imReady = !!round.ready?.[pid]

  // Move on once a majority is ready, so one quick tap can't cut off everyone else's laugh.
  useEffect(() => {
    if (ready.length < need) return
    dbTransaction(`${base}/round`, (cur) => {
      if (cur === null && r > 0) return cur
      return (cur || 0) === r ? r + 1 : undefined
    }).then((ok) => ok && logEvent(code, 'next_round', { gid, r, ready: ready.length }))
  }, [ready.length, need, base, r, code, gid])

  async function flip(slot) {
    if (shown[slot]) return
    await dbUpdate(`${base}/rounds/${r}/credits`, { [slot]: true })
    await logEvent(code, 'credit_reveal', { pid, gid, r, slot })
  }

  async function markReady() {
    await dbUpdate(`${base}/rounds/${r}/ready`, { [pid]: true })
    await logEvent(code, 'ready', { pid, gid, r })
  }

  const allShown = order.every(([, sl]) => shown[sl])
  const empty = !hasDrawing(round)

  return (
    <section className="stack center">
      <h2 className="hand big-title">Ta-da!</h2>
      <p className="cue">Put one phone in the middle 👀</p>
      <Monster round={round} width="100%" />
      {empty ? <p className="hand big">Everyone skipped this one 😅 Next!</p> : (
        <p className="hand big">{allShown ? 'Give it a name together!' : 'Who drew what? Point, then tap to check'}</p>
      )}
      {!empty && <div className="credit-cards">
        {order.map(([p, sl]) => (
          <button key={sl} type="button" className={shown[sl] ? 'credit flipped' : 'credit'} onClick={() => flip(sl)}>
            <span className="part">{partName(n, sl)}</span>
            <span className="who">{shown[sl] ? nameOf(players, p) : '❓'}</span>
          </button>
        ))}
      </div>}
      {imReady ? (
        <p className="muted">Ready · waiting for {Math.max(0, need - ready.length)} more <span className="dots-inline">{'●'.repeat(ready.length)}{'○'.repeat(Math.max(0, n - ready.length))}</span></p>
      ) : (
        <button className="primary wide" onClick={markReady}>
          {last ? 'We\'re done ✓' : 'Ready for the next one →'}
          {ready.length > 0 && <span className="small"> ({ready.length}/{n})</span>}
        </button>
      )}
    </section>
  )
}

function Gallery({ gid, group }) {
  const monsters = Object.entries(group.rounds || {}).filter(([, rd]) => hasDrawing(rd))
  return (
    <div className="gallery">
      {monsters.map(([r, rd]) => (
        <figure key={r} className="card">
          <Monster round={rd} animate={false} width="100%" />
          <figcaption className="muted small">{themeFor(gid, Number(r)).emoji} Monster {Number(r) + 1}</figcaption>
        </figure>
      ))}
    </div>
  )
}

// Room-wide finale: everyone votes for a favourite monster. Groups compete, people don't.
function Vote({ code, pid, gid, groups }) {
  const [mine, setMine] = useState(undefined)
  useEffect(() => dbListen(`rooms/${code}/votes/${pid}`, setMine), [code, pid])
  const all = Object.entries(groups).flatMap(([g, grp]) => Object.entries(grp.rounds || {})
    .filter(([, rd]) => hasDrawing(rd))
    .map(([r, rd]) => ({ key: `${g}:${r}`, g, r: Number(r), rd })))

  async function vote(m) {
    await dbSet(`rooms/${code}/votes/${pid}`, m.key)
    await logEvent(code, 'vote', { pid, gid, for: m.key, own: m.g === gid })
  }

  return (
    <main className="screen stack center">
      <h2 className="hand big-title">Monster parade 🏆</h2>
      <p className="hand big">{mine ? 'Vote in! Look at the big screen 👀' : 'Tap your favourite monster'}</p>
      <div className="gallery">
        {all.map((m) => (
          <button key={m.key} type="button" className={mine === m.key ? 'card vote on' : 'card vote'} onClick={() => vote(m)}>
            <Monster round={m.rd} animate={false} width="100%" />
            <span className="small">Group {m.g.slice(1)}{m.g === gid ? ' (yours)' : ''} · {themeFor(m.g, m.r).emoji}</span>
          </button>
        ))}
      </div>
    </main>
  )
}

function Finale({ code, pid, gid, group, players }) {
  const [done, setDone] = useState(null)
  const logged = useRef(false)
  useEffect(() => {
    if (!logged.current) { logged.current = true; logEvent(code, 'roster_view', { pid, gid }) }
    dbGet(`rooms/${code}/survey/${pid}`).then((s) => setDone(!!s))
  }, [code, pid, gid])

  return (
    <main className="screen stack">
      <h2 className="hand big-title">Your monsters</h2>
      <Gallery gid={gid} group={group} />
      <div className="card stack">
        <p className="hand big">Made with</p>
        <ul className="chips">
          {orderedMembers(group).map((m) => <li key={m} className={m === pid ? 'chip me' : 'chip'}>{nameOf(players, m)}</li>)}
        </ul>
        <p className="muted small">Screenshot this so you remember who you met.</p>
      </div>
      {done === false && <Survey code={code} pid={pid} gid={gid} groupSize={orderedMembers(group).length} onDone={() => setDone(true)} />}
      {done && <p className="card center">Thanks! You can close this page.</p>}
    </main>
  )
}

const FACES = ['😣', '🙁', '😐', '🙂', '😄']

function Faces({ value, onPick }) {
  return (
    <div className="scale">
      {FACES.map((f, i) => (
        <button type="button" key={f} className={value === i + 1 ? 'on' : ''} aria-label={`${i + 1} of 5`} onClick={() => onPick(i + 1)}>
          <span className="face">{f}</span><span className="small">{i + 1}</span>
        </button>
      ))}
    </div>
  )
}

function Survey({ code, pid, gid, groupSize, onDone }) {
  const [a, setA] = useState({ comfort: 0, again: 0, l1: '', vsBefore: '', comment: '' })
  const set = (k, v) => setA((s) => ({ ...s, [k]: v }))
  const ready = a.comfort && a.again && a.l1 && a.vsBefore

  async function submit(e) {
    e.preventDefault()
    await dbSet(`rooms/${code}/survey/${pid}`, { ...a, comment: a.comment.slice(0, 300), gid, groupSize, at: Date.now() })
    await logEvent(code, 'survey_submit', { pid, gid })
    onDone()
  }

  return (
    <form className="card stack survey" onSubmit={submit}>
      <h3 className="hand">4 quick questions <span className="muted small">(anonymous)</span></h3>
      <fieldset>
        <legend>How comfortable did you feel?</legend>
        <Faces value={a.comfort} onPick={(v) => set('comfort', v)} />
      </fieldset>
      <fieldset>
        <legend>Play this at a club meeting?</legend>
        <Faces value={a.again} onPick={(v) => set('again', v)} />
      </fieldset>
      <fieldset>
        <legend>Compared with other icebreakers…</legend>
        <div className="choices">{[['Less awkward', '😌'], ['About the same', '😐'], ['More awkward', '😬']].map(([v, f]) => (
          <button type="button" key={v} className={a.vsBefore === v ? 'on' : ''} onClick={() => set('vsBefore', v)}>{f} {v}</button>
        ))}</div>
      </fieldset>
      <fieldset>
        <legend>Is English your first language?</legend>
        <div className="choices row3">{['Yes', 'No', 'Prefer not to say'].map((v) => (
          <button type="button" key={v} className={a.l1 === v ? 'on' : ''} onClick={() => set('l1', v)}>{v}</button>
        ))}</div>
      </fieldset>
      <label>Anything awkward? (optional)
        <textarea rows={2} maxLength={300} value={a.comment} onChange={(e) => set('comment', e.target.value)} />
      </label>
      <button className="primary" disabled={!ready}>Send</button>
    </form>
  )
}
