import { Critter, ExampleMonster } from './doodles'

// The rules as pictures: adapts to Squiggle monster-drawing or Social Bingo mode.
export default function HowToPlay({ big = false, mode = 'squiggle' }) {
  if (mode === 'bingo') {
    return (
      <section className={big ? 'howto big-howto' : 'howto'} aria-label="How to play Social Bingo">
        <div className="howto-pics">
          <figure>
            <Critter size={big ? 110 : 76} color="#2f6fde" />
            <figcaption><span className="num">1</span>Share 3 fun facts about yourself</figcaption>
          </figure>
          <span className="arrow" aria-hidden="true">→</span>
          <figure>
            <Critter size={big ? 110 : 76} color="#e8432e" />
            <figcaption><span className="num">2</span>Mingle &amp; enter nicknames to get Bingo!</figcaption>
          </figure>
        </div>
        <p className="muted small center-text">Meet people in the room · match facts · make a Bingo line</p>
      </section>
    )
  }

  return (
    <section className={big ? 'howto big-howto' : 'howto'} aria-label="How to play">
      <div className="howto-pics">
        <figure>
          <ExampleMonster split size={big ? 150 : 96} />
          <figcaption><span className="num">1</span>Everyone secretly draws one part</figcaption>
        </figure>
        <span className="arrow" aria-hidden="true">→</span>
        <figure>
          <ExampleMonster split={false} size={big ? 150 : 96} />
          <figcaption><span className="num">2</span>Put together: your group's monster!</figcaption>
        </figure>
      </div>
      <p className="muted small center-text">No words needed · no timer · no wrong answers · you can skip</p>
    </section>
  )
}