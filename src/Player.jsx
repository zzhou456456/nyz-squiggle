import { useEffect, useRef, useState } from 'react'
import { dbGet, dbListen, dbSet, dbTransaction, dbUpdate, logEvent } from './db'
import { chooserFor, matchBuckets, newId, orderedMembers, roundState } from './game'
import { DEPTHS, promptOptions } from './prompts'

const pidKey = (code) => `samepage:${code}`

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
        <h2>You're in, {me.name}!</h2>
        <p className="muted">{n === 1 ? 'Waiting for others to join…' : `${n} people here. Waiting for the host to start.`}</p>
        <div className="card rules">
          <p>You'll play in a small group. Each round, everyone types an answer to the same prompt.</p>
          <p><strong>Goal: write the same answer as someone else in your group.</strong></p>
          <p className="muted small">No timer. You can always pass.</p>
        </div>
      </main>
    )
  }

  const gid = me.group
  const group = groups[gid]
  if (meta.status === 'ended' || (group.round || 0) >= meta.rounds) {
    return <Finale code={code} pid={pid} gid={gid} group={group} players={players} />
  }
  return <Round code={code} pid={pid} gid={gid} group={group} players={players} rounds={meta.rounds} />
}

async function addToSmallestGroup(code, pid) {
  let chosen = null
  const ok = await dbTransaction(`rooms/${code}/groups`, (groups) => {
    const all = groups || {}
    const sizes = Object.entries(all).map(([gid, g]) => [gid, Object.keys(g.members || {}).length])
    if (sizes.some(([gid]) => all[gid].members?.[pid])) return undefined
    sizes.sort((a, b) => a[1] - b[1])
    chosen = sizes[0]?.[0] || 'g1'
    const g = all[chosen] || { round: 0, members: {} }
    g.members = { ...(g.members || {}), [pid]: Date.now() }
    return { ...all, [chosen]: g }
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
      <h1 className="logo">SamePage</h1>
      <form className="card stack" onSubmit={async (e) => {
        e.preventDefault()
        if (!name.trim()) return
        setBusy(true)
        await onJoin(name.trim().slice(0, 20))
      }}>
        <label htmlFor="name">What should your group call you?</label>
        <input id="name" value={name} maxLength={20} autoComplete="given-name"
          placeholder="First name or nickname" onChange={(e) => setName(e.target.value)} />
        <p className="muted small">Only your group sees this. It is not saved with the study data.</p>
        <button className="primary" disabled={busy || !name.trim()}>Join</button>
      </form>
    </main>
  )
}

const nameOf = (players, pid) => players[pid]?.name || 'Someone'

function matchesSoFar(group, upTo) {
  let n = 0
  for (let r = 0; r < upTo; r++) {
    if (matchBuckets(group.rounds?.[r]?.answers)[0]?.length >= 2) n++
  }
  return n
}

function Round({ code, pid, gid, group, players, rounds }) {
  const r = group.round || 0
  const round = group.rounds?.[r]
  const st = roundState(round)
  const members = orderedMembers(group)
  const base = `rooms/${code}/groups/${gid}`

  return (
    <main className="screen stack">
      <header className="round-head">
        <span>Group {gid.slice(1)}</span>
        <span>Round {r + 1} of {rounds}</span>
        <span>{matchesSoFar(group, r)} {matchesSoFar(group, r) === 1 ? 'match' : 'matches'}</span>
      </header>
      <ul className="chips">
        {members.map((m) => <li key={m} className={m === pid ? 'chip me' : 'chip'}>{nameOf(players, m)}</li>)}
      </ul>

      {st.phase === 'picking' && (
        <Picking key={r} code={code} base={base} pid={pid} gid={gid} r={r} group={group} players={players} />
      )}
      {st.phase === 'answering' && (
        <Answering key={r} code={code} base={base} pid={pid} gid={gid} r={r} round={round} st={st} />
      )}
      {st.phase === 'revealed' && (
        <Reveal code={code} base={base} gid={gid} r={r} round={round} players={players} pid={pid} last={r + 1 >= rounds} />
      )}
    </main>
  )
}

function Picking({ code, base, pid, gid, r, group, players }) {
  const chooser = chooserFor(group, r)
  const mine = chooser === pid
  const [override, setOverride] = useState(false)
  const [canOverride, setCanOverride] = useState(false)

  useEffect(() => {
    const t = setTimeout(() => setCanOverride(true), 15000)
    return () => clearTimeout(t)
  }, [])

  async function pick(opt) {
    const committed = await dbTransaction(`${base}/rounds/${r}`, (cur) => {
      if (cur?.prompt) return undefined
      return {
        ...(cur || {}),
        prompt: opt,
        startedAt: Date.now(),
        expected: Object.fromEntries(orderedMembers(group).map((m) => [m, true])),
      }
    })
    if (committed) await logEvent(code, 'prompt_pick', { pid, gid, r, depth: opt.depth, byChooser: mine })
  }

  if (mine || override) {
    return (
      <section className="stack">
        <h2>Pick this round's prompt</h2>
        <p className="muted">Choose whichever feels right for your group.</p>
        {promptOptions(gid, r).map((opt) => (
          <button key={opt.depth} className="option" onClick={() => pick(opt)}>
            <span className={`depth depth-${opt.depth}`}>{opt.depth}</span>
            {opt.text}
          </button>
        ))}
      </section>
    )
  }
  return (
    <section className="card center stack">
      <p>{nameOf(players, chooser)} is picking a prompt…</p>
      {canOverride && <button className="link" onClick={() => setOverride(true)}>Pick one instead</button>}
    </section>
  )
}

function Answering({ code, base, pid, gid, r, round, st }) {
  const shownAt = useRef(Date.now())
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const expected = st.expected.includes(pid)
  const mine = round.answers?.[pid]

  async function submit(pass) {
    setBusy(true)
    const ms = Date.now() - shownAt.current
    const answer = pass ? { pass: true, ms, at: Date.now() } : { text: text.trim().slice(0, 40), ms, at: Date.now() }
    await dbSet(`${base}/rounds/${r}/answers/${pid}`, answer)
    await logEvent(code, pass ? 'pass' : 'submit', {
      pid, gid, r, depth: round.prompt.depth, ms, chars: pass ? 0 : answer.text.length,
    })
  }

  async function revealNow() {
    await dbUpdate(`${base}/rounds/${r}`, { forcedReveal: true })
    await logEvent(code, 'force_reveal', { pid, gid, r, answered: st.answered.length, expected: st.expected.length })
  }

  return (
    <section className="stack">
      <div className="card prompt">
        <span className={`depth depth-${round.prompt.depth}`}>{round.prompt.depth}</span>
        <h2>{round.prompt.text}</h2>
      </div>
      {expected && !mine ? (
        <form className="stack" onSubmit={(e) => { e.preventDefault(); if (text.trim()) submit(false) }}>
          <input value={text} maxLength={40} autoFocus placeholder="Your answer"
            onChange={(e) => setText(e.target.value)} aria-label="Your answer" />
          <p className="muted small">Try to write what you think others will write.</p>
          <button className="primary" disabled={busy || !text.trim()}>Lock it in</button>
          <button type="button" className="link" disabled={busy} onClick={() => submit(true)}>Pass this one</button>
        </form>
      ) : (
        <div className="card center stack">
          {!expected && <p>You'll join in from the next round. Watch along!</p>}
          <p className="big">{st.answered.length} of {st.expected.length} in</p>
          {expected && st.majority && !st.all && (
            <button onClick={revealNow}>Reveal now</button>
          )}
        </div>
      )}
    </section>
  )
}

function Reveal({ code, base, gid, r, round, players, pid, last }) {
  const buckets = matchBuckets(round.answers)
  const matched = buckets.filter((b) => b.length >= 2)
  const singles = buckets.filter((b) => b.length < 2).flat()
  const passed = Object.entries(round.answers || {}).filter(([, a]) => a.pass).map(([p]) => p)
  const text = (p) => round.answers[p].text

  async function next() {
    const committed = await dbTransaction(`${base}/round`, (cur) => ((cur || 0) === r ? r + 1 : undefined))
    if (committed) await logEvent(code, 'next_round', { pid, gid, r })
  }

  return (
    <section className="stack">
      <div className="card prompt">
        <span className={`depth depth-${round.prompt.depth}`}>{round.prompt.depth}</span>
        <h2>{round.prompt.text}</h2>
      </div>
      {matched.length > 0 ? (
        matched.map((b) => (
          <div key={b.join()} className="card match">
            <p className="big">Match! “{text(b[0])}”</p>
            <p>{b.map((p) => nameOf(players, p)).join(' & ')}</p>
          </div>
        ))
      ) : (
        <div className="card"><p className="big">No match this time.</p><p className="muted">Whose answer was closest? Talk it out.</p></div>
      )}
      {singles.length > 0 && (
        <ul className="answers">
          {singles.map((p) => <li key={p}><strong>{nameOf(players, p)}</strong> {text(p)}</li>)}
        </ul>
      )}
      {passed.length > 0 && <p className="muted small">Passed: {passed.map((p) => nameOf(players, p)).join(', ')}</p>}
      <button className="primary" onClick={next}>{last ? 'Finish' : 'Next round'}</button>
    </section>
  )
}

// One thing about each groupmate, taken from what they already typed (deepest prompt first).
function oneThing(group, pid) {
  let best = null
  Object.values(group.rounds || {}).forEach((round) => {
    const a = round.answers?.[pid]
    if (!a || a.pass || !round.prompt) return
    const d = DEPTHS.indexOf(round.prompt.depth)
    if (!best || d >= best.d) best = { d, text: a.text, prompt: round.prompt.text }
  })
  return best
}

function Finale({ code, pid, gid, group, players }) {
  const others = orderedMembers(group).filter((m) => m !== pid)
  const [done, setDone] = useState(null)

  useEffect(() => {
    logEvent(code, 'roster_view', { pid, gid })
    dbGet(`rooms/${code}/survey/${pid}`).then((s) => setDone(!!s))
  }, [code, pid, gid])

  return (
    <main className="screen stack">
      <h2>Your group today</h2>
      <p className="muted">Screenshot this so you remember who you met.</p>
      <ul className="roster">
        {others.map((m) => {
          const t = oneThing(group, m)
          return (
            <li key={m} className="card">
              <p className="big">{nameOf(players, m)}</p>
              {t && <p>said “{t.text}” to <em>{t.prompt.toLowerCase()}</em></p>}
            </li>
          )
        })}
      </ul>
      {done === false && <Survey code={code} pid={pid} gid={gid} groupSize={others.length + 1} onDone={() => setDone(true)} />}
      {done && <p className="card center">Thanks! You can close this page.</p>}
    </main>
  )
}

const SCALE = [1, 2, 3, 4, 5]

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
      <h3>4 quick questions (anonymous)</h3>
      <fieldset>
        <legend>How comfortable did you feel during the game?</legend>
        <div className="scale">{SCALE.map((n) => (
          <button type="button" key={n} className={a.comfort === n ? 'on' : ''} onClick={() => set('comfort', n)}>{n}</button>
        ))}</div>
        <div className="scale-labels"><span>Very uncomfortable</span><span>Very comfortable</span></div>
      </fieldset>
      <fieldset>
        <legend>Would you want to play this at a club meeting?</legend>
        <div className="scale">{SCALE.map((n) => (
          <button type="button" key={n} className={a.again === n ? 'on' : ''} onClick={() => set('again', n)}>{n}</button>
        ))}</div>
        <div className="scale-labels"><span>Not at all</span><span>Definitely</span></div>
      </fieldset>
      <fieldset>
        <legend>Compared with icebreakers you've done before, this was…</legend>
        <div className="choices">{['Less awkward', 'About the same', 'More awkward'].map((v) => (
          <button type="button" key={v} className={a.vsBefore === v ? 'on' : ''} onClick={() => set('vsBefore', v)}>{v}</button>
        ))}</div>
      </fieldset>
      <fieldset>
        <legend>Is English your first language?</legend>
        <div className="choices">{['Yes', 'No', 'Prefer not to say'].map((v) => (
          <button type="button" key={v} className={a.l1 === v ? 'on' : ''} onClick={() => set('l1', v)}>{v}</button>
        ))}</div>
      </fieldset>
      <label>Anything that felt awkward? (optional)
        <textarea rows={2} maxLength={300} value={a.comment} onChange={(e) => set('comment', e.target.value)} />
      </label>
      <button className="primary" disabled={!ready}>Send</button>
    </form>
  )
}
