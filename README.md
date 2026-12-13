# 🌿 SkyChunk — a tiny WebXR gorilla-tag world

**▶ Play it now (HTTPS, works in a headset browser): https://teamorange801.github.io/skychunk/**

Source: https://github.com/Teamorange801/skychunk (hosted free via GitHub Pages)

One floating chunk of grass in a big blue sky. No other land, no stores, no levels —
just push the ground, swing your arms, and try not to fall off.

- **Engine:** Three.js (WebXR) — `index.html`, `main.js`, `physics.js`, `styles.css`. Locomotion is a direct port of AnotherAxiom's GorillaLocomotion (`Player.cs`) on a small custom physics engine (island colliders, swept-sphere casts, rigidbody integration) in `physics.js`.
- **Locomotion:** Gorilla Tag-style arm swinging (planted-hand pushing). No thumbstick walking.

## Run it

WebXR requires a **secure context**: `https://` or `localhost`.

### Desktop test (no headset needed)

```bash
python3 -m http.server 8000
# open http://localhost:8000
```

Click the scene for mouse-look, then `WASD` to move, `Space` to jump, `Shift` to move faster.

### In VR (Quest / PCVR)

1. Serve the folder over HTTPS. Easiest options:
   - deploy this folder to any static host (Netlify, Vercel, GitHub Pages), or
   - tunnel your local server, e.g. `cloudflared tunnel --url http://localhost:8000`
     (the tunnel gives you an `https://` URL).
2. Open that URL in your headset browser (e.g. Meta Quest Browser).
3. Press **Enter VR**.

## How to move (like a gorilla)

- **Run:** swing your arms down and back, repeatedly. Planting a hand on the grass
  and pushing/swinging is what propels you — air swings give a smaller boost.
- **Jump:** shove a hand down into the grass hard.
- **Climb:** grab the dirt side of the chunk and pull your hand down; your body
  follows the opposite way, just like Gorilla Tag wall climbing.
- **Respawn:** squeeze **both grips** at the same time (or click *Back to the grass*
  on desktop). Falling far below the chunk also respawns you.
- Controllers give a small haptic pulse when you push off a surface.

## Aura RNG (separate game)

A second, simple game in the same style — [`rng.html`](rng.html): roll auras on
mobile or PC (big tap-friendly ROLL button, `Space`/`R` on desktop, auto-roll
toggle). The only aura so far is **Common (1 in 2)** wrapped in white mist;
every finished roll gives Common. Rolls and aura counts save in your browser
(`localStorage`). Rarities live in the `AURAS` table at the top of `rng.js` —
add future auras there. Open it via the **Play Aura RNG** button on the
SkyChunk panel, or directly at `./rng.html`.

## TikTok LIVE gift game

A nearly text-free 9:16 retro overlay — [`live.html`](live.html): a white
block hero with a colour-changing pixel aura. Simple rule: 1 coin = 1 roll
(a 1-coin Rose is 1 roll; rolls cap at 20). Pricier gifts also roll luckier
and hit bigger effects — 100+ coins guarantees Rare-or-better, 1,000+
Epic-or-better, 10,000+ Legendary. Galaxy-tier gifts switch on 5 minutes of
auto-roll for the sender; Lion/Universe-tier gets 10 minutes. 100 likes or
a follow each earn a bonus roll.

A browser page alone can't hear TikTok, so real gifts run through a small
local Node bridge (`gift-bridge/`): it joins your public LIVE room by
@username with the unofficial `tiktok-live-connector` and forwards
gifts/likes/follows to the game. The hosted page includes a rehearsal
simulator so you can practise without going live. Full setup, rules,
LIVE Studio/OBS capture steps and honest limitations:
[`docs/tiktok-live.md`](docs/tiktok-live.md).

## Extras

- Add `?view` to the URL (e.g. `http://localhost:8000/?view`) for a postcard view
  of the whole island — handy for a thumbnail.
- Everything is generated in code for smooth Quest performance.

## Troubleshooting

- **Enter VR button is disabled / "VR NOT SUPPORTED":** you're not in a secure
  context, or the browser has no WebXR. Use `localhost` or an `https://` URL in a
  WebXR-capable browser.
- **No movement in VR:** your hands must actually travel — swing them down/back
  like you're gorilla-running. Small wrist flicks won't register as pushes.
