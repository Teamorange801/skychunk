# 🌿 SkyChunk — a tiny WebXR gorilla-tag world

**▶ Play it now (HTTPS, works in a headset browser): https://teamorange801.github.io/skychunk/**

Source: https://github.com/Teamorange801/skychunk (hosted free via GitHub Pages)

One floating chunk of grass in a big blue sky. No other land, no stores, no levels —
just push the ground, swing your arms, and try not to fall off.

- **Engine:** Three.js (WebXR) — `index.html`, `main.js`, `audio.js`, `styles.css`
- **Locomotion:** Gorilla Tag-style arm swinging (planted-hand pushing). No thumbstick walking.
- **Music:** generative calming WebAudio — soft pads, pentatonic plucks, wind and birds. No audio files.

## Run it

WebXR requires a **secure context**: `https://` or `localhost`.

### Desktop test (no headset needed)

```bash
python3 -m http.server 8000
# open http://localhost:8000
```

Click the scene for mouse-look, then `WASD` to move, `Space` to jump, `Shift` to move faster.
Clicking also starts the music (browsers require a click before audio can play).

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

## Extras

- Press **🎵 Start calming music / 🔇 Stop music** in the panel to toggle the music.
- Add `?view` to the URL (e.g. `http://localhost:8000/?view`) for a postcard view
  of the whole island — handy for a thumbnail.
- Everything is generated in code (grass blades are instanced) for smooth Quest performance.

## Troubleshooting

- **Enter VR button is disabled / "VR NOT SUPPORTED":** you're not in a secure
  context, or the browser has no WebXR. Use `localhost` or an `https://` URL in a
  WebXR-capable browser.
- **No movement in VR:** your hands must actually travel — swing them down/back
  like you're gorilla-running. Small wrist flicks won't register as pushes.
- **Music silent:** click the page (or the music button) once; autoplay policies
  block sound before any interaction.
