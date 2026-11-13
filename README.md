# Squiggle: Sprint 4 learning prototype (Team NYZ)

A room-code icebreaker for the first minutes of a club meeting, now supporting two modes for A/B testing: **Squiggle** (collaborative drawing that needs almost no language) and **Social Bingo** (room-wide fact mingling).
One shared screen shows the code, mode selector, how to play, and a host script. Everyone else plays on their own phone:

### Mode 1: Squiggle (Groups of ~3)
1. Each person secretly draws one strip of a monster (head / body / legs), or uses stamps. Strips meet at shared dots.
2. The strips are revealed together. Credits stay hidden until the group guesses who drew what.
3. The group moves on when a majority taps Ready. Three monsters, with parts rotating each time.
4. When every group is done, the shared screen runs a monster parade and every phone votes for a favourite (group-level, never individual).
5. Each player gets a gallery of their group's monsters and a 4-question emoji survey.

### Mode 2: Social Bingo (Whole room)
1. Each player enters a unique nickname and 3 distinct fun facts about themselves.
2. The host sets the board size, Bingos needed to win, and number of winners, then generates custom boards from everyone's facts.
3. Players mingle to find who wrote each fact, tap the square, and enter that person's nickname to claim it (or unclaim if tapped by mistake).
4. Once the target number of winners get Bingo, the shared screen shows the winner leaderboard and everyone gets their recap and the 4-question emoji survey.

No timer anywhere, and skipping is always allowed. In Squiggle, the shared screen never shows a name or a single person's drawing.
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

On the host screen, **Download study data (CSV)** saves seven files per session:
`players`, `rounds`, `answers`, `bingo`, `survey`, `votes`, `events`. Players appear as P1, P2… in join order.
Names, fun facts, and drawings are never exported (only game mode, stroke counts, ink length, stamps, timing, skips, credit flips, bingo claims/wins, and votes).

## Code map

- `src/db.js`: Firebase wrapper with the localStorage fallback, plus the event logger
- `src/game.js`: room codes, grouping, part rotation, seam dots, themes, round state, plus Social Bingo board generation and claim verification
- `src/doodles.jsx`: hand-drawn illustrations, wobble filter, monster renderer
- `src/DrawPad.jsx`: finger drawing, colours, stamps, undo
- `src/HowToPlay.jsx`: picture-only rules for both modes
- `src/Host.jsx`: shared screen: mode toggle, lobby + script/setup, group/player progress, parade or winner board, play-again reset
- `src/Player.jsx`: phone flow for Squiggle (join → lobby → draw → reveal and guess → parade vote → gallery) and Social Bingo (join → 3 facts → bingo board & claim modal → recap), plus survey
- `src/export.js`: CSV export

AI disclosure: the code was written by Claude (Opus 5.5), directed by Zixin Zhou, as part of
Sprint 3, and extended with Social Bingo for Sprint 4. See the notebook for the full AI-use note.
