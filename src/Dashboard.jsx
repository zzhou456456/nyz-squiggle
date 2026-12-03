import { useEffect, useState } from 'react'
import { DEFAULT_FLAGS, dbListen, dbSet, dbUpdate } from './db'
import { roundState } from './game'
import { exportSession } from './export'

export default function Dashboard({ onBack, onOpenHost }) {
  const [rooms, setRooms] = useState(undefined)
  const [flags, setFlags] = useState(DEFAULT_FLAGS)

  useEffect(() => {
    const offs = [
      dbListen('rooms', (v) => setRooms(v || {})),
      dbListen('config/flags', (v) => setFlags({ ...DEFAULT_FLAGS, ...(v || {}) })),
    ]
    return () => offs.forEach((off) => off())
  }, [])

  function toggleFlag(key) {
    dbUpdate('config/flags', { [key]: !flags[key] })
  }

  const roomList = Object.entries(rooms || {})
    .map(([code, data]) => ({ code, ...data }))
    .sort((a, b) => (b.meta?.createdAt || 0) - (a.meta?.createdAt || 0))

  const stats = computeAnalytics(roomList)

  return (
    <main className="host dash">
      <header className="row" style={{ justifyContent: 'space-between' }}>
        <div>
          <p className="muted small">Pocket Games · Second Platform</p>
          <h1 className="hand big-title">Facilitator Operations Dashboard</h1>
        </div>
        <button type="button" onClick={onBack}>← Back to Home</button>
      </header>

      {/* Feature Flags & A/B Testing Controls */}
      <section className="card stack">
        <h2 className="hand">A/B Testing &amp; Feature Flags</h2>
        <p className="muted small">Changes sync live to all active host displays and player phones.</p>
        <div className="flag-row">
          <div>
            <strong>Quick-Select Name Tags (Social Bingo)</strong>
            <p className="muted small">
              {flags.quickSelectTags
                ? 'ON: Players tap a peer name chip to claim a square (Treatment).'
                : 'OFF: Players manually type nicknames to claim a square (Control).'}
            </p>
          </div>
          <button
            type="button"
            className={flags.quickSelectTags ? 'toggle-btn on' : 'toggle-btn'}
            onClick={() => toggleFlag('quickSelectTags')}
          >
            {flags.quickSelectTags ? 'ON · Tags' : 'OFF · Typing'}
          </button>
        </div>

        <div className="flag-row">
          <div>
            <strong>Campus Sponsor Banner (Host Screen Only)</strong>
            <p className="muted small">
              {flags.showBannerAd
                ? 'ON: Showing sponsor banner on host lobby & results screens.'
                : 'OFF: Sponsor banner hidden for A/B join-time testing.'}
            </p>
          </div>
          <button
            type="button"
            className={flags.showBannerAd ? 'toggle-btn on' : 'toggle-btn'}
            onClick={() => toggleFlag('showBannerAd')}
          >
            {flags.showBannerAd ? 'ON · Visible' : 'OFF · Hidden'}
          </button>
        </div>
      </section>

      {/* Cross-Session Analytics */}
      <section className="stack">
        <h2 className="hand">Cross-Session Analytics</h2>
        <div className="dash-grid">
          <div className="card stat-card">
            <span className="muted small">Sessions / Players</span>
            <span className="stat-val">{stats.totalSessions} / {stats.totalPlayers}</span>
            <span className="muted small">{stats.activeSessions} currently live</span>
          </div>
          <div className="card stat-card">
            <span className="muted small">Avg Comfort (1–5)</span>
            <span className="stat-val">{stats.avgComfort ?? '—'}</span>
            <span className="muted small">
              {stats.surveyCount} surveys · ESL avg: {stats.eslComfort ?? '—'}
            </span>
          </div>
          <div className="card stat-card">
            <span className="muted small">A/B: Tags vs. Typing</span>
            <span className="stat-val">
              {stats.tagsAvgSec ?? '—'}s vs {stats.typingAvgSec ?? '—'}s
            </span>
            <span className="muted small">
              Fail rate: {stats.tagsFailPct ?? '—'}% (tags) vs {stats.typingFailPct ?? '—'}% (typing)
            </span>
          </div>
          <div className="card stat-card">
            <span className="muted small">Sponsor Banner</span>
            <span className="stat-val">{stats.adImpressions} views</span>
            <span className="muted small">{stats.adClicks} perk clicks</span>
          </div>
        </div>
      </section>

      {/* Live & Recent Rooms */}
      <section className="stack">
        <h2 className="hand">Live &amp; Recent Rooms</h2>
        {rooms === undefined ? (
          <p className="muted">Loading rooms…</p>
        ) : roomList.length === 0 ? (
          <p className="card muted">No rooms recorded yet. Host a session to see live telemetry here.</p>
        ) : (
          <div className="room-list">
            {roomList.map((room) => (
              <RoomRow key={room.code} room={room} onOpenHost={onOpenHost} />
            ))}
          </div>
        )}
      </section>
    </main>
  )
}

function RoomRow({ room, onOpenHost }) {
  const meta = room.meta || {}
  const mode = meta.mode || 'squiggle'
  const status = meta.status || 'lobby'
  const players = room.players || {}
  const playerCount = Object.keys(players).length
  const surveyCount = Object.keys(room.survey || {}).length
  const isLive = status === 'lobby' || status === 'playing' || status === 'parade'
  const created = meta.createdAt ? new Date(meta.createdAt).toLocaleString() : 'Unknown time'

  const alerts = []
  if (mode === 'bingo' && status === 'lobby' && playerCount > 0) {
    const ready = Object.keys(players).filter((pid) => (room.bingo?.facts?.[pid] || []).length >= 3).length
    if (ready < playerCount) alerts.push(`${playerCount - ready} player(s) still typing fun facts`)
  }
  if (mode === 'bingo' && status === 'playing') {
    const stuck = Object.keys(players).filter((pid) => Object.keys(room.bingo?.boards?.[pid]?.claims || {}).length === 0).length
    if (stuck > 0) alerts.push(`${stuck} player(s) have 0 claims so far`)
  }
  if (mode === 'squiggle' && status === 'playing') {
    const drawingGroups = Object.entries(room.groups || {}).filter(([, g]) => {
      const r = g.round || 0
      return r < (meta.rounds || 3) && roundState(g.rounds?.[r]).phase === 'drawing'
    }).length
    if (drawingGroups > 0) alerts.push(`${drawingGroups} group(s) currently drawing`)
  }

  return (
    <div className="card room-card">
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <div className="row">
          <strong className="hand big">{room.code}</strong>
          <span className={`badge ${isLive ? 'live' : 'ended'}`}>{status}</span>
          <span className="badge">{mode === 'bingo' ? '🎯 Social Bingo' : '👾 Squiggle'}</span>
          {meta.flags && (
            <span className="muted small">
              {meta.flags.quickSelectTags ? 'Tags' : 'Typing'} · {meta.flags.showBannerAd ? 'Ad ON' : 'Ad OFF'}
            </span>
          )}
        </div>
        <span className="muted small">{created}</span>
      </div>

      <div className="row" style={{ justifyContent: 'space-between' }}>
        <span className="small">
          <strong>{playerCount}</strong> players · <strong>{surveyCount}</strong> surveys
          {mode === 'bingo' && ` · ${Object.keys(room.bingo?.winners || {}).length} winner(s)`}
        </span>
        <div className="row">
          <button type="button" className="small" onClick={() => onOpenHost(room.code)}>Open Host View</button>
          <button type="button" className="small" onClick={() => exportSession(room.code)}>Download CSV</button>
          {isLive && (
            <button
              type="button"
              className="small"
              onClick={() => dbUpdate(`rooms/${room.code}/meta`, { status: 'ended', endedAt: Date.now() })}
            >
              Close Room
            </button>
          )}
          <button
            type="button"
            className="small"
            onClick={() => {
              if (window.confirm(`Delete room ${room.code} and its data?`)) dbSet(`rooms/${room.code}`, null)
            }}
          >
            Delete
          </button>
        </div>
      </div>

      {alerts.length > 0 && (
        <div className="row">
          {alerts.map((a) => <span key={a} className="alert-pill">⚡ {a}</span>)}
        </div>
      )}
    </div>
  )
}

function computeAnalytics(roomList) {
  let totalPlayers = 0
  let activeSessions = 0
  const comforts = []
  const eslComforts = []
  const tagsMs = []
  const typingMs = []
  let tagsOk = 0
  let tagsFail = 0
  let typingOk = 0
  let typingFail = 0
  let adImpressions = 0
  let adClicks = 0

  roomList.forEach((room) => {
    const status = room.meta?.status
    if (status === 'lobby' || status === 'playing' || status === 'parade') activeSessions++
    totalPlayers += Object.keys(room.players || {}).length

    Object.values(room.survey || {}).forEach((s) => {
      if (typeof s.comfort === 'number') {
        comforts.push(s.comfort)
        if (s.l1 === 'No') eslComforts.push(s.comfort)
      }
    })

    Object.values(room.events || {}).forEach((e) => {
      if (e.type === 'ad_impression') adImpressions++
      if (e.type === 'ad_click') adClicks++
      if (e.type === 'bingo_claim_success') {
        const m = e.method || 'typing'
        if (m === 'tags') {
          tagsOk++
          if (e.ms != null) tagsMs.push(e.ms)
        } else {
          typingOk++
          if (e.ms != null) typingMs.push(e.ms)
        }
      }
      if (e.type === 'bingo_claim_fail') {
        const m = e.method || 'typing'
        if (m === 'tags') tagsFail++
        else typingFail++
      }
    })
  })

  const avg = (arr) => (arr.length ? (arr.reduce((s, v) => s + v, 0) / arr.length).toFixed(1) : null)
  const pct = (part, total) => (total ? Math.round((part / total) * 100) : null)

  return {
    totalSessions: roomList.length,
    totalPlayers,
    activeSessions,
    surveyCount: comforts.length,
    avgComfort: avg(comforts),
    eslComfort: avg(eslComforts),
    tagsAvgSec: tagsMs.length ? (tagsMs.reduce((s, v) => s + v, 0) / tagsMs.length / 1000).toFixed(1) : null,
    typingAvgSec: typingMs.length ? (typingMs.reduce((s, v) => s + v, 0) / typingMs.length / 1000).toFixed(1) : null,
    tagsFailPct: pct(tagsFail, tagsOk + tagsFail),
    typingFailPct: pct(typingFail, typingOk + typingFail),
    adImpressions,
    adClicks,
  }
}