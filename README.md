# ASTRO — Orbital Merge Game & App

A Retro-NASA planetary drop-and-merge game (Suika-style) built as a fast, zero-dependency **website** and **installable offline app (PWA)**.

![ASTRO Icon](./icons/icon.svg)

## Features
- **11 Illustrated Poster Planets:** Pluto → Mercury → Mars → Venus → Earth → Neptune → Uranus → Saturn → Jupiter → Pulsar → Sol
- **Two Modes:**
  - **Orbit** — Classic orbital physics merge chase with automatic mid-game save/resume
  - **Comet** — Drops a wild fusing Comet every ~8 drops
- **Tactile Controls:** Mouse/touch aim & drop, `←` `→` + `Space`/`Enter`, `S` (Swap), `Q` (Thrust), `R` (Reset)
- **Custom Sub-Stepped Physics Engine:** Smooth settling, wall clamping, gentle merge ripples, and safe danger-line grace timer
- **Web Audio Synth & Haptics:** Procedural chime/plink sound effects with zero external audio assets
- **Installable Offline App (PWA):** Includes manifest, service worker (`astro-v4`), and custom Saturn mission-patch icons for iOS, Android, Windows, and Mac

## Run Locally
Because the game uses ES modules and a Service Worker, serve it over HTTP:

```bash
# Using Node.js (or any static server)
npx serve .
```

Then open `http://localhost:3000`.

## Run Tests
```bash
node --test tests/physics.test.js
```

## Deploy for Free
Host this folder directly on any free static HTTPS platform:
- **GitHub Pages** (free on public repositories)
- **Cloudflare Pages** (free tier)
- **Netlify** (free starter tier)
- **Vercel** (free hobby tier)

## License
MIT
