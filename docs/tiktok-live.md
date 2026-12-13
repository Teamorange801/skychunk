# TikTok LIVE gift game

**Yes — this works.** Viewers send TikTok gifts, and each gift powers the hero
on screen: more rolls, luckier rolls, and bigger effects the pricier the gift.
This document is the whole setup. Read the "honest limits" section first so
there are no surprises mid-stream.

## How it fits together

```
TikTok LIVE room
      │  (unofficial connector, Node.js on YOUR PC)
      ▼
gift-bridge/server.mjs ──Socket.IO──▶ live.html  (the game, 9:16)
      ▲
      └── you run this. GitHub Pages cannot do this part.
```

- **`live.html` / `live.js` / `live.css`** — the game itself. Works anywhere
  static files work, including GitHub Pages — but there it can only run the
  built-in **rehearsal simulator**. A browser page cannot join TikTok's LIVE
  socket on its own.
- **`gift-bridge/server.mjs`** — a small Node program you run on the same PC
  as your streaming software. It joins your LIVE room by @username, listens
  for gifts/likes/follows/chat, and forwards them to the game page.
  It also serves the game at `http://localhost:3000/live.html`.
- There is **no official public TikTok API that streams gift events** to
  hobby projects. The bridge uses the well-known unofficial
  [`tiktok-live-connector`](https://github.com/zerodytrash/TikTok-Live-Connector)
  (reverse-engineered Webcast socket). TikTok can change its protocol without
  notice, so treat this as "works today, may need an update later", not a
  guaranteed interface. TikTok's own reviewed developer programmes are aimed
  at approved partners/creators, not self-serve gift feeds.

## What a gift does (the game rules)

The rule is deliberately simple: **1 coin = 1 roll** — a 1-coin Rose is
exactly 1 roll, a ×10 Rose streak (10 coins) is 10 rolls, a 25-coin gift is
25 rolls — capped at **20 rolls** so a huge gift doesn't queue thousands of
reveals. Rewards scale with the gift's **total coin value** (unit price ×
streak count, as reported by TikTok — never guessed from the gift's name).
The bridge maps the connector's `diamondCount` price field to coins; coins
are what viewers spend. (TikTok pays creators in Diamonds at its own rate —
that's separate and not shown in the game.)

| Total coins | Rolls | Luck | Effect | Guarantee |
| --- | --- | --- | --- | --- |
| under 10 | = coins | ×1 | sparkle | — |
| 10–99 | 20 (cap) | ×2 | power pop / big burst | — |
| 100–999 | 20 | ×3 | epic storm (screen shake) | best roll ≥ Rare |
| 1,000–9,999 (e.g. Galaxy) | 20 | ×4 | legendary supernova (shake + flash) | best roll ≥ Epic |
| 10,000+ (e.g. Lion) | 20 | ×5 | legendary supernova | best roll ≥ Legendary |

Each roll draws an aura (Common → Mythic). Luck multiplies the rarer weights,
so a Galaxy isn't just *more* rolls — every roll is luckier too. On stream
the stage stays nearly text-free: the block hero, its aura (which changes
colour to the best rolled aura), the aura name, a one-line gift banner
(name + gift + coins/rolls), and the coin/level counters. Session stats
live in the setup panel only (saved in the browser's local storage).

**Auto-roll mode:** a Galaxy-tier gift (1,000+ coins, or a gift named
Galaxy) switches auto-roll on for **5 minutes**; a Lion/Universe-tier gift
(named Lion/Universe, or 29,999+ coins) switches it on for **10 minutes**.
While it's on, the sender who triggered it gets **1 free roll every
5 seconds** (credited to them, aura name flashes on screen), and a small
`AUTO mm:ss` chip counts down in the corner. A new big gift switches the
beneficiary to that sender and keeps whichever remaining time is longer.
The timer survives a page reload.

Auras, in ascending order: Common, Cloudy, Mist (the commons), Uncommon,
Rare, Crystal, Epic, Void, Legendary, Galaxy, Mythic.

Free interactions, so non-gifters aren't invisible:

- **100 likes = +1 bonus roll** (credited to the most recent gifter).
- **Follow = +1 bonus roll.**
- Chat is received by the bridge but not displayed on the stage.

Streakable gifts (hold-to-send) are handled correctly: intermediate updates
only tick the banner counter up; the reward is paid **once**, on the final
cumulative count, so nobody is double-paid or short-changed.

## Before you go live — checklist

1. **You can actually go LIVE with gifts.** Open TikTok → create → LIVE.
   Eligibility (age, region, follower threshold, Gifts availability) is set
   by TikTok and changes over time — if the LIVE button/gifts aren't offered
   to your account yet, no overlay can fix that. Check there first.
2. **A PC.** In-app phone LIVE cannot load a browser overlay by itself. The
   normal routes are **TikTok LIVE Studio** (TikTok's own PC app) or OBS.
   You'll capture the game window into whichever you use (below).
3. **Node.js 20+** on that PC (for the bridge). No TikTok password or session
   cookie is ever needed or asked for — the bridge only reads your public
   LIVE room by username. Never type your password into this project.

## Setup (one time)

```bash
cd gift-bridge
npm install
```

## Rehearse first (no stream needed)

```bash
node ../gift-bridge/server.mjs        # run from anywhere, or:
cd gift-bridge && npm start
```

Open <http://localhost:3000/live.html> and click the simulator buttons
(Rose → Lion). Or skip the server: the deployed page at
<https://teamorange801.github.io/skychunk/live.html> has the same simulator.
`?demo=1` auto-runs a gift rush; `?overlay=1` shows the clean stream view.

Phone-test the bridge without going live:

```bash
curl -X POST http://localhost:3000/api/simulate \
  -H 'content-type: application/json' \
  -d '{"type":"gift","uniqueId":"tester","nickname":"Tester","giftName":"Galaxy","diamondCount":1000,"repeatCount":1,"giftType":2,"repeatEnd":true}'
```

## Go live

1. Start your TikTok LIVE (LIVE Studio or OBS route) **on the same PC**.
2. Start the bridge with your handle:
   `cd gift-bridge && npm start -- @your_username`
   (or start it bare and use the Connect box on `live.html`.)
   The bridge must join **while you are LIVE** — joining an offline room
   fails with a clear banner message. It auto-reconnects if the socket drops.
3. Open `http://localhost:3000/live.html?overlay=1` in a browser window.
   Use the non-overlay page while rehearsing so you can see bridge status.
4. Put that window on stream:
   - **OBS:** add a *Browser Source* pointing at
     `http://localhost:3000/live.html?overlay=1`, sized **1080 × 1920**
     (9:16 vertical, TikTok's phone view). Keep the bridge window on this PC.
   - **TikTok LIVE Studio:** capture the game browser window as a source
     (window/screen capture), cropped to the same 9:16 area. Menu names vary
     by version — window capture always works.
5. Pin a chat message telling viewers the rules, e.g.:
   *"1 coin = 1 roll for the hero (cap 20)! Galaxy = 5 min auto-roll,
   Lion/Universe = 10 min auto-roll. 100 likes or a follow = bonus roll!"*
6. Test with a second account sending the cheapest gift (🌹 Rose) — only if
   you're comfortable spending the coins; the simulator covers everything else.

## Honest limits & risks

- **Unofficial connector.** It reverse-engineers TikTok's Webcast socket and
  uses a third-party signing service (Euler Stream, free tier with limits;
  set `SIGN_API_KEY` in the environment if your plan requires a key).
  TikTok may rate-limit, change the protocol, or block tools like this.
  Your account could in theory be flagged for using unofficial tooling —
  reading public events is low-risk compared to e.g. automated chatting
  (which this project deliberately never does), but the risk is not zero.
- **Static hosting can't hear gifts.** The GitHub Pages copy of `live.html`
  is rehearsal-only. Real gifts need the bridge running locally and the
  page opened from `http://localhost:3000` (HTTPS pages also can't reliably
  reach a plain-`http://localhost` bridge — hence localhost, not Pages).
- **Coin counts** come from the connector's gift metadata (its
  `diamondCount` field). If TikTok withholds a price, the game falls back to
  "1 coin each" so the gifter still gets their rolls instead of nothing.
- **Public names.** Gifters' nicknames/@handles already appear in your LIVE
  chat; the overlay shows the same public info. Nothing is uploaded anywhere.
- **Not affiliate-grade uptime.** For a monetised production show, look at
  TikTok's reviewed LIVE integrations or a managed LIVE API provider.
  For a fun first stream, this setup is exactly the sweet spot.

## Troubleshooting

| Symptom | Fix |
| --- | --- |
| "Could not join @you — are they LIVE?" | Start the LIVE first, then reconnect. The room must exist. |
| Bridge page says "demo mode (no bridge found)" | Start `gift-bridge` (`npm start`) and reload `http://localhost:3000/live.html` — not the github.io URL. |
| Connected, but no gifts | Send a test Rose from a second account while LIVE. Check the bridge terminal for `connected to @you (room …)`. Some rooms/regions withhold events. |
| Overlay looks cropped in OBS | Browser Source must be 1080×1920; use `?overlay=1`. |
| Awards look up to date on Windows but stale for a friend | Pages deploys take ~30s after push; hard-refresh. |
| `node`/`npm` not found | Install Node 20+ from nodejs.org, then re-open the terminal. |

## Files

| File | What |
| --- | --- |
| `live.html` / `live.js` / `live.css` | The game + simulator + bridge client |
| `gift-bridge/server.mjs` | Local bridge (serves the game, forwards TikTok events) |
| `gift-bridge/package.json` | Bridge deps (`tiktok-live-connector`, `socket.io`) |
| `docs/tiktok-live.md` | This file |
