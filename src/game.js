// Pure helpers shared by the host and player views.

const CODE_LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ' // no I / O: easier to say out loud

// Each player draws one horizontal strip of the monster. Strips meet at "seams",
// where two dots show both neighbours where to join their lines.
export const STRIP_W = 300
export const STRIP_H = 170

export const INK = { k: '#1d1d1b', r: '#e8432e', b: '#2f6fde', y: '#f2b705' }

export const THEMES = [
  { emoji: '🍕', word: 'pizza' },
  { emoji: '🌧️', word: 'rain' },
  { emoji: '🎧', word: 'music' },
  { emoji: '📚', word: 'exams' },
  { emoji: '☕', word: 'coffee' },
  { emoji: '🌙', word: 'night' },
  { emoji: '🏀', word: 'sports' },
  { emoji: '🌈', word: 'rainbow' },
  { emoji: '🍜', word: 'noodles' },
  { emoji: '🎂', word: 'birthday' },
]

const PARTS = {
  1: ['Whole monster'],
  2: ['Top half', 'Bottom half'],
  3: ['Head', 'Body', 'Legs'],
  4: ['Head', 'Arms', 'Belly', 'Legs'],
  5: ['Hat', 'Head', 'Arms', 'Belly', 'Legs'],
}
export const partName = (n, slot) => (PARTS[n] || PARTS[5])[slot] || `Part ${slot + 1}`

export function newRoomCode() {
  return Array.from({ length: 4 }, () => CODE_LETTERS[Math.floor(Math.random() * CODE_LETTERS.length)]).join('')
}

export function newId() {
  return Math.random().toString(36).slice(2, 10)
}

function hash(s) {
  let h = 2166136261
  for (const ch of s) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0
  return h
}

// Deterministic per group+round so every phone draws the same dots.
export function seamsFor(gid, r, n) {
  return Array.from({ length: Math.max(0, n - 1) }, (_, i) => {
    const h = hash(`${gid}:${r}:${i}`)
    const a = 60 + (h % 70)
    const b = a + 70 + ((h >>> 8) % 80)
    return [a, Math.min(b, STRIP_W - 40)]
  })
}

export function themeFor(gid, r) {
  return THEMES[(hash(gid) + r) % THEMES.length]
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

// Who draws which strip this round. Rotates so nobody draws the head every time.
export function assignSlots(members, r) {
  const n = members.length
  return Object.fromEntries(members.map((pid, i) => [pid, (i + r) % n]))
}

// Derived state of one round. Revealed when everyone expected is done, or when someone
// used "reveal now" after a majority was in (no countdown anywhere).
export function roundState(round) {
  if (!round?.slots) return { phase: 'starting' }
  const expected = Object.keys(round.slots)
  const answers = round.answers || {}
  const answered = expected.filter((pid) => answers[pid])
  const all = answered.length >= expected.length
  const majority = answered.length >= Math.ceil(expected.length / 2)
  const revealed = all || !!round.forcedReveal
  return { phase: revealed ? 'revealed' : 'drawing', expected, answered, majority, all }
}

// Total stroke length in strip units: a rough measure of how much someone drew.
export function inkLength(strokes) {
  let total = 0
  ;(strokes || []).forEach((s) => {
    const nums = (s.d || '').match(/-?\d+/g)?.map(Number) || []
    for (let i = 2; i + 1 < nums.length; i += 2) {
      total += Math.hypot(nums[i] - nums[i - 2], nums[i + 1] - nums[i - 1])
    }
  })
  return Math.round(total)
}

export function joinUrl(code) {
  const { origin, pathname } = window.location
  return `${origin}${pathname}?room=${code}`
}

// A monster worth showing: at least one person actually drew something.
export const hasDrawing = (round) => !!round?.slots
  && Object.values(round.answers || {}).some((a) => !a.pass && a.strokes?.length)
