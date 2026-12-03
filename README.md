# Pocket Games

**Live app:** https://testing-11997.web.app  
**Facilitator Operations Dashboard:** https://testing-11997.web.app/?dashboard=1

Pocket Games is a zero-install, room-code icebreaker web app built for the first ten minutes of a club meeting or student mixer. It bundles two game modes (**Squiggle** and **Social Bingo**) with a real-time **Facilitator Operations Dashboard** for live room monitoring, cross-session analytics, and A/B testing.

One shared screen (laptop or projector) displays the 4-letter room code, QR code, mode selector, picture rules, host script, and a non-intrusive campus sponsor banner on the lobby and results screens. Everyone else joins on their own phone browser with no app download or account required.

## Game Modes

### Mode 1: Squiggle (Small groups of 2–5)
1. The host selects a group size (dynamically capped to the number of participants in the room) and number of monsters.
2. Each player secretly draws one horizontal strip of a monster (head, body, or legs) or uses tap-to-place stamps. Strips line up along shared seam dots.
3. Strips reveal together on one phone. Credits stay hidden until the group points and guesses who drew each part.
4. Groups advance once a majority taps Ready, rotating body parts each round.
5. Once all groups finish, the shared screen runs a Monster Parade where every phone votes for a favourite (group-level, never individual).
6. Each player receives a keepsake gallery of their group's monsters with member names and a 4-question anonymous emoji survey.

### Mode 2: Social Bingo (Whole room)
1. Each player enters a unique nickname and 3 distinct fun facts about themselves.
2. The host configures the board size (2×2 to 5×5), Bingos required to win, and number of winners, then generates custom boards from the room's submitted facts.
3. Players mingle to find who wrote each fact, tap the square, and claim it using **Quick-Select Name Tags** (1-tap peer chips) or **manual nickname typing** (controlled live via feature flag), with unclaim support if tapped by mistake.
4. When the target number of winners complete their Bingos, the shared screen displays the winner board and players get their match recap plus the 4-question emoji survey.

## Facilitator Operations Dashboard (`?dashboard=1`)

- **Live A/B Testing & Feature Flags:** Toggle `quickSelectTags` (Tags vs. Typing in Social Bingo) and `showBannerAd` (Host lobby/results sponsor banner visibility) in real time across all connected devices via `config/flags`.
- **Cross-Session Analytics:** Aggregates total sessions and players, average comfort ratings (overall and ESL-specific), A/B claim speed and failure rates (Tags vs. Typing), and sponsor banner views/clicks directly in the browser.
- **Live Room Monitoring & Controls:** View active and past rooms, spot stalled groups or players with 0 claims (without exposing private drawings or fun facts), jump into any host view, export session CSVs, or close/delete rooms.

No countdown timers are used anywhere, and skipping is always allowed. In Squiggle, the shared screen never displays an individual's name or drawing. Player session IDs persist in `localStorage` so accidental phone refreshes do not drop players mid-game.

## Run Locally

```bash
npm install
npm run dev
```

Without a `.env.local` file (or with `VITE_FIREBASE_DATABASE_URL` left empty), the app runs in **local demo mode**: state is stored in `localStorage` and synced across browser tabs, allowing multi-player testing without a backend.

## Firebase Setup & Deployment

1. Create or join a Firebase project (`testing-11997`) with **Realtime Database** and **Hosting** enabled.
2. Copy `.env.example` to `.env.local` and fill in your Firebase Web app config values (never commit `.env.local`).
3. Log in and select the project:
   ```bash
   npx firebase-tools login
   npx firebase-tools use testing-11997
   ```
4. Build and deploy both Hosting and Database Rules:
   ```bash
   npm run build
   npx firebase-tools deploy --only hosting,database --project testing-11997
   ```

`database.rules.json` allows read/write under `rooms/{CODE}` and `config/flags`, plus top-level read on `rooms` for the Operations Dashboard. This is intended for prototype and study use with no sensitive personal data, not for production hardening.

## Study Data Export

From the host screen footer or the Operations Dashboard, **Download study data (CSV)** exports seven anonymized tables per session:
`players`, `rounds`, `answers`, `bingo`, `survey`, `votes`, and `events`.

Players are aliased as `P1`, `P2`, etc. in join order. Names, fun facts, and raw drawings are never exported—only game mode, active feature flags (`quick_select_tags`, `banner_ad`), stroke counts, ink length, stamp usage, server-timestamped event timings, skips, credit flips, bingo claim method/speed (`avg_claim_sec`), ad impressions/clicks, and votes.

## Code Map

- `src/App.jsx`: URL query routing (`?room=`, `?host=`, `?dashboard=1`) and landing screen
- `src/db.js`: Firebase Realtime Database wrapper (`serverTimestamp()`, `DEFAULT_FLAGS`) with `localStorage` fallback and event logger
- `src/game.js`: room codes, grouping, part rotation, seam dots, themes, round state, and Social Bingo board generation & claim verification
- `src/doodles.jsx`: hand-drawn SVG illustrations, wobble filter, and monster renderer
- `src/DrawPad.jsx`: finger-drawing canvas, pen colours, stamps, and undo
- `src/HowToPlay.jsx`: picture-based rules for both game modes
- `src/Host.jsx`: shared display with mode switcher, lobby script/setup, dynamic Squiggle group-size capping, sponsor banner, live progress, parade/winner board, and play-again reset
- `src/Player.jsx`: mobile player flow for Squiggle and Social Bingo (Quick-Select Tags vs. typing A/B modal, claim timing telemetry, `localStorage` reload persistence) and post-game survey
- `src/Dashboard.jsx`: Facilitator Operations Dashboard with live A/B feature flag toggles, cross-session analytics, live room monitoring, and close/delete controls
- `src/export.js`: anonymized 7-table CSV exporter

## Team

Built by **Team NYZ** (Yeoram Seo, Nicholas Reed, and Zixin Zhou) at Georgia Tech.
````[cite: 5, 88]