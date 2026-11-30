# ⚡ PulseGrid Daily

**A bite-sized daily circuit-routing puzzle built natively for Reddit Interactive Posts with Devvit Web (React + Hono + Redis).**

Every day at `00:00 UTC`, Redditors worldwide receive the exact same deterministic **5×5 Signal Grid** (`PulseGrid Daily #N`). Tap conduit tiles to rotate them 90° and route live neon energy from the **Emitter (`⚡`)** through every **Relay (`◆`)** into the **Core (`🎯`)** in **Par** moves.

## Features
- **Deterministic Daily Puzzle (`00:00 UTC`)**: Guaranteed-solvable spanning-tree circuit generator (`mulberry32` seeded by UTC date) with exact Par move calculation.
- **Instant Live Energy Flow**: Connected conduits immediately light up with glowing cyan/orange power propagation and optional Web Audio feedback chimes.
- **Reddit-Native Community Loop**:
  - **Inline Feed Splash Card**: Shows today's puzzle number, your daily streak (`🔥`), total Redditors solved today, and Top 3 fastest circuits right inside the post preview.
  - **Persistent Redis Leaderboard & Streaks**: Daily sorted-set leaderboard (`pg:lb:YYYY-MM-DD`) and per-user streak tracking (`streak`, `bestStreak`, `totalSolved`).
  - **1-Click Spoiler-Free Comment Share**: Post your Wordle-style emoji circuit card (`⚡🟦🔶🎯`) directly into the post's Reddit comments (`SUBMIT_COMMENT` as user) or copy to clipboard.
  - **Unlimited Practice Mode**: Keep playing fresh random grids after solving today's Daily Challenge.

## How to Play
1. Tap **Play Daily Puzzle** on the interactive Reddit post.
2. Tap any rotatable tile to turn it 90° clockwise.
3. Connect continuous power from **⚡ Emitter** to all **◆ Relays** and the **🎯 Core**.
4. Finish at or under **Par** with zero hints for **⭐⭐⭐ (1,200 max score)**, climb the subreddit leaderboard, and post your spoiler-free circuit card to the comments!

## Local Development & Testing
```bash
npm install
npm run test:unit
npm run test:types
npm run lint
npm run build
```

## License
BSD-3-Clause (see `LICENSE`).
