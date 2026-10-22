// Turns one session into CSV files for the notebook's raw-data links.
// Players appear as P1, P2… in join order. Names and drawings are never exported, only counts and timings.
import { dbGet } from './db'
import { inkLength, partName, roundState, themeFor } from './game'

function csv(rows) {
  if (!rows.length) return ''
  const cols = Object.keys(rows[0])
  const cell = (v) => {
    const s = v === null || v === undefined ? '' : String(v)
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  return [cols.join(','), ...rows.map((r) => cols.map((c) => cell(r[c])).join(','))].join('\n')
}

function download(name, text) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv' }))
  const a = Object.assign(document.createElement('a'), { href: url, download: name })
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
}

export function buildTables(code, room) {
  const meta = room.meta || {}
  const t0 = meta.startedAt || meta.createdAt
  const players = Object.entries(room.players || {}).sort((a, b) => a[1].joinedAt - b[1].joinedAt)
  const alias = Object.fromEntries(players.map(([pid], i) => [pid, `P${i + 1}`]))
  const as = (pid) => alias[pid] || 'unknown'
  const events = Object.values(room.events || {}).sort((a, b) => a.t - b.t)
  const sec = (ms) => (ms == null ? '' : (ms / 1000).toFixed(1))

  const answers = []
  const rounds = []
  Object.entries(room.groups || {}).forEach(([gid, g]) => {
    Object.entries(g.rounds || {}).forEach(([r, round]) => {
      if (!round.slots) return
      const st = roundState(round)
      const n = Object.keys(round.slots).length
      const all = Object.entries(round.answers || {})
      const lastAt = Math.max(0, ...all.map(([, a]) => a.at || 0))
      rounds.push({
        session: code, group: gid, round: Number(r) + 1, theme: themeFor(gid, Number(r)).word,
        group_size: n, answered: st.answered.length,
        skips: all.filter(([, a]) => a.pass).length,
        reveal: round.forcedReveal ? 'majority' : st.all ? 'all' : 'not revealed',
        seconds_to_last_drawing: lastAt && round.startedAt ? sec(lastAt - round.startedAt) : '',
        credits_flipped: Object.keys(round.credits || {}).length,
        ready_to_move_on: Object.keys(round.ready || {}).length,
        players_using_stamps: all.filter(([, a]) => (a.strokes || []).some((x) => x.stamp)).length,
      })
      all.forEach(([pid, a]) => {
        answers.push({
          session: code, group: gid, round: Number(r) + 1, part: partName(n, round.slots[pid]),
          player: as(pid), skipped: !!a.pass, strokes: a.pass ? 0 : (a.strokes || []).length,
          ink_length: a.pass ? 0 : inkLength(a.strokes),
          colors_used: a.pass ? 0 : new Set((a.strokes || []).map((x) => x.c)).size,
          used_stamps: !a.pass && (a.strokes || []).some((x) => x.stamp),
          seconds_to_submit: sec(a.ms),
        })
      })
    })
  })

  const playerRows = players.map(([pid, p]) => {
    const mine = answers.filter((a) => a.player === as(pid))
    return {
      session: code, player: as(pid), group: p.group || '',
      late_join: !!t0 && p.joinedAt > t0,
      drawings: mine.filter((a) => !a.skipped).length,
      skips: mine.filter((a) => a.skipped).length,
      total_ink: mine.reduce((t, a) => t + a.ink_length, 0),
      viewed_roster: events.some((e) => e.type === 'roster_view' && e.pid === pid),
      did_survey: !!room.survey?.[pid],
    }
  })

  const survey = Object.entries(room.survey || {}).map(([pid, s]) => ({
    session: code, player: as(pid), group: s.gid, group_size: s.groupSize,
    comfort_1to5: s.comfort, play_again_1to5: s.again, vs_previous_icebreakers: s.vsBefore,
    english_first_language: s.l1, comment: s.comment,
  }))

  const eventRows = events.map((e) => ({
    session: code, seconds_from_start: t0 ? sec(e.t - t0) : '', type: e.type,
    player: e.pid ? as(e.pid) : '', group: e.gid || '', round: e.r != null ? e.r + 1 : '',
    seconds: sec(e.ms), strokes: e.strokes ?? '', ink: e.ink ?? '',
  }))

  const votes = Object.entries(room.votes || {}).map(([pid, key]) => {
    const [g, r] = String(key).split(':')
    return { session: code, player: as(pid), voted_group: g, voted_monster: Number(r) + 1, own_group: room.players?.[pid]?.group === g }
  })

  return { players: playerRows, rounds, answers, survey, votes, events: eventRows }
}

export async function exportSession(code) {
  const room = await dbGet(`rooms/${code}`)
  if (!room) return
  const date = new Date(room.meta?.createdAt || Date.now()).toISOString().slice(0, 10)
  Object.entries(buildTables(code, room)).forEach(([name, rows], i) => {
    if (!rows.length) return
    setTimeout(() => download(`squiggle_${date}_${code}_${name}.csv`, csv(rows)), i * 300)
  })
}
