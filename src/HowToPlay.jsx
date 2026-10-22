import { ExampleMonster } from './doodles'

// The rules as pictures: three people each draw one part without looking, then the parts
// snap together. Used on the landing page, the player lobby and the shared screen.
export default function HowToPlay({ big = false }) {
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
