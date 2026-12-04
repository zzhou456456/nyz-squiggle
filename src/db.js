// Thin wrapper over Firebase Realtime Database.
// With no Firebase config it falls back to a localStorage "database" shared
// between tabs of one browser, so the whole flow can be tried without a backend.
import { initializeApp } from 'firebase/app'
import {
  getDatabase, ref, onValue, set, update, push, get, runTransaction, serverTimestamp,
} from 'firebase/database'

const env = import.meta.env
export const isLocal = !env.VITE_FIREBASE_DATABASE_URL

export const DEFAULT_FLAGS = {
  quickSelectTags: true,
  adHost: true,
  adPlayerLobby: false,
  adPlayerGame: false,
  adPlayerEnd: false,
}

let fb = null
if (!isLocal) {
  const app = initializeApp({
    apiKey: env.VITE_FIREBASE_API_KEY,
    authDomain: env.VITE_FIREBASE_AUTH_DOMAIN,
    databaseURL: env.VITE_FIREBASE_DATABASE_URL,
    projectId: env.VITE_FIREBASE_PROJECT_ID,
    appId: env.VITE_FIREBASE_APP_ID,
  })
  fb = getDatabase(app)
}

export const dbNow = () => (isLocal ? Date.now() : serverTimestamp())

// ---------- local fallback ----------
const KEY = 'samepage-local-db'
const listeners = new Set()

function readTree() {
  try { return JSON.parse(localStorage.getItem(KEY)) || {} } catch { return {} }
}
function writeTree(tree) {
  localStorage.setItem(KEY, JSON.stringify(tree))
  notify()
}
function notify() {
  const tree = readTree()
  listeners.forEach((l) => l.cb(at(tree, l.path)))
}
if (isLocal && typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => { if (e.key === KEY) notify() })
}
const parts = (path) => path.split('/').filter(Boolean)
function at(tree, path) {
  let node = tree
  for (const p of parts(path)) {
    if (node == null || typeof node !== 'object') return null
    node = node[p]
  }
  return node === undefined ? null : structuredClone(node)
}
function put(tree, path, value) {
  const ps = parts(path)
  let node = tree
  ps.slice(0, -1).forEach((p) => {
    if (typeof node[p] !== 'object' || node[p] === null) node[p] = {}
    node = node[p]
  })
  const last = ps[ps.length - 1]
  if (value === null || value === undefined) delete node[last]
  else node[last] = structuredClone(value)
}
let counter = 0
const localKey = () => `${Date.now().toString(36)}${(counter++).toString(36).padStart(3, '0')}`

// ---------- public API ----------
export async function dbGet(path) {
  if (isLocal) return at(readTree(), path)
  const snap = await get(ref(fb, path))
  return snap.exists() ? snap.val() : null
}

export async function dbSet(path, value) {
  if (isLocal) { const t = readTree(); put(t, path, value); writeTree(t); return }
  await set(ref(fb, path), value)
}

// Multi-location update: keys are paths relative to `path`.
export async function dbUpdate(path, values) {
  if (isLocal) {
    const t = readTree()
    Object.entries(values).forEach(([k, v]) => put(t, `${path}/${k}`, v))
    writeTree(t)
    return
  }
  await update(ref(fb, path), values)
}

export async function dbPush(path, value) {
  if (isLocal) { const k = localKey(); await dbSet(`${path}/${k}`, value); return k }
  const r = push(ref(fb, path))
  await set(r, value)
  return r.key
}

// fn receives the current value and returns the new one, or undefined to abort.
export async function dbTransaction(path, fn) {
  if (isLocal) {
    const t = readTree()
    const next = fn(at(t, path))
    if (next === undefined) return false
    put(t, path, next)
    writeTree(t)
    return true
  }
  const res = await runTransaction(ref(fb, path), fn)
  return res.committed
}

export function dbListen(path, cb) {
  if (isLocal) {
    const l = { path, cb }
    listeners.add(l)
    cb(at(readTree(), path))
    return () => listeners.delete(l)
  }
  return onValue(ref(fb, path), (snap) => cb(snap.exists() ? snap.val() : null))
}

// Session-scoped event log for the study. Never contains names or answer text.
export function logEvent(code, type, data = {}) {
  return dbPush(`rooms/${code}/events`, { type, t: dbNow(), ...data })
}