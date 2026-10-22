// Hand-drawn look: black line art, a little red/blue/yellow, and a "boiling line"
// wobble made by cycling three displacement filters (see .boil in index.css).
import { INK, STRIP_H, STRIP_W, partName } from './game'

export function WobbleDefs() {
  return (
    <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden="true">
      <defs>
        {[1, 2, 3].map((seed) => (
          <filter id={`wobble${seed}`} key={seed}>
            <feTurbulence type="fractalNoise" baseFrequency="0.035" numOctaves="2" seed={seed} />
            <feDisplacementMap in="SourceGraphic" scale="2.6" />
          </filter>
        ))}
      </defs>
    </svg>
  )
}

const line = { fill: 'none', stroke: INK.k, strokeWidth: 3.2, strokeLinecap: 'round', strokeLinejoin: 'round' }
const blob = { ...line, fill: '#fff' }

// A waving ghost-ish blob, after the reference sketches.
export function Ghost({ size = 90, className = '' }) {
  return (
    <svg viewBox="0 0 120 110" width={size} height={size * 0.92} className={className} aria-hidden="true">
      <g className="boil">
      <path {...blob} d="M30 92 C18 70 22 30 52 22 C82 14 98 40 96 62 L112 50 C118 48 120 56 114 60 L96 72 C94 86 90 96 76 98 C64 100 58 92 50 96 C42 100 34 98 30 92 Z" />
      <path {...line} d="M30 58 L10 52 C4 50 4 60 10 60 L30 66" />
      <circle cx="54" cy="44" r="2.6" fill={INK.k} />
      <circle cx="70" cy="44" r="2.6" fill={INK.k} />
      <ellipse cx="62" cy="56" rx="5" ry="6" {...line} />
      <circle cx="46" cy="54" r="5" fill="#f9c6c0" />
      <circle cx="80" cy="54" r="5" fill="#f9c6c0" />
      </g>
    </svg>
  )
}

// Little spiky critter for empty states and the lobby.
export function Critter({ size = 70, color = INK.b }) {
  return (
    <svg viewBox="0 0 100 100" width={size} height={size} aria-hidden="true">
      <g className="boil">
      {[...Array(9)].map((_, i) => {
        const a = (-160 + i * 18) * (Math.PI / 180)
        return <path key={i} {...line} stroke={color} d={`M${50 + 26 * Math.cos(a)} ${52 + 26 * Math.sin(a)} L${50 + 40 * Math.cos(a)} ${52 + 40 * Math.sin(a)}`} />
      })}
      <circle cx="50" cy="56" r="26" {...blob} stroke={color} />
      <circle cx="42" cy="54" r="2.4" fill={INK.k} />
      <circle cx="58" cy="54" r="2.4" fill={INK.k} />
      <path {...line} d="M44 64 Q50 69 56 64" />
      <path {...line} stroke={color} d="M38 82 L34 94 M62 82 L66 94" />
      </g>
    </svg>
  )
}

// A three-part example monster with the seams marked, used to teach the game without words.
export function ExampleMonster({ split = true, size = 150 }) {
  const gap = split ? 14 : 0
  const parts = [
    // head (red)
    <g key="h">
      <path {...line} stroke={INK.r} d="M120 22 L112 6 M182 22 L192 8" />
      <path {...blob} stroke={INK.r} d="M100 170 C88 120 104 40 150 38 C200 36 214 120 202 170" />
      <circle cx="132" cy="96" r="13" {...line} /><circle cx="134" cy="98" r="4" fill={INK.k} />
      <circle cx="172" cy="96" r="9" {...line} /><circle cx="172" cy="98" r="3" fill={INK.k} />
      <path {...line} d="M130 132 Q152 150 174 130" />
    </g>,
    // body (blue)
    <g key="b">
      <path {...blob} stroke={INK.b} d="M100 0 C70 40 70 130 96 170 L206 170 C232 130 232 40 202 0" />
      <path {...line} stroke={INK.b} d="M80 50 L30 30 M28 22 L30 30 L22 36 M222 60 L268 84 M272 76 L268 84 L276 92" />
      <path {...line} d="M150 60 l0 0 M150 90 l0 0 M150 120 l0 0" strokeWidth="7" />
    </g>,
    // legs (yellow)
    <g key="l">
      <path {...line} stroke={INK.k} d="M96 0 C98 20 110 30 130 30 L178 30 C196 30 206 20 206 0" />
      <path {...line} stroke={INK.y} strokeWidth="5" d="M126 30 C120 80 110 120 92 150 L70 152 M178 30 C186 80 200 120 214 150 L238 152" />
    </g>,
  ]
  return (
    <svg viewBox={`0 0 ${STRIP_W} ${STRIP_H * 3 + gap * 2}`} width={size} className="example-monster" aria-hidden="true">
      <g className="boil">
      {parts.map((p, i) => (
        // Position on the outer group, animation on the inner one: a CSS transform
        // animation would otherwise replace the SVG translate and stack the strips.
        <g key={i} transform={`translate(0 ${i * (STRIP_H + gap)})`}>
          <g className={split ? '' : 'strip-in'} style={{ animationDelay: `${i * 0.35}s` }}>
            {split && <rect x="2" y="2" width={STRIP_W - 4} height={STRIP_H - 4} rx="10" fill="none" stroke="#c9c4b4" strokeDasharray="6 7" />}
            {p}
          </g>
        </g>
      ))}
      </g>
    </svg>
  )
}

// Tiny stacked-boxes diagram: which strip is yours.
export function PartDiagram({ n, slot }) {
  const h = 16
  return (
    <div className="part-diagram">
      <svg viewBox={`0 0 40 ${n * (h + 3)}`} width="34" aria-hidden="true">
        {Array.from({ length: n }, (_, i) => (
          <rect key={i} x="1.5" y={i * (h + 3) + 1.5} width="37" height={h} rx="4"
            fill={i === slot ? INK.y : '#fff'} stroke={INK.k} strokeWidth="2" />
        ))}
      </svg>
      <span>{partName(n, slot)}</span>
    </div>
  )
}

function Strokes({ strokes, width = 4 }) {
  return (strokes || []).map((s, i) => (
    <path key={i} d={s.d} fill="none" stroke={INK[s.c] || INK.k} strokeWidth={width} strokeLinecap="round" strokeLinejoin="round" />
  ))
}

// The finished monster: each strip slides in, top to bottom, then the whole thing wobbles.
export function Monster({ round, animate = true, width }) {
  const slots = round.slots || {}
  const n = Object.keys(slots).length
  const bySlot = Object.fromEntries(Object.entries(slots).map(([pid, s]) => [s, pid]))
  return (
    <svg viewBox={`0 0 ${STRIP_W} ${STRIP_H * n}`} width={width} className="monster" role="img" aria-label="Your group's monster">
      <g className={animate ? 'boil' : ''}>
      {Array.from({ length: n }, (_, i) => {
        const a = round.answers?.[bySlot[i]]
        return (
          <g key={i} transform={`translate(0 ${i * STRIP_H})`}>
          <g className={animate ? 'strip-in' : ''} style={{ animationDelay: `${i * 0.45}s` }}>
            {a && !a.pass ? <Strokes strokes={a.strokes} /> : (
              <g>
                <path d={`M${STRIP_W / 2 - 30} ${STRIP_H / 2 - 20} q30 -26 60 0 q10 30 -30 34 q-40 -4 -30 -34`} {...line} stroke="#c9c4b4" strokeDasharray="5 6" />
                <text x={STRIP_W / 2} y={STRIP_H / 2 + 8} textAnchor="middle" fontSize="34" fill="#b9b3a3" fontFamily="Gaegu, cursive">?</text>
              </g>
            )}
          </g>
          </g>
        )
      })}
      </g>
    </svg>
  )
}
