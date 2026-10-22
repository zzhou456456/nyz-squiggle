// Turns one session into CSV files for the notebook's raw-data links.
// Players appear as P1, P2… in join order. Names and answer text are never exported.
import { dbGet } from './db'
import { matchBuckets, normalize, roundState } from './game'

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
      if (!round.prompt) return
      const st = roundState(round)
      const buckets = matchBuckets(round.answers)
      const matchedPids = new Set(buckets.filter((b) => b.length >= 2).flat())
      const all = Object.entries(round.answers || {})
      const lastAt = Math.max(0, ...all.map(([, a]) => a.at || 0))
      rounds.push({
        session: code, group: gid, round: Number(r) + 1, depth: round.prompt.depth,
        expected: st.expected.length, answered: st.answered.length,
        passes: all.filter(([, a]) => a.pass).length,
        largest_match: buckets[0]?.length || 0,
        reveal: round.forcedReveal ? 'majority' : st.all ? 'all' : 'not revealed',
        picked_by_chooser: events.find((e) => e.type === 'prompt_pick' && e.gid === gid && e.r === Number(r))?.byChooser ?? '',
        seconds_to_last_answer: lastAt && round.startedAt ? sec(lastAt - round.startedAt) : '',
      })
      all.forEach(([pid, a]) => {
        answers.push({
          session: code, group: gid, round: Number(r) + 1, depth: round.prompt.depth,
          player: as(pid), passed: !!a.pass, chars: a.pass ? 0 : (a.text || '').length,
          words: a.pass ? 0 : normalize(a.text).split(' ').filter(Boolean).length,
          seconds_to_submit: sec(a.ms), matched: matchedPids.has(pid),
        })
      })
    })
  })

  const playerRows = players.map(([pid, p]) => {
    const mine = answers.filter((a) => a.player === as(pid))
    return {
      session: code, player: as(pid), group: p.group || '',
      late_join: !!t0 && p.joinedAt > t0,
      answers: mine.filter((a) => !a.passed).length,
      passes: mine.filter((a) => a.passed).length,
      matches: mine.filter((a) => a.matched).length,
      prompts_picked: events.filter((e) => e.type === 'prompt_pick' && e.pid === pid).length,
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
    depth: e.depth || '', seconds: sec(e.ms), chars: e.chars ?? '', by_chooser: e.byChooser ?? '',
  }))

  return { players: playerRows, rounds, answers, survey, events: eventRows }
}

export async function exportSession(code) {
  const room = await dbGet(`rooms/${code}`)
  if (!room) return
  const date = new Date(room.meta?.createdAt || Date.now()).toISOString().slice(0, 10)
  Object.entries(buildTables(code, room)).forEach(([name, rows], i) => {
    if (!rows.length) return
    setTimeout(() => download(`samepage_${date}_${code}_${name}.csv`, csv(rows)), i * 300)
  })
}
