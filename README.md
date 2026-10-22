# SamePage: Sprint 3 learning prototype (Team NYZ)

A room-code group game for the first minutes of a club meeting. One shared screen shows the code
and progress. Everyone else plays on their own phone in groups of about four. Each round, one player
picks a prompt (light / medium / deeper), everyone types an answer privately, and the group tries to
**match** each other. At the end, each player sees a roster of their group and fills in a 4-question survey.

The features follow the Sprint 2 feature analysis (only the items scoring 2 or higher): room code,
typed private input, simultaneous small groups, a choice of three prompt depths, majority-ready
pacing (no countdown), join-in-progress, and an end-of-session roster. The shared screen never
shows a name or an answer.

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

On the host screen, **Download study data (CSV)** saves five files per session:
`players`, `rounds`, `answers`, `survey`, `events`. Players appear as P1, P2… in join order.
Names and answer text are never exported (only answer length, timing, pass/match flags).

## Code map

- `src/db.js`: Firebase wrapper with the localStorage fallback, plus the event logger
- `src/game.js`: room codes, grouping, answer matching, round state
- `src/prompts.js`: prompt library by depth
- `src/Host.jsx`: shared screen
- `src/Player.jsx`: phone flow: join → lobby → pick / answer / reveal → roster + survey
- `src/export.js`: CSV export

AI disclosure: the code was written by Claude (Opus 5.5), directed by Zixin Zhou, as part of
Sprint 3. See the notebook for the full AI-use note.
