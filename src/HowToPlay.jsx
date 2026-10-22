// The rules shown as one worked round, so a first-time player sees what a "match" is
// before reading anything. Used on the landing page, the player lobby and the shared screen.
export default function HowToPlay({ big = false }) {
  return (
    <section className={big ? 'howto big-howto' : 'howto'} aria-label="How to play">
      <ol className="steps">
        <li><span className="num">1</span><span>Your group gets a prompt</span></li>
        <li><span className="num">2</span><span>Everyone types an answer on their own phone</span></li>
        <li><span className="num">3</span><span>Write the same thing as someone else and your group scores a <strong>match</strong></span></li>
      </ol>

      <div className="example" aria-label="Example round">
        <p className="example-label">Example round</p>
        <div className="example-prompt">
          <span className="depth depth-light">light</span>
          <span>A pizza topping</span>
        </div>
        <ul className="example-answers">
          <li className="hit"><strong>Maya</strong> pepperoni</li>
          <li className="hit"><strong>Leo</strong> Pepperoni!</li>
          <li><strong>Sam</strong> pineapple</li>
        </ul>
        <p className="example-result">Match! Maya &amp; Leo both said “pepperoni”</p>
        <p className="muted small">…and now everyone wants to know why Sam picked pineapple.</p>
      </div>

      <p className="muted small">No timer. You can pass any round. Nothing about you is ever shown on the big screen.</p>
    </section>
  )
}
