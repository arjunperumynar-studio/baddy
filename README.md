# Shuttl (repo: baddy)

An original arcade badminton game for the phone, built as a PWA with TypeScript, Vite and Three.js.
Held either way up: the left half of the screen is an invisible joystick, the right half reads swipes as shots.
Brief: https://claude.ai/artifact/SZLzfeBNFWuWjto1U8U8Ff

```sh
npm install
npm run dev       # play at http://localhost:5173 (add --host to open it from a phone on the same Wi-Fi)
npm test          # unit tests (Vitest): physics, shot solver, swipes, a full AI-vs-AI match
npm run typecheck
npm run build     # static site in dist/, with a service worker that caches everything
npm run icons     # render public/icons from the Shuttl mark in src/ui/logo.ts (headless Chrome)
```

Same setup as Crates and Tilecraft (Vite, `base: './'`, the build-time service worker plugin in `build/`,
`vercel.json` cache headers).

## Layout

| Path | What it holds |
| --- | --- |
| `src/sim/physics.ts` | Shuttle flight: gravity plus quadratic drag (terminal speed 6.8 m/s) at a fixed 120 Hz, net collision, `solveLaunch` (finds the launch speed that lands a shot on a target and clears the net) |
| `src/sim/shots.ts` | The shot table (clear, lift, drop, smash, jump smash, net kill, drive, net shot, block, serves), `readSwipe` and `shotFor` (contact height decides which shots are allowed) |
| `src/sim/game.ts` | `Game`: singles or doubles, serving and the doubles service order, rally point scoring to 11, 15 or 21 (win by 2, capped), the timing window and Perfect band, stamina, Rush meter, hit-stop, doubles formations and the AI. No rendering, so matches run headless in tests |
| `src/sim/profile.ts` | Player profiles: stats (power, speed, stamina, timing, aim) and equipped gear, combined by `effectiveStats` |
| `src/render/scene.ts` | Renders a match: camera (follows the shuttle a little, zoom from Settings, landscape or portrait framing), shuttle with tumble on mishits, ribbon trail coloured by pace, and depth cues: shadow, drop line, expected-landing ring (lime in, coral out) and the reach ring |
| `src/render/venues.ts`, `src/render/venueTextures.ts` | The four other venues (Glasshouse, Lantern night, Rooftop, Seaside pavilion) and their canvas textures: skies, tiles, decks, pavers, sand, sea, glass, leaves, awnings, facades |
| `src/render/arena.ts` | The venue: a warehouse tournament hall with a show court, practice courts, stands with a crowd that cheers long rallies, ad boards, umpire's chair, trusses and lights |
| `src/render/scoreTable.ts` | The scorer's table at the far end: a seated referee between two flip-card stands that show the score, each flipping by itself when a point is won |
| `src/render/stage.ts` | The Character page's scene: the chosen character, and the walk off and on when it changes |
| `src/render/feather.ts`, `src/render/shuttle.glb` | The parts both 3D shuttles are built from (feather, quill, thread, cork, band), with their materials and the dye that climbs a feather. Rebuild the model with `scripts/shuttle.py` in Blender |
| `src/render/shuttleHome.ts` | The scrolling home's 3D shuttle: a pose and a dyed feather for each option, and the spring that follows the scroll |
| `src/render/athlete.ts`, `src/render/strokes.ts` | The players (Character page: Tour pro, Smasher, Operator, Sprinter, Wall or Ace). Picking one casts the others as partner and opponents. Each is a skinned model in `public/models/` with a clip for each stroke. `strokes.ts` lines each clip's contact up with the hit, and the racket arm is bent to meet the shuttle. |
| `src/render/outfit.ts`, `src/render/parts.json` | Dresses a player in the shop's gear: dyes the shirt, shorts, socks and shoes with patterns, and builds the rackets. `parts.json` says which part each point of a model is on; run `npx tsx scripts/outfit-parts.ts` whenever a player model changes |
| `src/render/fitting.ts` | The shop's player: turn with a swipe, zoom with a pinch or the wheel, double tap to reset |
| `src/render/motion.ts` | How a player is really moving, for the legs and the lean, so nobody runs on the spot |
| `src/render/people.ts` | The crowd, umpire and referee: eight low-poly people as instanced meshes, with arms raised in the vertex shader |
| `src/render/textures.ts` | Court mats, concrete, maple planks, cladding, windows, boards, feathers and net mesh, drawn on canvases at start-up. The Textured court (Court in Settings, or `?floor=plain` for the older one) lays shading baked in Blender over them: `public/court/`, made by `scripts/court.py` |
| `src/render/style.ts` | The art-style feature flag: Polished (default) or Classic; also the venue and player choices |
| `src/ui/input.ts` | Split-screen touch: floating joystick, double-tap dash, swipe capture. WASD or arrows on a keyboard |
| `src/ui/roster.ts` | The characters (summary, stats) and venues offered on the Character and Format pages |
| `src/ui/shop.ts`, `src/ui/shopPage.ts` | The shop (Shop in Settings, on by default, or `?shop=off`): what it sells, coins, what you own and wear (kept on the device), and its page. Boosts are points on the stat bars and always cost something elsewhere. The pictures are in `public/img/shop` |
| `src/ui/home.ts` | The scrolling home: `HOME_OPTIONS`, the words, the dots and arrow, and the hint that there is more below |
| `src/ui/record.ts` | Your record: `Tally` follows a match through its events and `addMatch` adds it when it finishes (a match you quit doesn't count). Running totals, the last ten results and where the last 40 of each shot went, kept in localStorage (`shuttl.record.v1`). Also the play styles |
| `src/ui/help.ts`, `src/ui/helpClips.ts` | How to play: a sheet of cards over home or the pause menu, closed by a swipe down. The clips (`public/help`) were filmed from the game; `helpClips.ts` holds where the shuttle and players are in each frame, so the thumb, ring and labels can be drawn on top. Re-film both together |
| `src/ui/profile.ts`, `src/render/shuttle.ts` | The Profile page: a 3D shuttle whose 16 feathers are dyed by how often you play each shot. Drag to spin it, or open it out flat into the fan. A shot opens the Shots page, with where it lands |
| `src/ui/audio.ts` | Every sound goes through `sfx`. Holds the Classic set (`strikeSound`, `hitPitch`: knocks that get crisper with better timing), the output with its echo and limiter, and the haptic buzz |
| `src/ui/courtside.ts`, `src/ui/clips.ts`, `public/sounds/` | The Courtside set (Sounds in Settings, on by default): real recordings (all CC0, see `public/sounds/CREDITS.md`) for each stroke, footsteps, the net, a crowd that hushes as a rally grows and shouts in no language at all, and a bed for each venue. `scripts/cut-sounds.py` cuts the clips from their recordings and writes `clips.ts`. Until a clip has loaded, its Classic version plays |
| `src/ui/zoom.ts` | The Zoom setting: 60% to 160%, 100% by default |
| `src/ui/tap.ts`, `src/ui/fade.ts` | What a tapped button does, and the fade that follows from home into a page or a match, through the colour of the option you chose. Help slides up instead. With reduced motion there is no fade |
| `src/main.ts` | Menus, HUD, the timing ring, the power and timing readout, game loop and service worker registration |

## Players, doubles and PvP

A match holds 2 or 4 player slots in `game.players`, team `p` (near side) first. Each slot has its own body,
stamina, timing state and a controller: `human` (this device's input), `ai`, or `remote`, which is driven
from outside through the same calls as a human (`swing(sw, age, slot)`, `dash(slot)` and the
slot's `move`). `settings.controllers` sets them, so a second local player or a networked one only needs an
input source; the rules don't change. `game.you` is the slot this device plays, and `game.P`, `stamina`,
`ideal`, `move` and `canDive` read that slot.

Doubles (`settings.format = 'doubles'`): the wide court for rallies; serves go diagonally, past the short
service line and short of the doubles long service line (0.76 m inside the back line). The server's court
follows their side's score (right when even); win on your serve and you swap courts and serve again, lose it
and the serve passes to the player in the matching court. Only the receiver may return the serve. After a
lift the defending pair goes side by side and the attackers front and back (`Game.home`). For each incoming
shot one teammate owns it (`ownerOf`): the one nearer its flight, with a little priority for a person.

Each slot has a profile (`settings.profiles`): stats are multipliers around 1 (power scales smash pace,
speed scales running, stamina scales costs and recovery) plus gear per slot (racket, shoes, shirt, shorts,
strings, grip) whose mods add on top. The default profile plays exactly like before stats existed.

## How a hit works

When the shuttle is coming to you, the game predicts its path and picks the ideal contact moment: the highest
point you can reach from where you stand. A ring closes on the shuttle as that moment nears. The swing is
timed from when your finger starts to travel; inside the window you hit, in the gold centre it is a Perfect
(more pace, no spread, Rush meter). You can be on any side of the shuttle (reach 1.4 m); the stroke is
picked from where it is met. Dives are switched off for now (`DIVES_ENABLED` in `src/sim/game.ts`, too strong in play testing); when on, a low shuttle in front that is out of reach is dived for automatically (up to 3.6 m) when you keep running at it or swipe at it. The return is a high lift towards the back (stick only or a long swipe) or a flat net reply (short swipe), weaker the further the stretch; 3 to 15% catch the net. A swipe made while still out of reach is kept, and plays as a normal stroke if you then run into reach. Towards the edges of the window the shot wobbles (early goes long and pulled,
late falls short and pushed), and at the very edge it can come off the frame. The swipe's shape picks the shot, its tilt aims it and its speed sets depth.

| Difficulty | Hit window | Perfect band | Reach | Aim |
| --- | --- | --- | --- | --- |
| Casual | ±150 ms | ±50 ms | 2.1 m | Snaps to left, centre or right |
| Standard | ±90 ms | ±30 ms | 1.75 m | Free |
| Pro | ±50 ms | ±15 ms | 1.4 m | Free, no landing preview, overhit goes long |

Hits past 1.4 m are stretches: never Perfect, and they wobble more the further out they are.

## Brand

Sorbet palette (cream `#fff5ee`, peach `#ffb3a7` for you, lavender `#b8a4f0` for the opponent, mint for "in",
gold `#ffcf6e` for Perfect, ink `#3b2f4a`), the pleated-skirt shuttle mark in `src/ui/logo.ts`, and two
typefaces bundled in `public/fonts` (SIL Open Font License): Young Serif (its lining figures made the default by `scripts/lining-figures.py`) for the wordmark, titles, callouts and score
(`--display` in `src/ui/styles.css`, `DISPLAY` in `src/render/textures.ts`), and Instrument Sans for all other text (`--text`).

The match score is only on the flip cards at the far end of the court (`src/render/scoreTable.ts`); the header holds
pause, the Rush bar, and a line that says "Game point" or counts a long rally. Whoever is serving stands in a gold
circle on the floor (`serveMark` in `src/render/scene.ts`), which fades once the serve is struck. `FAR_END` in `src/render/textures.ts`
sets how far the table, boards and stands sit behind the court.

## Homepage and help

The app opens as one movement on Sorbet ink (`src/ui/splash.ts`). It starts as the exact picture of Android's launch screen (the finished
mark, same size and place, on the manifest's `background_color`), which `vite.config.ts` writes into the HTML. "shuttl" fades in below it while it holds still, then the
mark folds its fan and flies up, becoming home's 3D shuttle on the way while the ink warms to peach. It waits on the still mark until the 3D is
ready. A tap hurries it; reduced-motion users get a fade. If the icon changes, change the mark in `splash.ts` to match.

Home is a 3D shuttle over a list of big words (Play, Character, Format, Profile, Settings). The list is a native scroller that covers
the screen and snaps to a stop for each word. The words themselves don't scroll: `HomeScroller` moves them, so the chosen one always
sits in the same place, the next three show below it, smaller and fainter, and one scrolled past fades out upwards. `ShuttleHome` follows the scroll position, tumbling to that option's pose while its feather
fills with colour. A sideways drag turns it and moves the list along with it (left for the next option). Until the first scroll the list lifts a little now and then to show it moves.
Add a page by adding an entry to `HOME_OPTIONS` in `src/ui/home.ts` (its `id` is the page's `data-go` name).
Home screen in Settings is a feature flag (Shuttle by default, or Court), kept in `localStorage` as `shuttl.home` (`readHome` in
`src/render/style.ts`) and overridable with `?home=court`. No match is simulated behind the shuttle, but the court is drawn once
underneath whenever its cast changes, so that starting a match doesn't stall. Mock: https://claude.ai/artifact/VgKtVw9JgbrNiYRoNxeumo

The Court home is the live attract-mode rally with separate floating buttons: a Character card and a Format card, then Play
between Help and Settings, with a sound button at the top right. Each opens a page of its own (`.page` in `index.html`) with a back arrow. Character shows the
character standing on a stage of their own (`src/render/stage.ts`, drawn on the match's canvas in place of the match): swiping, the
chevrons or the arrow keys walk them off and the next one on, using the `Idle` and `Walk` clips in each model. Format has mode, opponent,
points and venue. Settings is one page: Controls and Display. A
character's summary, backdrop and stats live in `src/ui/roster.ts`. Stats are real multipliers for the match (`lineup()` gives every
player in it their character's), each set adds up to 3. Any element
with `data-go="page"` opens that page, so a new one (a shop, say) needs a section, a card and its id in `panels()`.
Changing the venue or art style reloads and comes back to the same page. Tips show in a floating card at the bottom during play, and How to
play opens as a bottom sheet from the pause menu. Stamina is an arc beside your player (`drawStamina` in `src/main.ts`), gold when
low; it is never drawn for the CPU, who tires, slows and recovers by the same rules. Zoom is a percentage in Settings (tap the number to reset to 100%); there is no pinch or wheel zoom.
Return to centre (off by default) walks the player back to base after their shot; off, they only move when told
to (`autoCentre` in `src/sim/game.ts`). The double-tap dash works either way.
Your hits sound crisper the better they are timed: a mishit is a dull knock around 420 Hz, a Perfect a bright crack
around 1500 Hz. Other players' hits play one quieter middle sound. A Perfect smash gives the screen a slight shake (not with reduced motion on).
Haptic feedback (on by default) uses `navigator.vibrate`, which Safari on iPhone lacks; the row says so there.
Running sensitivity (1 to 5, default 3) sets how far the thumb travels to reach full running speed; top speed
and the dead zone are the same at every level (`readStick` in `src/ui/input.ts`).
Early swings get 1.5 times the window of late ones (`EARLY` in `src/sim/game.ts`).
Shot tolerance (0 to 5, default 0) lets you swing earlier still: 0.05 s more per step (`TOLERANCE_STEP`), never later. A swing
that early waits with the racket back until the shuttle reaches the normal early side, then plays. The CPU is unaffected.
Venue (Settings) picks the hall, Glasshouse, Lanterns, Rooftop or Seaside; like Look it is read at start-up
(`?venue=` or `localStorage` `shuttl.venue`, in `src/render/style.ts`) and reloads the page. Court lighting is always Soft (a lower renderer exposure); the Normal and Bright options were removed. Players point their free hand at a high shuttle coming to them and through overheads and smashes,
for balance (`track` in `src/render/athlete.ts`).

The player is kept in `localStorage` as `shuttl.player` (`readAthlete` in `src/render/style.ts`); `?player=smasher` overrides it.
A match starts once its players have downloaded (`startMatch` in `src/main.ts`): a line over the menu says so if that takes a moment,
or if it fails. The service worker keeps downloaded models across app updates, so they are fetched again only when a model changes.

Look (Polished by default, Classic) is a feature flag for the art style, kept in `localStorage` as `shuttl.look`
and overridable with `?look=classic` or `?look=polished` in the URL; switching it reloads the page. Polished adds
worn court lines, mat grain and seams, a maple floor and a mesh net with post caps. Classic is the earlier flat look. Mocks:
https://claude.ai/artifact/FPh6obEfSc7Xcypt4JhZQA

Art direction, brand and homepage designs: https://claude.ai/artifact/CkpJ47HDm556WYRrnL2i7X
