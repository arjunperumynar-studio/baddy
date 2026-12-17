# Shuttle Rush (Baddy)

An original arcade badminton game for the phone, built as a PWA with TypeScript, Vite and Three.js.
Held in landscape: the left half of the screen is an invisible joystick, the right half reads swipes as shots.
Brief: https://claude.ai/artifact/SZLzfeBNFWuWjto1U8U8Ff

```sh
npm install
npm run dev       # play at http://localhost:5173 (add --host to open it from a phone on the same Wi-Fi)
npm test          # unit tests (Vitest): physics, shot solver, swipes, a full AI-vs-AI match
npm run typecheck
npm run build     # static site in dist/, with a service worker that caches everything
npm run icons     # render public/icons from the logo (headless Chrome)
```

Same setup as Crates and Tilecraft (Vite, `base: './'`, the build-time service worker plugin in `build/`,
`vercel.json` cache headers).

## Layout

| Path | What it holds |
| --- | --- |
| `src/sim/physics.ts` | Shuttle flight: gravity plus quadratic drag (terminal speed 6.8 m/s) at a fixed 120 Hz, net collision, `solveLaunch` (finds the launch speed that lands a shot on a target and clears the net) |
| `src/sim/shots.ts` | The shot table (clear, lift, drop, smash, jump smash, net kill, drive, net shot, block, serves), `readSwipe` and `shotFor` (contact height decides which shots are allowed) |
| `src/sim/game.ts` | `Game`: serving, rally point scoring to 11 or 21 (win by 2, capped), the player's timing window and Perfect band, stamina, Rush meter, hit-stop, and the opponent AI. No rendering, so matches run headless in tests |
| `src/render/scene.ts` | The Three.js court, net, low-poly players, shuttle, trail coloured by pace and landing markers |
| `src/ui/input.ts` | Split-screen touch: floating joystick, double-tap dash, swipe capture. WASD or arrows on a keyboard |
| `src/main.ts` | Menus, HUD, timing ring overlay, game loop and service worker registration |

## How a hit works

When the shuttle is coming to you, the game predicts its path and picks the ideal contact moment: the highest
point you can reach from where you stand. A ring closes on the shuttle as that moment nears. The swing is
timed from when your finger starts to travel; inside the window you hit, in the gold centre it is a Perfect
(more pace, no spread, Rush meter). The swipe's shape picks the shot, its tilt aims it and its speed sets depth.

| Difficulty | Hit window | Perfect band | Aim |
| --- | --- | --- | --- |
| Casual | ±150 ms | ±50 ms | Snaps to left, centre or right |
| Standard | ±90 ms | ±30 ms | Free |
| Pro | ±50 ms | ±15 ms | Free, no landing preview, overhit goes long |
