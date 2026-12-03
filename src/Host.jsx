import { useEffect, useRef, useState } from 'react'
import QRCode from 'qrcode'
import { DEFAULT_FLAGS, dbListen, dbTransaction, dbUpdate, logEvent } from './db'
import { generateBingoBoard, hasDrawing, joinUrl, makeGroups, roundState, themeFor } from './game'
import { Critter, Monster } from './doodles'
import { exportSession } from './export'
import HowToPlay from './HowToPlay'

// The shared screen. Carries the room code, rules, moderator setup, and live progress.
export default function Host({ code, onOpenDashboard }) {
  const [meta, setMeta] = useState(undefined)
  const [players, setPlayers] = useState({})
  const [groups, setGroups] = useState({})
  const [bingo, setBingo] = useState({})
  const [survey, setSurvey] = useState({})
  const [votes, setVotes] = useState({})
  const [flags, setFlags] = useState(DEFAULT_FLAGS)
  const [qr, setQr] = useState('')

  useEffect(() => {
    const offs = [
      dbListen(`rooms/${code}/meta`, setMeta),
      dbListen(`rooms/${code}/players`, (v) => setPlayers(v || {})),
      dbListen(`rooms/${code}/groups`, (v) => setGroups(v || {})),
      dbListen(`rooms/${code}/bingo`, (v) => setBingo(v || {})),
      dbListen(`rooms/${code}/survey`, (v) => setSurvey(v || {})),
      dbListen(`rooms/${code}/votes`, (v) => setVotes(v || {})),
      dbListen('config/flags', (v) => setFlags({ ...DEFAULT_FLAGS, ...(v || {}) })),
    ]
    QRCode.toDataURL(joinUrl(code), { margin: 1, width: 360 }).then(setQr)
    return () => offs.forEach((off) => off())
  }, [code])

  const mode = meta?.mode || 'squiggle'
  const playerCount = Object.keys(players).length
  const factsMap = bingo?.facts || {}
  const factsSubmittedCount = Object.keys(players).filter((pid) => (factsMap[pid] || []).length >= 3).length
  const allFactsReady = playerCount > 0 && factsSubmittedCount >= playerCount

  // Squiggle: dynamically cap group size options to the current number of participants (min 2, max 5)
  const maxGroupSize = Math.min(5, Math.max(2, playerCount))
  const groupSizeOptions = [2, 3, 4, 5].filter((n) => n <= maxGroupSize)
  const effectiveGroupSize = Math.min(Number(meta?.groupSize) || 3, maxGroupSize)

  // Default maxWinners to playerCount unless the moderator explicitly customized it
  const displayMaxWinners = meta?.customMaxWinners
    ? (meta.maxWinners ?? '')
    : Math.max(1, playerCount)
  const effectiveMaxWinners = Math.max(1, Number(displayMaxWinners) || Math.max(1, playerCount))
  const effectiveBingoTarget = Math.max(1, Number(meta?.bingoTarget) || 1)

  // Squiggle: When every group has finished its monsters, move to the parade automatically.
  const allDoneSquiggle = mode === 'squiggle' && meta?.status === 'playing'
    && Object.values(groups).length > 0
    && Object.values(groups).every((g) => (g.round || 0) >= meta.rounds)

  useEffect(() => {
    if (!allDoneSquiggle) return
    dbTransaction(`rooms/${code}/meta/status`, (cur) => {
      if (cur === null) return cur
      return cur === 'playing' ? 'parade' : undefined
    }).then((ok) => ok && logEvent(code, 'parade_start'))
  }, [allDoneSquiggle, code])

  // Social Bingo: When the target number of winners is reached, transition to Game Over ('parade' state).
  const winnersObj = bingo?.winners || {}
  const winnerList = Object.entries(winnersObj)
    .sort((a, b) => a[1].at - b[1].at)
    .map(([pid, w]) => ({ pid, ...w }))
  const targetWinners = Math.max(1, Number(meta?.maxWinners) || Math.max(1, playerCount))
  const allDoneBingo = mode === 'bingo' && meta?.status === 'playing' && winnerList.length >= targetWinners

  useEffect(() => {
    if (!allDoneBingo) return
    dbTransaction(`rooms/${code}/meta/status`, (cur) => {
      if (cur === null) return cur
      return cur === 'playing' ? 'parade' : undefined
    }).then((ok) => ok && logEvent(code, 'bingo_game_over', { winners: winnerList.length }))
  }, [allDoneBingo, code, winnerList.length])

  if (meta === undefined) return <main className="screen center"><p className="muted">Loading…</p></main>
  if (meta === null) return <main className="screen center"><p className="error">Room {code} does not exist.</p></main>

  const setting = (key, value) => dbUpdate(`rooms/${code}/meta`, { [key]: value })

  async function startSquiggle() {
    const split = makeGroups(Object.keys(players), effectiveGroupSize)
    const now = Date.now()
    const updates = {
      'meta/status': 'playing',
      'meta/startedAt': now,
      'meta/groupSize': effectiveGroupSize,
      'meta/flags': flags,
    }
    split.forEach((pids, i) => {
      const gid = `g${i + 1}`
      updates[`groups/${gid}`] = {
        round: 0,
        members: Object.fromEntries(pids.map((pid, j) => [pid, now + j])),
      }
      pids.forEach((pid) => { updates[`players/${pid}/group`] = gid })
    })
    await dbUpdate(`rooms/${code}`, updates)
    await logEvent(code, 'session_start', { mode: 'squiggle', players: playerCount, groups: split.length })
  }

  async function startBingo() {
    const now = Date.now()
    const rawBoxes = Number(meta.bingoBoxes) || 9
    const boxCount = rawBoxes <= 4 ? 4 : rawBoxes <= 9 ? 9 : rawBoxes <= 16 ? 16 : 25
    const finalMaxWinners = effectiveMaxWinners
    const finalBingoTarget = effectiveBingoTarget
    const updates = {
      'meta/status': 'playing',
      'meta/startedAt': now,
      'meta/bingoBoxes': boxCount,
      'meta/bingoTarget': finalBingoTarget,
      'meta/maxWinners': finalMaxWinners,
      'meta/flags': flags,
    }
    Object.keys(players).forEach((pid) => {
      updates[`bingo/boards/${pid}`] = {
        cells: generateBingoBoard(pid, players, factsMap, boxCount),
        claims: {},
        bingos: 0,
      }
      updates[`players/${pid}/group`] = 'bingo'
    })
    await dbUpdate(`rooms/${code}`, updates)
    await logEvent(code, 'session_start', {
      mode: 'bingo',
      players: playerCount,
      bingoBoxes: boxCount,
      bingoTarget: finalBingoTarget,
      maxWinners: finalMaxWinners,
    })
  }

  async function end(ask = true) {
    if (ask && !window.confirm('End the game for everyone? Players will see the finale and a short survey.')) return
    await dbUpdate(`rooms/${code}/meta`, { status: 'ended', endedAt: Date.now() })
    await logEvent(code, 'session_end', { mode })
  }

  async function playAgain() {
    const updates = {
      'meta/status': 'lobby',
      'meta/startedAt': null,
      'meta/endedAt': null,
      'meta/customMaxWinners': null,
      groups: null,
      bingo: null,
      votes: null,
      survey: null,
    }
    Object.keys(players).forEach((pid) => {
      updates[`players/${pid}/group`] = null
    })
    await dbUpdate(`rooms/${code}`, updates)
    await logEvent(code, 'room_reset')
  }

  return (
    <main className="host">
      {flags.showBannerAd && (meta.status === 'lobby' || meta.status === 'ended') && (
        <SponsorBanner code={code} placement={meta.status} />
      )}

      <header className="host-head">
        <div>
          <p className="muted small">Join at {joinUrl(code).replace(/^https?:\/\//, '').split('?')[0]} with code</p>
          <p className="room-code">{code}</p>
        </div>
        {qr && <img className="qr" src={qr} alt={`QR code to join room ${code}`} />}
      </header>

      {meta.status === 'lobby' && (
        <section className="stack">
          <div className="mode-switch">
            <button
              type="button"
              className={mode === 'squiggle' ? 'primary' : ''}
              onClick={() => setting('mode', 'squiggle')}
            >
              👾 Squiggle (Draw Monsters)
            </button>
            <button
              type="button"
              className={mode === 'bingo' ? 'primary' : ''}
              onClick={() => setting('mode', 'bingo')}
            >
              🎯 Social Bingo
            </button>
          </div>

          <h2 className="hand">
            {playerCount === 1 ? '1 person is in' : `${playerCount} people are in`}
            {mode === 'bingo' && playerCount > 0 && ` · ${factsSubmittedCount} of ${playerCount} ready with fun facts`}
          </h2>
          <div className="dots" aria-hidden="true">
            {Array.from({ length: playerCount }, (_, i) => <span key={i} className="dot" />)}
          </div>

          <HowToPlay big mode={mode} />

          {mode === 'squiggle' ? (
            <>
              <Script lines={[
                '“Scan the code or type it in. No app needed.”',
                '“Everyone secretly draws one part of a monster. Start your lines on the dots.”',
                '“Bad drawings are the best ones.”',
              ]} />
              <div className="row">
                <label>Group size
                  <select value={effectiveGroupSize} onChange={(e) => setting('groupSize', Number(e.target.value))}>
                    {groupSizeOptions.map((n) => <option key={n} value={n}>{n}</option>)}
                  </select>
                </label>
                <label>Monsters
                  <select value={meta.rounds} onChange={(e) => setting('rounds', Number(e.target.value))}>
                    {[2, 3, 4, 5].map((n) => <option key={n} value={n}>{n}</option>)}
                  </select>
                </label>
                <button className="primary" disabled={playerCount < 2} onClick={startSquiggle}>Start</button>
              </div>
            </>
          ) : (
            <div className="card stack mod-setup">
              <h3 className="hand">Moderator Setup — Social Bingo</h3>
              <div className="mod-grid">
                <label className="stack small-gap">
                  <span className="hand big">How many bingo boxes?</span>
                  <select
                    value={meta.bingoBoxes || 9}
                    onChange={(e) => setting('bingoBoxes', Number(e.target.value))}
                  >
                    <option value={4}>4 boxes (2×2)</option>
                    <option value={9}>9 boxes (3×3)</option>
                    <option value={16}>16 boxes (4×4)</option>
                    <option value={25}>25 boxes (5×5)</option>
                  </select>
                </label>
                <label className="stack small-gap">
                  <span className="hand big">How many bingos to achieve?</span>
                  <input
                    type="number"
                    min={1}
                    max={12}
                    value={meta.bingoTarget ?? 1}
                    onChange={(e) => {
                      const raw = e.target.value
                      setting('bingoTarget', raw === '' ? '' : Math.max(1, Number(raw)))
                    }}
                    onBlur={() => {
                      if (!meta.bingoTarget || Number(meta.bingoTarget) < 1) {
                        setting('bingoTarget', 1)
                      }
                    }}
                  />
                </label>
                <label className="stack small-gap">
                  <span className="hand big">How many winners?</span>
                  <input
                    type="number"
                    min={1}
                    max={50}
                    value={displayMaxWinners}
                    onChange={(e) => {
                      const raw = e.target.value
                      dbUpdate(`rooms/${code}/meta`, {
                        maxWinners: raw === '' ? '' : Math.max(1, Number(raw)),
                        customMaxWinners: true,
                      })
                    }}
                    onBlur={() => {
                      if (!meta.maxWinners || Number(meta.maxWinners) < 1) {
                        dbUpdate(`rooms/${code}/meta`, {
                          maxWinners: Math.max(1, playerCount),
                          customMaxWinners: false,
                        })
                      }
                    }}
                  />
                </label>
              </div>
              {playerCount > 1 && (
                <p className="cue small">
                  💡 {playerCount} players in room ({(playerCount - 1) * 3} unique peer facts/board) —{' '}
                  <strong>
                    {(playerCount - 1) * 3 >= 16 ? '4×4 or 3×3' : (playerCount - 1) * 3 >= 9 ? '3×3' : '2×2'}
                  </strong>{' '}
                  recommended
                </p>
              )}
              <div className="row">
                <button
                  className="primary"
                  disabled={!allFactsReady}
                  onClick={startBingo}
                >
                  {playerCount === 0
                    ? 'Waiting for players to join…'
                    : !allFactsReady
                      ? `Waiting for fun facts (${factsSubmittedCount}/${playerCount} ready)…`
                      : 'Generate Bingo Boards & Start →'}
                </button>
              </div>
            </div>
          )}
        </section>
      )}

      {meta.status === 'playing' && mode === 'squiggle' && (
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

      {meta.status === 'playing' && mode === 'bingo' && (
        <section className="stack">
          <h2 className="hand">Social Bingo in progress! 🎯</h2>
          <p className="muted">
            Goal: <strong>{effectiveBingoTarget} Bingo{effectiveBingoTarget > 1 ? 's' : ''}</strong> ·
            Winners so far: <strong>{winnerList.length} / {targetWinners}</strong>
          </p>
          <Script title="Moderator tip" lines={[
            '“Walk around and talk to each other to find who matches each box on your Bingo card!”',
            flags.quickSelectTags
              ? '“Tap a square and select that person\'s name tag to claim it.”'
              : '“Click a square and type that person\'s nickname to claim it.”',
          ]} />
          <div className="group-grid">
            {Object.entries(players).map(([pid, p]) => {
              const b = bingo?.boards?.[pid]
              const claimed = Object.keys(b?.claims || {}).length
              const lines = b?.bingos || 0
              const won = !!winnersObj[pid]
              return (
                <div key={pid} className={won ? 'card group-card lead' : 'card group-card'}>
                  <h3>{p.name} {won && '🏆'}</h3>
                  <p className="muted small">{claimed} boxes claimed</p>
                  <p className="status">{lines} Bingo{lines === 1 ? '' : 's'}</p>
                </div>
              )
            })}
          </div>
          <div className="row">
            <button className="primary" onClick={() => setting('status', 'parade')}>Show Game Over / Winners</button>
            <button onClick={() => end()}>End → Survey</button>
          </div>
        </section>
      )}

      {meta.status === 'parade' && mode === 'squiggle' && (
        <Parade groups={groups} votes={votes} playerCount={playerCount} onFinish={() => end(false)} />
      )}

      {meta.status === 'parade' && mode === 'bingo' && (
        <BingoGameOver winners={winnerList} onFinish={() => end(false)} />
      )}

      {meta.status === 'ended' && (
        <section className="stack">
          <h2 className="hand">Thanks for playing!</h2>
          <Critter size={110} color="#e8432e" />
          <p className="muted">Check your phone for your recap and a 30-second survey.</p>
          <p>{Object.keys(survey).length} of {playerCount} surveys in.</p>
          <div className="row">
            <button className="primary" onClick={playAgain}>Play again (keep players)</button>
            <button onClick={() => { window.location.href = window.location.pathname }}>New room</button>
          </div>
        </section>
      )}

      <footer className="host-foot row" style={{ justifyContent: 'space-between' }}>
        <button className="link" onClick={() => exportSession(code)}>Download study data (CSV)</button>
        {onOpenDashboard && (
          <button className="link" onClick={onOpenDashboard}>Facilitator Operations Dashboard →</button>
        )}
      </footer>
    </main>
  )
}

function SponsorBanner({ code, placement }) {
  const logged = useRef(null)
  const [claimedDeal, setClaimedDeal] = useState(false)

  useEffect(() => {
    if (logged.current === placement) return
    logged.current = placement
    logEvent(code, 'ad_impression', { placement, sponsor: 'tech_square_boba' })
  }, [code, placement])

  function handleClick() {
    setClaimedDeal(true)
    logEvent(code, 'ad_click', { placement, sponsor: 'tech_square_boba' })
  }

  return (
    <aside className="sponsor-banner" aria-label="Campus sponsor">
      <span className="sponsor-tag">SPONSORED</span>
      <span className="sponsor-text">
        🧋 <strong>Tech Square Boba</strong> — Show your club meeting room code <strong>{code}</strong> for 15% off group orders after 6 PM!
      </span>
      <button type="button" className="sponsor-cta" onClick={handleClick}>
        {claimedDeal ? 'Code: POCKET15 ✓' : 'Get Group Perk'}
      </button>
    </aside>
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

function BingoGameOver({ winners, onFinish }) {
  return (
    <section className="stack center">
      <h2 className="hand big-title">Game Over</h2>
      <div className="card stack winner-board">
        <h3 className="hand winner-title">Winner</h3>
        {winners.length === 0 ? (
          <p className="muted">No bingos recorded yet.</p>
        ) : (
          <ol className="winner-list">
            {winners.map((w, idx) => (
              <li key={w.pid} className="winner-slot">
                <span className="winner-rank">#{idx + 1}</span>
                <strong>{w.name}</strong>
                <span className="muted small">{w.bingos} bingo{w.bingos > 1 ? 's' : ''}</span>
              </li>
            ))}
          </ol>
        )}
      </div>
      <div className="row">
        <button className="primary" onClick={onFinish}>Finish → survey</button>
      </div>
    </section>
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