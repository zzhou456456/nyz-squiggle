import { useEffect, useRef, useState } from 'react'
import { DEFAULT_FLAGS, dbGet, dbListen, dbSet, dbTransaction, dbUpdate, logEvent } from './db'
import {
  assignSlots, countBingos, generateBingoBoard, hasDrawing, inkLength, newId,
  orderedMembers, partName, roundState, seamsFor, themeFor, verifyBingoClaim,
} from './game'
import { Critter, Monster, PartDiagram } from './doodles'
import DrawPad from './DrawPad'
import HowToPlay from './HowToPlay'
import SponsorBanner from './SponsorBanner'

const pidKey = (code) => `squiggle:${code}`

export default function Player({ code, onLeave }) {
  const [pid, setPid] = useState(() => localStorage.getItem(pidKey(code)))
  const [meta, setMeta] = useState(undefined)
  const [players, setPlayers] = useState({})
  const [groups, setGroups] = useState({})
  const [bingo, setBingo] = useState({})
  const [flags, setFlags] = useState(DEFAULT_FLAGS)

  useEffect(() => {
    const offs = [
      dbListen(`rooms/${code}/meta`, setMeta),
      dbListen(`rooms/${code}/players`, (v) => setPlayers(v || {})),
      dbListen(`rooms/${code}/groups`, (v) => setGroups(v || {})),
      dbListen(`rooms/${code}/bingo`, (v) => setBingo(v || {})),
      dbListen('config/flags', (v) => setFlags({ ...DEFAULT_FLAGS, ...(v || {}) })),
    ]
    return () => offs.forEach((off) => off())
  }, [code])

  const me = pid ? players[pid] : null
  const mode = meta?.mode || 'squiggle'

  // Squiggle late-joiner: anyone who arrives after start goes to the smallest group.
  useEffect(() => {
    if (mode !== 'squiggle' || !me || me.group || meta?.status !== 'playing') return
    addToSmallestGroup(code, pid)
  }, [mode, me, meta?.status, code, pid])

  // Bingo late-joiner: generate a board automatically if game is already playing and facts are submitted.
  useEffect(() => {
    if (mode !== 'bingo' || !me || meta?.status !== 'playing') return
    if (!bingo?.facts?.[pid] || bingo?.boards?.[pid]) return
    const boxCount = Number(meta.bingoBoxes) || 9
    const cells = generateBingoBoard(pid, players, bingo.facts, boxCount)
    dbSet(`rooms/${code}/bingo/boards/${pid}`, { cells, claims: {}, bingos: 0 })
    dbUpdate(`rooms/${code}/players/${pid}`, { group: 'bingo' })
  }, [mode, me, meta?.status, meta?.bingoBoxes, bingo?.facts, bingo?.boards, players, code, pid])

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

  // Screen 1: Nickname Entry
  if (!pid || !me) {
    if (meta.status === 'ended') {
      return (
        <main className="screen center stack">
          <p>This game has already ended.</p>
          <button onClick={onLeave}>Join another room</button>
        </main>
      )
    }
    return (
      <NameEntry
        mode={mode}
        existingNames={Object.values(players).map((p) => p.name)}
        onJoin={async (name) => {
          const id = newId()
          await dbSet(`rooms/${code}/players/${id}`, { name, joinedAt: Date.now() })
          await logEvent(code, 'join', { pid: id, mode, late: meta.status === 'playing' })
          localStorage.setItem(pidKey(code), id)
          setPid(id)
        }}
      />
    )
  }

  // Determine which sponsor banner placement (if any) is enabled on this player's screen
  let adPlacement = null
  if (meta.status === 'ended' || meta.status === 'parade') {
    if (flags.adPlayerEnd) adPlacement = 'player_end'
  } else if (
    meta.status === 'lobby'
    || (mode === 'bingo' && (!bingo?.facts?.[pid] || !bingo?.boards?.[pid]))
    || (mode === 'squiggle' && (!me.group || !groups[me.group]))
  ) {
    if (flags.adPlayerLobby) adPlacement = 'player_lobby'
  } else if (flags.adPlayerGame) {
    adPlacement = 'player_game'
  }

  const wrap = (content) => (
    <>
      {adPlacement && (
        <div className="player-ad-wrap">
          <SponsorBanner code={code} placement={adPlacement} compact />
        </div>
      )}
      {content}
    </>
  )

  // ---------- SOCIAL BINGO FLOW ----------
  if (mode === 'bingo') {
    const myFacts = bingo?.facts?.[pid]
    const myBoard = bingo?.boards?.[pid]

    if (meta.status === 'ended') {
      return wrap(<BingoFinale code={code} pid={pid} myBoard={myBoard} players={players} onLeave={onLeave} />)
    }

    if (meta.status === 'parade') {
      const winners = Object.entries(bingo?.winners || {})
        .sort((a, b) => a[1].at - b[1].at)
        .map(([, w]) => w)
      return wrap(
        <main className="screen stack center">
          <h2 className="hand big-title">Game Over</h2>
          <div className="card stack winner-board">
            <h3 className="hand winner-title">Winner</h3>
            {winners.length === 0 ? (
              <p className="muted">No winners yet.</p>
            ) : (
              <ol className="winner-list">
                {winners.map((w, i) => (
                  <li key={i} className="winner-slot">
                    <span className="winner-rank">#{i + 1}</span>
                    <strong>{w.name}</strong>
                  </li>
                ))}
              </ol>
            )}
          </div>
          <p className="muted small">Waiting for host to open the post-game survey…</p>
        </main>
      )
    }

    // Screen 2: Tell us three fun facts about you
    if (!myFacts) {
      return wrap(
        <BingoFactsEntry
          onSubmit={async (facts) => {
            await dbSet(`rooms/${code}/bingo/facts/${pid}`, facts)
            await logEvent(code, 'bingo_facts_submit', { pid, count: facts.length })
          }}
        />
      )
    }

    // Screen 3: Loading / generating a bingo for you...
    if (meta.status === 'lobby' || !myBoard) {
      return wrap(
        <main className="screen center stack">
          <div className="spinner" aria-hidden="true" />
          <h2 className="hand big-title">loading</h2>
          <p className="hand big">generating a bingo for you...</p>
          <p className="muted small">Waiting for everyone to finish entering their 3 fun facts</p>
        </main>
      )
    }

    // Screens 4, 5, and 6: Interactive Bingo Board + Claim Modal + Congrats Screen
    return wrap(
      <BingoPlay
        code={code}
        pid={pid}
        me={me}
        meta={meta}
        players={players}
        factsByPid={bingo?.facts || {}}
        board={myBoard}
        winners={bingo?.winners || {}}
        useQuickTags={flags.quickSelectTags}
      />
    )
  }

  // ---------- SQUIGGLE FLOW ----------
  if (meta.status === 'lobby' || !me.group || !groups[me.group]) {
    const n = Object.keys(players).length
    return wrap(
      <main className="screen center stack">
        <p className="muted small">Room {code}</p>
        <Critter />
        <h2 className="hand">You're in, {me.name}!</h2>
        <p className="muted">{n === 1 ? 'Waiting for others…' : `${n} people here · waiting for the host`}</p>
        <HowToPlay mode="squiggle" />
      </main>
    )
  }

  const gid = me.group
  const group = groups[gid]
  if (meta.status === 'ended') {
    return wrap(<Finale code={code} pid={pid} gid={gid} group={group} players={players} onLeave={onLeave} />)
  }
  if (meta.status === 'parade') {
    return wrap(<Vote code={code} pid={pid} gid={gid} groups={groups} />)
  }
  if ((group.round || 0) >= meta.rounds) {
    return wrap(
      <main className="screen stack center">
        <h2 className="hand big-title">All done!</h2>
        <p className="muted">Waiting for the other groups. Then: the monster parade on the big screen 🏆</p>
        <Gallery gid={gid} group={group} />
      </main>
    )
  }
  return wrap(<Round code={code} pid={pid} gid={gid} group={group} players={players} rounds={meta.rounds} />)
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

function NameEntry({ mode, existingNames = [], onJoin }) {
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  async function handleJoin(e) {
    e.preventDefault()
    const trimmed = name.trim().slice(0, 20)
    if (!trimmed) return
    const taken = existingNames.some((n) => n?.trim().toLowerCase() === trimmed.toLowerCase())
    if (taken) {
      setErr(`"${trimmed}" is already in the room! Add a last initial (e.g., ${trimmed} B).`)
      return
    }
    setBusy(true)
    await onJoin(trimmed)
  }

  if (mode === 'bingo') {
    return (
      <main className="screen center stack">
        <h1 className="logo">Social<br />Bingo</h1>
        <form className="card stack" onSubmit={handleJoin}>
          <div className="inline-input">
            <input
              id="name"
              value={name}
              maxLength={20}
              autoComplete="given-name"
              placeholder="your nickname"
              onChange={(e) => { setName(e.target.value); setErr('') }}
            />
            <button type="submit" className="primary arrow-submit" disabled={busy || !name.trim()} aria-label="Move on">
              →
            </button>
          </div>
          {err && <p className="error small">{err}</p>}
        </form>
      </main>
    )
  }

  return (
    <main className="screen center">
      <h1 className="logo">Squiggle</h1>
      <form className="card stack" onSubmit={handleJoin}>
        <label htmlFor="name">Your name</label>
        <input id="name" value={name} maxLength={20} autoComplete="given-name"
          placeholder="First name or nickname" onChange={(e) => { setName(e.target.value); setErr('') }} />
        {err && <p className="error small">{err}</p>}
        <p className="muted small">Only your group sees it. It's never saved with the study data.</p>
        <button className="primary" disabled={busy || !name.trim()}>Join →</button>
      </form>
    </main>
  )
}

// Screen 2: Tell us three fun facts about you (requires 3 non-empty, distinct facts)
function BingoFactsEntry({ onSubmit }) {
  const [f1, setF1] = useState('')
  const [f2, setF2] = useState('')
  const [f3, setF3] = useState('')
  const [busy, setBusy] = useState(false)

  const c1 = f1.trim()
  const c2 = f2.trim()
  const c3 = f3.trim()
  const allFilled = Boolean(c1 && c2 && c3)
  const uniqueCount = new Set([c1.toLowerCase(), c2.toLowerCase(), c3.toLowerCase()].filter(Boolean)).size
  const hasDuplicates = allFilled && uniqueCount < 3
  const ready = allFilled && !hasDuplicates

  async function handleSubmit(e) {
    e.preventDefault()
    if (!ready) return
    setBusy(true)
    await onSubmit([c1, c2, c3])
  }

  return (
    <main className="screen stack">
      <h2 className="hand big-title">Tell us three fun facts about you</h2>
      <form className="card stack" onSubmit={handleSubmit}>
        <input
          value={f1}
          maxLength={60}
          placeholder="Fun fact 1"
          onChange={(e) => setF1(e.target.value)}
        />
        <input
          value={f2}
          maxLength={60}
          placeholder="Fun fact 2"
          onChange={(e) => setF2(e.target.value)}
        />
        <input
          value={f3}
          maxLength={60}
          placeholder="Fun fact 3"
          onChange={(e) => setF3(e.target.value)}
        />
        {hasDuplicates && (
          <p className="error small center-text">Please enter three different fun facts!</p>
        )}
        <button className="primary" disabled={busy || !ready}>
          {busy ? 'Saving…' : 'Submit facts →'}
        </button>
      </form>
    </main>
  )
}

// Screens 4, 5, and 6: Bingo Grid, Claim/Unclaim Modal (Quick-Select Tags or Typing), and Congrats Overlay
function BingoPlay({ code, pid, me, meta, players, factsByPid, board, winners, useQuickTags }) {
  const [selectedIdx, setSelectedIdx] = useState(null)
  const [typedName, setTypedName] = useState('')
  const [error, setError] = useState('')
  const [congratsCount, setCongratsCount] = useState(null)
  const openedAt = useRef(null)

  const cells = board.cells || []
  const claims = board.claims || {}
  const boxCount = cells.length || 9
  const dim = Math.max(1, Math.round(Math.sqrt(boxCount)))
  const targetBingos = Number(meta.bingoTarget) || 1
  const currentBingos = board.bingos || 0

  const peerEntries = Object.entries(players || {})
  const soloTest = peerEntries.length === 1 && peerEntries[0][0] === pid
  const tagOptions = peerEntries
    .filter(([id]) => soloTest || id !== pid)
    .sort((a, b) => (a[1].name || '').localeCompare(b[1].name || ''))

  function openSquare(idx) {
    openedAt.current = Date.now()
    setSelectedIdx(idx)
    setTypedName(claims[idx]?.byName || '')
    setError('')
    logEvent(code, 'bingo_square_open', { pid, idx, method: useQuickTags ? 'tags' : 'typing' })
  }

  async function submitClaim(candidateName, method) {
    if (selectedIdx === null) return
    const cell = cells[selectedIdx]
    const ms = openedAt.current ? Date.now() - openedAt.current : null
    const check = verifyBingoClaim(cell, candidateName, players, pid, factsByPid)

    if (!check.ok) {
      setError(check.reason)
      await logEvent(code, 'bingo_claim_fail', { pid, idx: selectedIdx, ms, method })
      return
    }

    const nextClaims = {
      ...claims,
      [selectedIdx]: {
        byName: check.matchedName,
        matchedPid: check.matchedPid,
        at: Date.now(),
      },
    }
    const nextBingos = countBingos(nextClaims, boxCount)

    await dbUpdate(`rooms/${code}/bingo/boards/${pid}`, {
      claims: nextClaims,
      bingos: nextBingos,
    })
    await logEvent(code, 'bingo_claim_success', {
      pid,
      idx: selectedIdx,
      bingos: nextBingos,
      ms,
      method,
    })

    if (nextBingos > currentBingos) {
      setCongratsCount(nextBingos)
      await logEvent(code, 'bingo_line_made', { pid, bingos: nextBingos })
    }

    if (nextBingos >= targetBingos && !winners[pid]) {
      await dbSet(`rooms/${code}/bingo/winners/${pid}`, {
        name: me.name,
        bingos: nextBingos,
        at: Date.now(),
      })
    }

    setSelectedIdx(null)
    setTypedName('')
    setError('')
  }

  async function handleFormClaim(e) {
    e.preventDefault()
    await submitClaim(typedName, 'typing')
  }

  async function handleUnclaim() {
    if (selectedIdx === null || !claims[selectedIdx]) return
    const nextClaims = { ...claims }
    delete nextClaims[selectedIdx]
    const nextBingos = countBingos(nextClaims, boxCount)

    await dbUpdate(`rooms/${code}/bingo/boards/${pid}`, {
      claims: nextClaims,
      bingos: nextBingos,
    })
    await logEvent(code, 'bingo_unclaim', {
      pid,
      idx: selectedIdx,
      bingos: nextBingos,
    })

    if (nextBingos < targetBingos && winners[pid]) {
      await dbSet(`rooms/${code}/bingo/winners/${pid}`, null)
    } else if (winners[pid]) {
      await dbUpdate(`rooms/${code}/bingo/winners/${pid}`, { bingos: nextBingos })
    }

    setSelectedIdx(null)
    setTypedName('')
    setError('')
  }

  // Screen 6: If bingo celebration view
  if (congratsCount !== null) {
    return (
      <main className="screen center stack">
        <Critter size={96} color="#f2b705" />
        <h2 className="hand big-title">Congratz!</h2>
        <p className="hand big">You just made {congratsCount} bingo{congratsCount > 1 ? 's' : ''}!</p>
        <button className="primary" onClick={() => setCongratsCount(null)}>
          Back to board →
        </button>
      </main>
    )
  }

  return (
    <main className="screen stack">
      <header className="round-head">
        <span>Social Bingo ({me.name})</span>
        <span className="theme">🎯 {currentBingos} / {targetBingos} Bingo</span>
      </header>
      <p className="muted small center-text">Tap a box when you find the person who wrote it!</p>

      {/* Screen 4: N x N Bingo Grid */}
      <div
        className="bingo-grid"
        style={{ gridTemplateColumns: `repeat(${dim}, minmax(0, 1fr))` }}
      >
        {cells.map((cell, idx) => {
          const claimed = claims[idx]
          return (
            <button
              key={idx}
              type="button"
              className={claimed ? 'bingo-cell claimed' : 'bingo-cell'}
              onClick={() => openSquare(idx)}
            >
              <span className="bingo-fact">{cell.text}</span>
              {claimed && <span className="bingo-stamp">✓ {claimed.byName}</span>}
            </button>
          )
        })}
      </div>

      {/* Screen 5: Popup Modal when clicking a box */}
      {selectedIdx !== null && (
        <div className="modal-backdrop" onClick={() => setSelectedIdx(null)}>
          <div className="card stack modal-card" onClick={(e) => e.stopPropagation()}>
            <p className="hand big center-text">“{cells[selectedIdx]?.text}”</p>
            {useQuickTags ? (
              <div className="stack">
                <p className="muted small center-text">Tap the person who wrote this:</p>
                <div className="tag-grid">
                  {tagOptions.map(([id, p]) => (
                    <button
                      key={id}
                      type="button"
                      className={claims[selectedIdx]?.matchedPid === id ? 'tag-btn on' : 'tag-btn'}
                      onClick={() => submitClaim(p.name, 'tags')}
                    >
                      {p.name}
                    </button>
                  ))}
                </div>
                {error && <p className="error small center-text">{error}</p>}
                <div className="row" style={{ justifyContent: 'center' }}>
                  <button type="button" onClick={() => setSelectedIdx(null)}>Cancel</button>
                  {claims[selectedIdx] && (
                    <button type="button" onClick={handleUnclaim}>Unclaim</button>
                  )}
                </div>
              </div>
            ) : (
              <form className="stack" onSubmit={handleFormClaim}>
                <label htmlFor="claim-name" className="muted small center-text">
                  Put in the person's nickname!
                </label>
                <input
                  id="claim-name"
                  value={typedName}
                  maxLength={20}
                  autoFocus
                  placeholder="Name"
                  onChange={(e) => { setTypedName(e.target.value); setError('') }}
                />
                {error && <p className="error small center-text">{error}</p>}
                <div className="row">
                  <button type="button" onClick={() => setSelectedIdx(null)}>Cancel</button>
                  {claims[selectedIdx] && (
                    <button type="button" onClick={handleUnclaim}>
                      Unclaim square
                    </button>
                  )}
                  <button type="submit" className="primary" disabled={!typedName.trim()}>
                    {claims[selectedIdx] ? 'Update ✓' : 'Claim square ✓'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </main>
  )
}

function BingoFinale({ code, pid, myBoard, players, onLeave }) {
  const [done, setDone] = useState(null)
  const logged = useRef(false)
  const claims = Object.values(myBoard?.claims || {})
  const metNames = Array.from(new Set(claims.map((c) => c.byName).filter(Boolean)))

  useEffect(() => {
    if (!logged.current) {
      logged.current = true
      logEvent(code, 'roster_view', { pid, gid: 'bingo' })
    }
    dbGet(`rooms/${code}/survey/${pid}`).then((s) => setDone(!!s))
  }, [code, pid])

  return (
    <main className="screen stack">
      <h2 className="hand big-title">Your Social Bingo</h2>
      <div className="card stack">
        <p className="hand big">You made {myBoard?.bingos || 0} Bingo{(myBoard?.bingos || 0) === 1 ? '' : 's'}!</p>
        <p className="muted small">People you matched with:</p>
        <ul className="chips">
          {metNames.length ? metNames.map((n) => <li key={n} className="chip">{n}</li>) : <li className="muted small">No squares claimed</li>}
        </ul>
      </div>
      {done === false && (
        <Survey
          code={code}
          pid={pid}
          gid="bingo"
          groupSize={Object.keys(players || {}).length}
          onDone={() => setDone(true)}
        />
      )}
      {done && <p className="card center">Thanks! You can close this page.</p>}
      <button type="button" className="link" onClick={onLeave}>
        Leave room / Join another game
      </button>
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

function Finale({ code, pid, gid, group, players, onLeave }) {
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
      <button type="button" className="link" onClick={onLeave}>
        Leave room / Join another game
      </button>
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
  const [a, setA] = useState({
    comfort: 0,
    again: 0,
    l1: '',
    vsBefore: '',
    adNoticed: '',
    adDistracting: '',
    comment: '',
  })
  const set = (k, v) => setA((s) => ({ ...s, [k]: v }))
  const ready = a.comfort && a.again && a.l1 && a.vsBefore && a.adNoticed && (a.adNoticed === 'No' || a.adDistracting)

  async function submit(e) {
    e.preventDefault()
    await dbSet(`rooms/${code}/survey/${pid}`, { ...a, comment: a.comment.slice(0, 300), gid, groupSize, at: Date.now() })
    await logEvent(code, 'survey_submit', { pid, gid })
    onDone()
  }

  return (
    <form className="card stack survey" onSubmit={submit}>
      <h3 className="hand">Quick post-game survey <span className="muted small">(anonymous)</span></h3>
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
      <fieldset>
        <legend>Did you notice the sponsor banner?</legend>
        <div className="choices" style={{ gridTemplateColumns: '1fr 1fr' }}>
          {['Yes', 'No'].map((v) => (
            <button
              type="button"
              key={v}
              className={a.adNoticed === v ? 'on' : ''}
              onClick={() => setA((s) => ({ ...s, adNoticed: v, adDistracting: v === 'No' ? '' : s.adDistracting }))}
            >
              {v}
            </button>
          ))}
        </div>
      </fieldset>
      {a.adNoticed === 'Yes' && (
        <fieldset>
          <legend>How distracting was the sponsor banner?</legend>
          <div className="choices">
            {['Not at all', 'Slightly', 'Very distracting'].map((v) => (
              <button type="button" key={v} className={a.adDistracting === v ? 'on' : ''} onClick={() => set('adDistracting', v)}>
                {v}
              </button>
            ))}
          </div>
        </fieldset>
      )}
      <label>Anything awkward? (optional)
        <textarea rows={2} maxLength={300} value={a.comment} onChange={(e) => set('comment', e.target.value)} />
      </label>
      <button className="primary" disabled={!ready}>Send</button>
    </form>
  )
}