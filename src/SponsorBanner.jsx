import { useEffect, useRef, useState } from 'react'
import { logEvent } from './db'

export default function SponsorBanner({ code, placement, compact = false }) {
  const logged = useRef(null)
  const openedAt = useRef(null)
  const [open, setOpen] = useState(false)
  const [claimedDeal, setClaimedDeal] = useState(false)

  useEffect(() => {
    setClaimedDeal(false)
    setOpen(false)
    openedAt.current = null
    if (logged.current === placement) return
    logged.current = placement
    logEvent(code, 'ad_impression', { placement, sponsor: 'tech_square_boba' })
  }, [code, placement])

  function handleOpen() {
    openedAt.current = Date.now()
    setOpen(true)
    setClaimedDeal(true)
    logEvent(code, 'ad_click', { placement, sponsor: 'tech_square_boba' })
  }

  function handleClose() {
    const ms = openedAt.current ? Date.now() - openedAt.current : 0
    openedAt.current = null
    setOpen(false)
    logEvent(code, 'ad_close', { placement, sponsor: 'tech_square_boba', ms })
  }

  return (
    <>
      <aside className={compact ? 'sponsor-banner compact' : 'sponsor-banner'} aria-label="Campus sponsor">
        <span className="sponsor-tag">SPONSORED</span>
        <span className="sponsor-text">
          🧋 <strong>Tech Square Boba</strong> — 15% off with code <strong>{code}</strong>!
        </span>
        <button type="button" className="sponsor-cta" onClick={handleOpen}>
          {claimedDeal ? 'View Perk ✓' : 'Get Perk'}
        </button>
      </aside>

      {open && (
        <div className="modal-backdrop" onClick={handleClose}>
          <div className="card stack center modal-card" onClick={(e) => e.stopPropagation()}>
            <span className="sponsor-tag">CAMPUS PERK</span>
            <h3 className="hand big-title">🧋 Tech Square Boba</h3>
            <p className="muted small">Show this code at checkout for 15% off group orders after 6 PM:</p>
            <p className="cue big">POCKET15 · Room {code}</p>
            <button type="button" className="primary wide" onClick={handleClose}>
              Back to game
            </button>
          </div>
        </div>
      )}
    </>
  )
}