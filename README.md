# Near Enough

Online playtest build. 2 to 6 players, phones or laptops, with computer players to fill seats. Also a daily set of 5 puzzles and an endless solo run, with leaderboards.

## Run it

```bash
npm install
npm start        # http://localhost:3000
npm test         # rules, side pots and 150 bot games
```

## Put it on Render

1. New > Web Service > pick the `near-enough` repo.
2. Branch `main`, runtime Node, free plan.
3. Build command `npm install`, start command `npm start`.

`/version` shows which build is live.

## Keep the leaderboards

Render's free plan forgets everything when the site sleeps. To keep scores, make a free Redis database at upstash.com and add its two REST values to the Render service under Environment:

- `UPSTASH_REDIS_REST_URL`
- `UPSTASH_REDIS_REST_TOKEN`

Without them, each player's device puts its own score back when they next visit.

## Where things are

| File | What it does |
|---|---|
| `game/config.js` | Every number and mystery card. Change playtest settings here |
| `game/core.js` | Checking answers, ranking them, and the solver |
| `game/engine.js` | The round: betting, deals, payouts |
| `game/bots.js` | Computer players |
| `game/solo.js` | Daily and solo puzzles, scoring, replaying a run |
| `game/boards.js` | Leaderboards |
| `server.js` | Tables, timers, private hands, reconnecting |
| `public/index.html` | The game screen |

Tables and logs live in memory. A restart clears them, so download the game log before leaving.

Fonts: Barlow and Barlow Condensed, SIL Open Font License (`public/fonts/OFL.txt`).
