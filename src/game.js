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

// Generic fallback prompts if a small test room doesn't have enough player-submitted facts to fill N boxes.
export const FALLBACK_FACTS = [
  'Born in another state',
  'Had coffee today',
  'Speaks more than one language',
  'Stayed up past 1 AM',
  'Loves spicy food',
  'Has a pet at home',
  'Cooked a meal yesterday',
  'Has traveled outside the country',
  'Prefers tea over coffee',
  'Is a morning person',
  'Has broken a bone before',
  'Enjoys hiking or running',
  'Watches reality TV',
  'Likes pineapple on pizza',
  'Has met someone famous',
  'Left-handed',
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

// ---------- Social Bingo Helpers ----------

// Builds a player's N-box Bingo board prioritizing unique facts from OTHER players in the room.
// Merges identical facts across multiple authors into `authorPids` so shared facts work for any of their authors.
export function generateBingoBoard(targetPid, players, factsByPid, boxCount = 9) {
  const factMap = new Map()

  Object.entries(factsByPid || {}).forEach(([pid, list]) => {
    if (pid === targetPid) return
    ;(list || []).forEach((text) => {
      const clean = String(text || '').trim()
      if (!clean) return
      const key = clean.toLowerCase()
      if (!factMap.has(key)) {
        factMap.set(key, { text: clean, authorPid: pid, authorPids: [pid] })
      } else {
        const existing = factMap.get(key)
        if (!existing.authorPids.includes(pid)) {
          existing.authorPids.push(pid)
        }
      }
    })
  })

  const shuffle = (arr) => [...arr].sort(() => Math.random() - 0.5)
  const chosen = []
  const usedTexts = new Set()

  // 1. Add unique facts from other players first
  for (const item of shuffle(Array.from(factMap.values()))) {
    const key = item.text.toLowerCase()
    if (chosen.length < boxCount && !usedTexts.has(key)) {
      chosen.push(item)
      usedTexts.add(key)
    }
  }

  // 2. If the room has too few players to fill all N boxes, fill remaining squares with unique generic prompts
  for (const fb of shuffle(FALLBACK_FACTS)) {
    const key = fb.toLowerCase()
    if (chosen.length < boxCount && !usedTexts.has(key)) {
      chosen.push({ text: fb, authorPid: 'any', authorPids: ['any'] })
      usedTexts.add(key)
    }
  }

  return shuffle(chosen.slice(0, boxCount))
}

// Counts completed rows, columns, and diagonals on an N x N board.
export function countBingos(claims = {}, boxCount = 9) {
  const dim = Math.max(1, Math.round(Math.sqrt(boxCount)))
  const isMarked = (r, c) => !!claims[r * dim + c]
  let lines = 0

  // Rows
  for (let r = 0; r < dim; r++) {
    let ok = true
    for (let c = 0; c < dim; c++) if (!isMarked(r, c)) ok = false
    if (ok) lines++
  }

  // Columns
  for (let c = 0; c < dim; c++) {
    let ok = true
    for (let r = 0; r < dim; r++) if (!isMarked(r, c)) ok = false
    if (ok) lines++
  }

  // Main diagonal
  let diag1 = true
  for (let i = 0; i < dim; i++) if (!isMarked(i, i)) diag1 = false
  if (diag1) lines++

  // Anti-diagonal
  let diag2 = true
  for (let i = 0; i < dim; i++) if (!isMarked(i, dim - 1 - i)) diag2 = false
  if (diag2) lines++

  return lines
}

// Checks whether a typed nickname matches a valid person for the clicked square.
// Handles duplicate names AND multiple people sharing the exact same fun fact.
export function verifyBingoClaim(cell, typedName, players, claimerPid, factsByPid = {}) {
  const cleanTyped = String(typedName || '').trim().toLowerCase()
  if (!cleanTyped) return { ok: false, reason: 'Please enter a nickname.' }

  const entries = Object.entries(players || {})
  const soloTest = entries.length === 1 && entries[0][0] === claimerPid

  // Find all players in the room matching the typed nickname (excluding self unless solo testing)
  const nameMatches = entries.filter(
    ([pid, p]) => (soloTest || pid !== claimerPid) && p.name?.trim().toLowerCase() === cleanTyped
  )

  if (nameMatches.length === 0) {
    return { ok: false, reason: `No player named "${typedName.trim()}" is in this room.` }
  }

  // Fallback icebreaker prompt: any matching player in the room counts
  if (!cell.authorPid || cell.authorPid === 'any' || (cell.authorPids || []).includes('any')) {
    const [matchedPid, matchedPlayer] = nameMatches[0]
    return { ok: true, matchedPid, matchedName: matchedPlayer.name }
  }

  // Check if any player with that nickname is recorded in authorPids OR submitted the same fact text
  const validAuthors = new Set(cell.authorPids || (cell.authorPid ? [cell.authorPid] : []))
  const cellTextLower = String(cell.text || '').trim().toLowerCase()
  Object.entries(factsByPid || {}).forEach(([pid, list]) => {
    if ((list || []).some((f) => String(f || '').trim().toLowerCase() === cellTextLower)) {
      validAuthors.add(pid)
    }
  })

  const exactAuthor = nameMatches.find(([pid]) => validAuthors.has(pid))
  if (exactAuthor) {
    return { ok: true, matchedPid: exactAuthor[0], matchedName: exactAuthor[1].name }
  }

  return { ok: false, reason: `That fact wasn't written by ${nameMatches[0][1].name}! Keep mingling.` }
}