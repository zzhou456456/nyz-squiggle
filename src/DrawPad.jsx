import { useRef, useState } from 'react'
import { INK, STRIP_H, STRIP_W } from './game'

const toPath = (pts) => (pts.length === 1
  ? `M${pts[0][0]} ${pts[0][1]}L${pts[0][0] + 0.5} ${pts[0][1]}`
  : `M${pts.map((p) => p.join(' ')).join('L')}`)

const ring = (cx, cy, r, steps = 14) => Array.from({ length: steps + 1 }, (_, i) => {
  const a = (i / steps) * Math.PI * 2
  return [Math.round(cx + r * Math.cos(a)), Math.round(cy + r * Math.sin(a))]
})

// Tap-to-place shapes for anyone who freezes at a blank page. They are saved as
// ordinary strokes, so the rest of the app never needs to know they were stamps.
const STAMPS = {
  eyes: { label: 'Eyes', icon: '👀', strokes: () => [ring(-16, 0, 9), ring(16, 0, 9), [[-14, 2], [-13, 2]], [[18, 2], [19, 2]]] },
  mouth: { label: 'Mouth', icon: '👄', strokes: () => [[[-22, -4], [-12, 6], [0, 9], [12, 6], [22, -4]], [[-22, -4], [22, -4]]] },
  spiral: { label: 'Spiral', icon: '🌀', strokes: () => [Array.from({ length: 28 }, (_, i) => {
    const a = i * 0.5
    const r = 2 + i * 0.75
    return [Math.round(r * Math.cos(a)), Math.round(r * Math.sin(a))]
  })] },
  star: { label: 'Star', icon: '⭐', strokes: () => [Array.from({ length: 11 }, (_, i) => {
    const a = -Math.PI / 2 + (i * Math.PI) / 5
    const r = i % 2 ? 8 : 18
    return [Math.round(r * Math.cos(a)), Math.round(r * Math.sin(a))]
  })] },
}

const COLOR_NAMES = { k: 'Black', r: 'Red', b: 'Blue', y: 'Yellow' }

// Finger drawing on one strip. Dots on the top/bottom edge mark where the neighbours'
// lines will meet yours.
export default function DrawPad({ top, bottom, onDone, onPass, busy }) {
  const [strokes, setStrokes] = useState([])
  const [color, setColor] = useState('k')
  const [stamp, setStamp] = useState(null)
  const svg = useRef(null)
  const drawing = useRef(false)

  function point(e) {
    const r = svg.current.getBoundingClientRect()
    return [
      Math.round(((e.clientX - r.left) / r.width) * STRIP_W),
      Math.round(((e.clientY - r.top) / r.height) * STRIP_H),
    ]
  }

  function down(e) {
    const p = point(e)
    if (stamp) {
      const g = Date.now()
      const placed = STAMPS[stamp].strokes().map((pts) => ({ c: color, pts: pts.map(([x, y]) => [x + p[0], y + p[1]]), stamp, g }))
      setStrokes((s) => [...s, ...placed])
      setStamp(null)
      return
    }
    e.currentTarget.setPointerCapture(e.pointerId)
    drawing.current = true
    setStrokes((s) => [...s, { c: color, pts: [p] }])
  }

  function move(e) {
    if (!drawing.current) return
    const p = point(e)
    setStrokes((s) => {
      const last = s[s.length - 1]
      const q = last.pts[last.pts.length - 1]
      if (Math.hypot(p[0] - q[0], p[1] - q[1]) < 2.5) return s
      return [...s.slice(0, -1), { ...last, pts: [...last.pts, p] }]
    })
  }

  const up = () => { drawing.current = false }

  // Undo removes a whole stamp at once, not one of its pieces.
  function undo() {
    setStrokes((s) => {
      const last = s[s.length - 1]
      return last?.g ? s.filter((x) => x.g !== last.g) : s.slice(0, -1)
    })
  }

  function done() {
    onDone(strokes.map((s) => ({ c: s.c, d: toPath(s.pts), ...(s.stamp ? { stamp: s.stamp } : {}) })))
  }

  const fresh = strokes.length === 0
  const dots = (xs, y) => (xs || []).map((x) => (
    <g key={`${x}-${y}`}>
      <circle cx={x} cy={y} r="10" fill={INK.y} opacity="0.4" className={fresh ? "pulse" : ""} />
      <circle cx={x} cy={y} r="4.5" fill={INK.k} />
    </g>
  ))

  return (
    <div className="drawpad stack">
      <svg
        ref={svg} viewBox={`0 0 ${STRIP_W} ${STRIP_H}`} className={stamp ? 'pad stamping' : 'pad'}
        onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
        role="img" aria-label="Drawing area"
      >
        <rect x="1" y="1" width={STRIP_W - 2} height={STRIP_H - 2} rx="12" fill="#fff" />
        {top && <line x1="0" y1="2" x2={STRIP_W} y2="2" stroke="#d8d3c4" strokeDasharray="6 6" />}
        {bottom && <line x1="0" y1={STRIP_H - 2} x2={STRIP_W} y2={STRIP_H - 2} stroke="#d8d3c4" strokeDasharray="6 6" />}
        {dots(top, 3)}
        {dots(bottom, STRIP_H - 3)}
        {strokes.map((s, i) => (
          <path key={i} d={toPath(s.pts)} fill="none" stroke={INK[s.c]} strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
        ))}
        {fresh && !stamp && (
          <text x={STRIP_W / 2} y={STRIP_H / 2 + 6} textAnchor="middle" className="pad-hint">bad drawings win ✌️</text>
        )}
        {stamp && <text x={STRIP_W / 2} y={STRIP_H / 2 + 6} textAnchor="middle" className="pad-hint">tap to place {STAMPS[stamp].icon}</text>}
      </svg>

      <div className="tools">
        <div className="swatches" role="radiogroup" aria-label="Pen colour">
          {Object.entries(INK).map(([k, hex]) => (
            <button key={k} type="button" role="radio" aria-checked={color === k} aria-label={COLOR_NAMES[k]}
              className={color === k ? 'swatch on' : 'swatch'} style={{ background: hex }} onClick={() => setColor(k)} />
          ))}
        </div>
        <button type="button" className="icon-btn" aria-label="Undo" disabled={fresh} onClick={undo}>↶</button>
      </div>
      <div className="stamps" aria-label="Stamps">
        {Object.entries(STAMPS).map(([k, s]) => (
          <button key={k} type="button" aria-label={`${s.label} stamp`} aria-pressed={stamp === k}
            className={stamp === k ? 'stamp on' : 'stamp'} onClick={() => setStamp(stamp === k ? null : k)}>{s.icon}</button>
        ))}
      </div>

      <button className="primary" disabled={busy || fresh} onClick={done}>Done ✓</button>
      <button type="button" className="link" disabled={busy} onClick={onPass}>Skip this one</button>
    </div>
  )
}
