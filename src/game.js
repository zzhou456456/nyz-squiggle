// Pure helpers shared by the host and player views.

const CODE_LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ' // no I / O: easier to say out loud

export function newRoomCode() {
  return Array.from({ length: 4 }, () => CODE_LETTERS[Math.floor(Math.random() * CODE_LETTERS.length)]).join('')
}

export function newId() {
  return Math.random().toString(36).slice(2, 10)
}

// Loose match: case, punctuation, accents, leading article and a trailing plural "s" are ignored.
export function normalize(text) {
  let s = (text || '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^\p{L}\p{N} ]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^(a|an|the) /, '')
  if (s.length > 3 && s.endsWith('s') && !s.endsWith('ss')) s = s.slice(0, -1)
  return s
}

// Members of a group in join order. The order value is a timestamp written when they were added.
export function orderedMembers(group) {
  return Object.entries(group?.members || {})
    .sort((a, b) => a[1] - b[1])
    .map(([pid]) => pid)
}

// Split players into groups of about `size`, spreading any remainder.
export function makeGroups(pids, size) {
  const shuffled = [...pids].sort(() => Math.random() - 0.5)
  const count = Math.max(1, Math.round(shuffled.length / size))
  const groups = Array.from({ length: count }, () => [])
  shuffled.forEach((pid, i) => groups[i % count].push(pid))
  return groups
}

export function chooserFor(group, round) {
  const members = orderedMembers(group)
  return members.length ? members[round % members.length] : null
}

// Derived state of one round. Answers are revealed when everyone expected has answered,
// or when someone used "reveal now" after a majority was in (no countdown anywhere).
export function roundState(round) {
  if (!round?.prompt) return { phase: 'picking' }
  const expected = Object.keys(round.expected || {})
  const answers = round.answers || {}
  const answered = expected.filter((pid) => answers[pid])
  const all = answered.length >= expected.length
  const majority = answered.length >= Math.ceil(expected.length / 2)
  const revealed = all || !!round.forcedReveal
  return { phase: revealed ? 'revealed' : 'answering', expected, answered, majority, all }
}

// Buckets of matching answers, largest first. Passes are left out.
export function matchBuckets(answers) {
  const buckets = {}
  Object.entries(answers || {}).forEach(([pid, a]) => {
    if (a.pass) return
    const k = normalize(a.text)
    if (!k) return
    ;(buckets[k] ||= []).push(pid)
  })
  return Object.values(buckets).sort((a, b) => b.length - a.length)
}

export function joinUrl(code) {
  const { origin, pathname } = window.location
  return `${origin}${pathname}?room=${code}`
}
