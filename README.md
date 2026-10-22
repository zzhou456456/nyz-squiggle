# Squiggle: Sprint 3 learning prototype (Team NYZ)

A room-code icebreaker for the first minutes of a club meeting, built to need almost no language.
One shared screen shows the code, how to play, and a host script. Everyone else plays on their own phone
in groups of about three:

1. Each person secretly draws one strip of a monster (head / body / legs), or uses stamps. Strips meet at shared dots.
2. The strips are revealed together. Credits stay hidden until the group guesses who drew what.
3. The group moves on when a majority taps Ready. Three monsters, with parts rotating each time.
4. When every group is done, the shared screen runs a monster parade and every phone votes for a favourite (group-level, never individual).
5. Each player gets a gallery of their group's monsters and a 4-question emoji survey.

No timer anywhere, and skipping is always allowed. The shared screen never shows a name or a single person's drawing.
Design rationale: `../Squiggle_Critique_and_Redesign.md`.

## Run locally

```bash
npm install
npm run dev
```

With no `.env.local`, the app runs in **local demo mode**: the "database" lives in localStorage,
so you can play by opening several tabs of the same browser (one host, the rest players).

## Use Firebase (real phones)

1. Create a Firebase project, then add a **Realtime Database** and a **Web app**.
2. Copy `.env.example` to `.env.local` and fill it in from the web app config.
3. `npx firebase-tools login`, then `npx firebase-tools use --add` and pick the project.
4. `npm run build && npx firebase-tools deploy --only hosting,database`

`database.rules.json` allows open read/write under `rooms/{CODE}` only. That is fine for a class
prototype with no personal data, and **not** for production.

## Study data

On the host screen, **Download study data (CSV)** saves six files per session:
`players`, `rounds`, `answers`, `survey`, `votes`, `events`. Players appear as P1, P2… in join order.
Names and drawings are never exported (only stroke counts, ink length, stamps, timing, skips, credit flips and votes).

## Code map

- `src/db.js`: Firebase wrapper with the localStorage fallback, plus the event logger
- `src/game.js`: room codes, grouping, part rotation, seam dots, themes, round state
- `src/doodles.jsx`: hand-drawn illustrations, wobble filter, monster renderer
- `src/DrawPad.jsx`: finger drawing, colours, stamps, undo
- `src/HowToPlay.jsx`: picture-only rules
- `src/Host.jsx`: shared screen: lobby + script, group progress, parade with live votes
- `src/Player.jsx`: phone flow: join → lobby → draw → reveal and guess → parade vote → gallery + survey
- `src/export.js`: CSV export

AI disclosure: the code was written by Claude (Opus 5.5), directed by Zixin Zhou, as part of
Sprint 3. See the notebook for the full AI-use note.
