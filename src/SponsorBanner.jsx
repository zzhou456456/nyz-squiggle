import { useEffect, useRef, useState } from 'react'
import { logEvent } from './db'

export default function SponsorBanner({ code, placement, compact = false }) {
  const logged = useRef(null)
  const [claimedDeal, setClaimedDeal] = useState(false)

  useEffect(() => {
    setClaimedDeal(false)
    if (logged.current === placement) return
    logged.current = placement
    logEvent(code, 'ad_impression', { placement, sponsor: 'tech_square_boba' })
  }, [code, placement])

  function handleClick() {
    if (claimedDeal) return
    setClaimedDeal(true)
    logEvent(code, 'ad_click', { placement, sponsor: 'tech_square_boba' })
  }

  return (
    <aside className={compact ? 'sponsor-banner compact' : 'sponsor-banner'} aria-label="Campus sponsor">
      <span className="sponsor-tag">SPONSORED</span>
      <span className="sponsor-text">
        🧋 <strong>Tech Square Boba</strong> — 15% off with code <strong>{code}</strong>!
      </span>
      <button type="button" className="sponsor-cta" onClick={handleClick}>
        {claimedDeal ? 'POCKET15 ✓' : 'Get Perk'}
      </button>
    </aside>
  )
}