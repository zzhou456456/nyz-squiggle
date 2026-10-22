import { useRef, useState } from 'react'
import { INK, STRIP_H, STRIP_W } from './game'

const toPath = (pts) => (pts.length === 1
  ? `M${pts[0][0]} ${pts[0][1]}L${pts[0][0] + 0.5} ${pts[0][1]}`
  : `M${pts.map((p) => p.join(' ')).join('L')}`)

// Finger drawing on one strip. Dots on the top/bottom edge mark where the neighbours'
// lines will meet yours.
export default function DrawPad({ top, bottom, onDone, onPass, busy }) {
  const [strokes, setStrokes] = useState([])
  const [color, setColor] = useState('k')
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
    e.currentTarget.setPointerCapture(e.pointerId)
    drawing.current = true
    setStrokes((s) => [...s, { c: color, pts: [point(e)] }])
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

  function done() {
    onDone(strokes.map((s) => ({ c: s.c, d: toPath(s.pts) })))
  }

  const dots = (xs, y) => (xs || []).map((x) => (
    <g key={`${x}-${y}`}>
      <circle cx={x} cy={y} r="9" fill={INK.y} opacity="0.35" />
      <circle cx={x} cy={y} r="4.5" fill={INK.k} />
    </g>
  ))

  return (
    <div className="drawpad stack">
      <svg
        ref={svg} viewBox={`0 0 ${STRIP_W} ${STRIP_H}`} className="pad"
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
      </svg>

      <div className="tools">
        <div className="swatches" role="radiogroup" aria-label="Pen colour">
          {Object.entries(INK).map(([k, hex]) => (
            <button key={k} type="button" role="radio" aria-checked={color === k} aria-label={`Pen ${k}`}
              className={color === k ? 'swatch on' : 'swatch'} style={{ background: hex }} onClick={() => setColor(k)} />
          ))}
        </div>
        <button type="button" className="icon-btn" aria-label="Undo" disabled={!strokes.length}
          onClick={() => setStrokes((s) => s.slice(0, -1))}>↶</button>
      </div>

      <button className="primary" disabled={busy || !strokes.length} onClick={done}>Done ✓</button>
      <button type="button" className="link" disabled={busy} onClick={onPass}>Skip this one</button>
    </div>
  )
}
