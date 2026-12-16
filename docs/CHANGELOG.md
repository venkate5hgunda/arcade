# Arcade Changelog

This file tracks every feature request, decision, and assumption made while
building Arcade, so no context is lost between sessions.

## Unreleased

- Add optional player names in Show Star setup; blank names fall back to Player 1, Player 2, etc., and survive handoffs, scores and reloads.

- Reset the Quoridor board to Move pawn on every turn and clear leftover wall previews between turns.

- Add swipe-to-compose input to Spelling Bee with a visible pointer trail and live selected-word preview, alongside the existing tap, keyboard and submit paths.

- Add spring-simulated chain animation to Letter Boxed so traced connections move fluidly between letter sides; reduced motion snaps directly.

- Give Snakes & Ladders and Ludo a shared physics-based dice engine: the die tumbles, rebounds off the arena walls, loses momentum and settles on the authoritative face with a suspense delay and landing animation. The root app's hand-rolled die is ported, not a new dependency; roll values still come from game state.

- Replace Rock Paper Scissors with a retire-only policy in both apps: remove it from catalogs, help, sessions, rooms and service-worker precaches; delete its modules, artwork and tests. Room protocol v12 restores v1–v11 backups into fresh invitations and safely drops retired-game matches; old links and v11 backups with RPS matches are rejected with reload guidance. Root and redesign caches bump to v86 and v12 respectively.

- Enrich the Wordle setup screen with a compact example board, scoring legend and an offline-practice note.

- Keep Mini Crossword and Sudoku on app-consistent light/dark surfaces using the shared design tokens.

- Preserve full text contrast throughout word, letter and menu motion; add a mid-animation accessibility check.

- Keep Mafia role-dependent action panels and revealed player tags readable in both themes; verify every private seat in the multi-browser accessibility check.

- Overhaul the shared catalog, setup and in-game presentation with an original editorial design inspired by the supplied game recording. Replace decorative table shells with clean surfaces, add accessible modal menus for secondary details, compact phone layouts and staggered word reveals. Preserve game rules, canvas physics, saved games, room protocols and reduced-motion behavior.

- Add Strands drag tracing, persistent colored word paths and spangram highlighting inspired by the supplied recording. Add Letter Boxed chain paths and reduced-motion-aware word feedback. Reuse the existing games and checkpoints.

## 2026-10-19 — Rename Show

- Name the game Show throughout the catalog, setup and documentation. Keep the existing route and saved-round key compatible.

## 2026-10-19 — Match new game artwork to existing collections

- Replace the custom Show Star, Taboo and Wordle SVGs with Iconify’s Game Icons hand/talk silhouettes and Tabler letter-case artwork, matching the existing party and word cabinets.
- Keep icons local and precached; bump caches to v81.

## 2026-10-19 — Show Star, Taboo and Wordle

- Add Show Star: 3–8 players, four-chit sets, private handoffs, clockwise passing, a shared SLAP stack and cumulative round scores.
- Add Taboo: two teams, fifty original cards, configurable timed turns, penalties and reload-safe deadlines.
- Add Wordle: random offline practice, six guesses, repeated-letter feedback and touch/physical keyboard entry.
- Register help, resume windows, local icons and service-worker assets for all three games; bump caches to v80.
- Implementation choice: Show Star collects private choices round-robin and rotates them together, keeping every hand at four chits. SLAP order follows input arrival on one shared screen.

## 2026-10-08 — Movie cast and summaries; Wikidata catalogue growth

- Dumb Charades: the actor's card shows "Starring" chips for the top three
  billed actors and a one-sentence summary under the title; the post-turn
  reveal (and Imposter results) show the same, with a source credit.
- Public movie records gain `cast`, `summary` and `credits`. Precedence: TMDB,
  then OMDb, then Wikipedia, then the supplied dataset (cast only).
- New `dev/movies/wikidata.py`: a Wikidata census of Telugu films links
  existing records by native ID or unique exact title/year, adds new TMDB-backed
  films, and stores full Wikipedia extracts and pageviews. It runs daily inside
  maintenance; ambiguous matches go to a review queue, never merged.
- Annotation evidence for older, source-only films now includes Wikipedia and
  OMDb facts, so they can finally be rated. Trivial CSV issues no longer force
  "unknown" recognition. Ratings survive evidence-only refreshes (flagged)
  instead of disappearing from the game.

## 2026-10-08 — Live-linked setup controls

- `renderSetup` now re-syncs dependent fields on every change: range sliders
  accept a `limit(values)` (hatched out-of-range zones, auto-clamp, and the
  user's choice is restored when limits relax), lock with a note when only one
  value is valid, and options can be disabled live via `optionState`.
  Per-field `error(values)` shows inline and disables Start immediately.
- Imposter: a **Random** switch sits next to the imposter slider (off = one
  exact count, on = a random range). The slider and switch lock when the
  player count allows only one imposter; "Fellow imposters" is disabled then;
  clearing every category errors inline.
- Movie filters (Dumb Charades, Imposter): each difficulty chip shows how many
  movies match the chosen years and is disabled when there are none.
- Chess: "Play As" only appears against the computer.
- Reviewed every game; Business, Catan, Ludo and the rest have no
  cross-field rules, and room lobbies already limit games by seat count.

## 2026-10-08 — Imposter: word catalogue, Pair mode and imposter options

- Added `js/imposter-words.js`: 630 original words in 21 categories (food,
  animals, places, desi life, science and more), each with a hint and a close
  decoy. Reference word lists online were used for inspiration only.
- New setup: Classic or Pair mode (imposters get a decoy word and no role), an
  imposter range slider (equal ends = exact count, spread = random each round,
  max 6 and fewer than half the players), "Imposters can see" toggles for
  category, hint and fellow imposters, and a collapsible category menu with
  emoji tiles plus Select all / Clear. Telugu movies remain a category, with a
  nearby film of the same difficulty as the Pair-mode decoy.
- Players now go up to 20 (custom player names too). Voting runs in rounds with
  eliminations, tie handling, round history and a final vote tally.
- `renderSetup` gained collapsible sections, bulk actions, option icons,
  custom range/multi-select labels, and re-renders dependent fields when a
  multi-select changes. Legacy Imposter saves still resume.

## 2026-10-07 — Bars thicken in place while pressed

- Removed protruding slider thumbs and the dial knob. Player sliders, the year
  range and the rotary ring now show a rounded fill that springs from a slim bar
  to a thick one in place while pressed (or focused by keyboard), then relaxes
  on release. Thumb hit areas stay 28×48px for touch.

## 2026-10-07 — Fluid spring-physics setup controls

- Added `js/motion.js`: a damped-spring animator (slight overshoot on settle)
  and a soft cubic detent; reduced-motion users get immediate updates.
- Rotary dial now accepts any value (Charades: 10–360 seconds). Quarter marks
  have gentle friction that can be pushed through; releasing within 5 degrees
  of a mark settles onto it smoothly, otherwise the exact value is kept.
- Flicks carry momentum on release; holding still before lifting does not.
- Player/numeric sliders and the year range glide continuously while dragged
  and spring onto the nearest valid option or whole year after release.
- Detent ticks give audio and haptic feedback as marks are crossed.

## 2026-10-07 — Modern single-ring rotary dial

- Replaced the concentric-ring timer with a single modern ring: gradient progress
  arc, detent ticks, glowing knob, centered value and a compact turn indicator.
- Made the dial configurable per game through `clockField`: `step` (value per
  detent), `stepDegrees` (rotation per detent, must divide 360) and `maxTurns`
  (default 3). Charades uses 30 seconds per 90 degrees, up to three turns.

## 2026-10-07 — Simpler movie choices and saved-game cleanup

- Replaced year preset buttons and numeric fields with a two-handle range slider
  and live selected-year readout; retained the 2000+ starting range.
- Applied discrete player/numeric sliders and compact dropdowns to shared setup
  screens across games, retaining each game's exact allowed choices.
- Made difficulty chips multi-select, with level badges, selected checkmarks,
  live matching counts and clear empty-selection guidance.
- Added a rotary Charades clock: 90-degree detents change the timer by 30 seconds
  from 30 through 360 seconds, with three concentric gradient rings showing full
  turns, a centered minutes:seconds readout and tap, drag, keyboard and
  click/haptic feedback.
- Preserved legacy saved rounds/settings, including 45-second rounds.
- Extended Charades resume expiry to eight minutes so six-minute turns are not
  interrupted by the old five-minute session window.
- Added a keyboard/touch-friendly Delete button beside each unfinished game,
  persisting deletion without opening the game or removing other saved rounds.

## 2026-10-07 — Approved Telugu movies available in games

- Published 4,613 complete approved movie records in public year-period files,
  without raw source/provider payloads, synopses, credentials or model requests.
- Made model approval sufficient for gameplay, preserving honest human-verification
  labels and withholding incomplete/rejected ratings.
- Connected Dumb Charades and Imposter to the full approved library, with 2000+,
  all-years, older-film, custom timespan and difficulty filters.
- Added explicit empty-selection/loading errors, safe text rendering, year-qualified
  prompts, post-turn reasoning and generation-consistent offline caching.
- Production maintenance exports refresh the local public projection; source fidelity
  and immutable audit receipts remain in the private authoritative SQLite store.

## 2026-10-07 — All-years movie maintenance and Gemini review

- Added resumable daily all-years TMDB discovery, including undated/future
  records, native hydration and OMDb enrichment, transitioning to weekly refresh.
- Added a local macOS 11:00 LaunchAgent, overlap locking, durable daily budgets
  and explicit provider/coverage failures; invalid IMDb IDs now use audited
  exact-title/year fallback rather than blocking the rest of the catalog.
- Connected batched `gemini-3.8-flash` annotation and
  `gemini-3.1-pro-preview` critical review with two concurrent calls, adaptive
  token sizing, schema-size retries and a 1,000-generation daily budget.
- Retained native model receipts, usage, per-rating reasons and uncertainty;
  source-only and undated records can be reviewed without invented identities.
- Exported lossless, size-aware year-period files with atomic content-addressed
  publication; SQLite remains authoritative. The first live batch promoted 39
  model-reviewed proposals and preserved one rejection and editorial precedence.

## 2026-10-07 — Multiplayer Mafia

- Added a complete 5–10 player online social-deduction game with Mafia, town,
  Doctor and Detective roles, private night actions, discussion, voting,
  elimination, faction wins, reconnect and replay.
- Added original illustrated artwork, responsive controls, distinct game icon,
  rules/help and offline asset registration. Private snapshots keep other roles
  and actions hidden from peers; the browser host remains trusted.

## 2026-10-04 — Flexible game interfaces and Hangman's word garden

- Established opt-in game interface tokens and action/panel primitives, with
  theme-aware surfaces and readable primary buttons; each game keeps its own art.
- Aligned Business's interface typography, controls, panels and phone handoff
  with Arcade without changing its illustrated board, rules or multiplayer.
- Rebuilt Hangman with original garden artwork, responsive letter tiles and
  touch keyboard, chalk progress, named turns, physical A–Z controls, optional
  expandable topic hints, clear results and an in-stage next-word action.
- Preserved the 85-word pool, six-miss limit, alternating two-player rules and
  existing checkpoint shape; hardened invalid restoration and pending audio/reset
  handling, and precached the new interface and artwork for offline play.

## 2026-10-04 — Provider-neutral LLM annotation and review

- Added offline request preparation and a resumable, budgeted two-pass
  annotation/review runner over trusted cached movie snapshots.
- Persisted call intents, raw model receipts, reasoning, uncertainty and model
  provenance; invalid outputs and interrupted calls cannot silently become scores.
- Added explicit proposal promotion with stale-snapshot rejection and editorial
  precedence; automated scores remain labeled model-reviewed, not human-verified.
- Recorded live LLM provider/model/authentication integration as a backlog item.

## 2026-10-04 — Historical TMDB hydration and continued difficulty review

- Added cache-resumable source-title matching with exact year/language and
  independent director/cast corroboration; mismatches and identity collisions
  retain review evidence instead of silently merging records.
- Added 100 native-ID-backed editorial reviews with original title-specific
  reasoning, cached snapshot provenance and explicit uncertainty; 91 provide
  complete ratings and nine withhold unresolved familiarity.
- Deduplicated identical live requests within concurrent batches and kept
  unverified candidate details out of trusted exported movie data.

## 2026-10-04 — Organized movie development tooling

- Grouped the movie pipeline under `dev/movies/` with a module CLI, immutable
  source inputs, editorial definitions and ignored `.local/` state/export.
- Migrated the existing SQLite cache without losing IDs, responses, source
  bytes or annotation revisions; documented development directory ownership.

## 2026-10-04 — Lossless Telugu movie catalog

- Added a resumable SQLite system of record preserving original CSV bytes,
  source fields, full TMDB/OMDb responses, identity evidence and dated coverage.
- Added Telugu-original discovery from 2000 onward, IMDb-based provider
  crosswalks, explicit request budgets and an OMDb daily safety ceiling.
- Defined a versioned charades rubric with 68 title-specific editorial reviews,
  per-component reasoning and revision history; unresolved titles retain
  uncertainty instead of fabricated final ratings.
- Protected local credentials/development data in the development server and
  recorded Bitwarden-backed cross-machine secrets management in the backlog.

## 2026-10-04 — Vibrant, illustrated Business districts

- Brightened the city table, skyline, district colors, and player pieces;
  added eight original illustrated district scenes to interactive deed cards.
- Kept long multiplayer names inside the turn banner and fitted the entire
  board to large desktop tables without clipping edge spaces. Cache v62
  includes the district artwork for offline play.
- Prioritized mobile action buttons ahead of player standings, added cash
  beside decisions, and returned the phone to the roller after trade replies.
- Clarified that disconnected bankrupt Business seats do not pause the table.
- Linked debt decisions directly to the relevant cash-raising tools.
- Design direction across Arcade: fun, vibrant, art-rich, interactive,
  intuitive, and polished; primary gameplay stays ahead of auxiliary tools.

## 2026-10-04 — Business city-table artwork and guided interactions

- Aligned undeveloped group rent and the inspector with mortgages, guarded
  scarce-building auction awards against cross-price placements, and
  recorded shared showdown winners without crediting eliminated players
  with a draw. Bundled the previously untracked catalog icon; cache v60.
- Illustrated the table with original bundled cityscape and deed/event
  symbols, distinguishable sculpted player markers, animated arrival,
  purchase/card/cash cues and an always-visible current-location chip.
  Each board space now opens a full deed inspector with all rent tiers,
  group/building/mortgage facts before buying; mobile places the live
  actor's action and inspection ahead of the internally scrolling board.
- Promoted recipient trade decisions to the primary action card, restored
  the correct local responder, filtered impossible portfolio actions and
  showed clear cash/build constraints. Fixed real room request-envelope
  rejection, new-round snapshot revision resets, stale dice after reset
  and a mismatched Fortune destination. Original art remains offline-cached.

## 2026-10-04 — Business: Indian-city property table

- Added an original 40-space, 2–6-player cash-based Business house
  edition with auctions, scarce buildings, uneven-build protection,
  mortgage interest, retained cards, debtor cash-raising, inheritance,
  bank auctions, and optional completed-turn net-worth showdown.
- Added same-phone guided handoffs and host-authoritative WebRTC rooms
  with revisioned actions and private deck order, validated local/room
  recovery, contextual action panels, accessible scrolling board and
  expandable asset/trade/rule tools. Offline cache v58 includes all
  new modules, styles and artwork.
- [Rules and sources](rules/business.md) distinguish this Arcade edition
  from Funskool's current, mechanically different Gold Quest product;
  classic cash-based accounts conflict about taxes, Jail and Rest Stop.

## 2026-09-25 — Illustrated island table

- Island Charter now uses original SVG terrain scenes, coastal harbor badges,
  distinct outpost/city pieces, production tokens with probability pips, resource
  icons and illustrated dice and discovery cards instead of text symbols on the
  board. Building costs are shown as resource icons. Three- and four-player
  local and private-room rules remain unchanged; cache v39 ships the artwork.

## 2026-09-25 — Heftier Air Hockey shots

- Increased puck drag on the table and reduced paddle response to short
  pointer movements. Light hits settle quickly; committed strokes still
  drive the puck across the rink. Offline cache v38 includes the updated game.

## 2026-09-25 — Island Charter

- Added a 3–4 player original island strategy board with 19 hexes, opening
  placement, resource production, raider, construction, ports, trading,
  discoveries, awards and ten-point victory. Supports local private handoffs
  and host-authoritative rooms with private player cargo.
- New board art, responsive layout, turn cues and local session recovery;
  offline cache v38 precaches the game and its styles. No licensed Catan
  artwork, text, cards or branding is reproduced.

## 2026-09-25 — Multiplayer turn cues and mobile sound

- Turn-based multiplayer games show a prominent, named turn banner; a new
  local turn plays a sound and selection haptic where supported. Align
  Connect Four drop arrows to the centers of their columns at phone and
  desktop widths.
- Unlock Web Audio on touch/pointer/keyboard gestures, recover interrupted
  mobile audio contexts and add a sample-sound control with troubleshooting
  feedback. No hidden iOS switch haptics: programmatic clicks stopped
  producing reliable feedback on recent iOS versions. Offline cache v34
  includes the turn indicator and updated sound controls.

## 2026-09-25 — Step-by-step room lobby

- Open with a Create / Join choice; invitation links take guests straight to
  the join form. Show only the fields and instructions for the selected role.
- Reveal answer controls while the host has pending invites, game seats after
  a guest connects, and standings after a result exists. Show sharing controls
  only for a current invite or answer; keep both QR and URL options. Offline
  cache v33 includes the lobby update.

## 2026-09-25 — Multi-guest connection recovery and mobile QR scanning

- Keep independently connected guests in the room while adding another peer.
  If a previously validated WebRTC channel temporarily disconnects and then
  reconnects, restore the guest's connected status and resync the roster.
  Connection warnings now track the affected peer rather than clearing when
  an unrelated guest joins.
- QR scanning now has an offline, locally hosted decoder fallback for Safari
  and Chrome on iOS, where the native `BarcodeDetector` is unavailable. Camera
  errors explain the HTTPS and permissions requirement; copy/paste remains
  available. Offline cache v32 precaches the decoder and worker.

## 2026-09-24 — Labeled header and feedback settings

- Replaced separate header sound and vibration buttons with a single labeled
  Sound & feel control. Its pop-up keeps both saved preferences independent
  and explains vibration support on the current device.
- Theme now defaults to Auto (device preference) and cycles Auto → Light →
  Dark → Auto, displaying the active choice instead of only the next action.
  Clarified labels for icon-only game controls and added hover explanations.
  Refined phone-width header and pop-up layout. Offline cache v31.

## 2026-09-24 — Room invitations and QR sharing

- Register guests before applying an answer so an early WebRTC hello cannot
  be rejected. Distinguish admission from connection and warn on either device
  when a direct connection fails, drops or remains unestablished.
- Both invite and answer URLs can be shared as locally generated QR codes or
  copied as links. Optional camera scanning fills either link in the lobby;
  the host scans answers in the original tab. QR capacity, camera permission
  and browser support failures retain a copy/paste path. Offline cache v29.

## 2026-09-24 — Live card tables and private rooms

- UNO-inspired and Crazy Eights now open with a private-room invitation
  instead of assuming everyone shares one phone. Local pass-and-play remains
  an explicit offline option. Crazy Eights now supports two remote seats with
  host-validated actions, private per-player hands, wild suit choices,
  reconnect synchronization, and room standings.
- Gave the card tables original, colorful artwork, clearer active seats,
  responsive card faces and richer felt-table styling without copying a
  commercial deck or logo. Blackjack remains a solo dealer game.
- UNO-inspired now handles a missed one-card callout (+2 catch) and challenges
  to a wild +4, with host-verified penalties for bluffs and failed challenges.
- Precached the card-room entry module and refreshed offline styles in v28.

## 2026-09-24 — Board game table and movement

- Snakes & Ladders and Ludo have larger, shape-coded player pieces and named
  roster cards, with square numbers above board artwork. The generated snakes
  and ladders keep their drawn paths apart; snakes have scaled bodies, shaped
  heads, forked tongues and tapered, moving tails. Tokens follow each square
  and animate climbs, slides, and captures. Snakes hiss within three squares;
  ladders wobble nearby. Motion respects reduced-motion settings. Offline
  cache v25 includes the shared token module and final board styling.

## 2026-09-24 — Momentum-based Air Hockey

- Paddle motion now has bounded acceleration, while both faceoffs and
  post-goal serves transfer speed based on the paddle's velocity along the
  contact normal. Gentle and hard strikes produce different puck speeds,
  angled hits deflect accordingly, and low-friction travel decelerates
  naturally rather than receiving a hidden minimum-speed boost. A motion
  trail shows puck momentum. Offline cache v23.

## 2026-09-24 — Stationary opening faceoff

- Air Hockey now parks the opening puck at center until a paddle hits it,
  including after a reset or checkpoint restore. Either player can open play;
  post-goal possession and manual serves remain unchanged. Offline cache v21.

## 2026-09-24 — Help, movement, victories and room standings

- Every game has a shared How to play dialog with illustrated steps, controls,
  options and a goal. 2048 now animates tile movement before revealing merges
  and the new spawn; Tic-Tac-Toe, Connect Four and Memory animate only the
  newly changed piece or card. Motion respects reduced-motion preferences.
- Shared victory confetti, sound and haptics announce solo achievements and
  named local or room winners. Local players can save their names in the game
  header; room seats use the names from the lobby.
- Room standings record completed rounds for all seven remote games and
  display per-player and per-game results and rankings across games for the
  lifetime of the room. The host owns the results; guests receive updates.
- Solo campaigns remain a future enhancement. Updated the offline cache to v20
  for the new shared modules.

## 2026-09-24 — Chess piece clarity on phones

- Replaced platform-dependent chess font glyphs with matching, hand-drawn SVG
  silhouettes for both sides, with sculpted contours, collars, engraved
  details, and a distinct horse-head knight. Consistent ivory/ink fills and contrast
  outlines on both square colors. Captured pieces and promotion choices use
  the same artwork; board buttons announce piece color and type.
- Reduced the chess-only mobile frame and board borders so the board and pieces
  occupy more of a 320px screen, and updated the offline cache to v17.

## 2026-09-22 — Foundation (v0.1.0)

### Decisions
- **Static PWA, no build step.** Pure HTML/CSS/JS, like the sibling `pick`
  app. Deploys directly; a `sw.js` provides offline caching.
- **Single shared `AudioContext`.** Created lazily on first user gesture and
  resumed for the session. All sound is synthesized (no external assets) so the
  PWA stays lightweight and works offline.
- **Single shared `localStorage` namespace** (`arcade:` prefix) for all
  persisted state. Tolerates private-browsing/quota errors via try/catch.
- **Theme = light / dark / auto.** Auto follows `prefers-color-scheme` but only
  while the user has not explicitly overridden it.
- **Router is hash-based** (`#/games/<id>`). Restores the last active game from
  storage on load; back button and deep links work.
- **Game catalog is the single source of truth.** Adding a game = one entry in
  `js/game-catalog.js` + one `games/<id>.js` module exporting `render(el, game)`.
  Unimplemented games render a friendly "Coming soon" screen.
- **Haptics via the Vibration API**, gated by a persisted toggle and no-op-ing
  gracefully when unsupported.

### Assumptions
- Local multiplayer only (no networking). The brief lists "single or double
  player" and "group games"; all games run on one device with people passing it
  around. Online multiplayer is out of scope for v0.x.
- Player identity is local only. Player names/high scores live in `localStorage`
  and are not synced anywhere.
- Sound is synthesized rather than recorded assets — keeps the app small and
  offline-capable.
- Games are mounted into `#game-stage` by the router; each game module owns its
  own canvas/DOM and is responsible for cleanup on unmount.

### Feature requests tracked (not yet built)
- All 10 catalogued games are placeholders until their `games/<id>.js` module
  is implemented. See `README.md` for the status table.

### Files added
- `index.html`, `manifest.json`, `sw.js`, `package.json`
- `css/styles.css`
- `js/app.js`, `js/storage.js`, `js/theme.js`, `js/audio.js`, `js/haptics.js`,
  `js/game-catalog.js`, `js/router.js`
- `assets/favicon.svg`, `assets/logo.svg`
- `README.md`, `CHANGELOG.md`

## 2026-09-23 — Game Implementations Complete

### Games Implemented (10/10)
All catalogued games are now fully implemented with polished UI, sound, haptics,
and theme-aware rendering:

1. **Tic-Tac-Toe** (`games/tictactoe.js`) — PvP + unbeatable AI (minimax), 3×3 grid
2. **Connect Four** (`games/connect-four.js`) — 6×7 gravity grid, 4-in-a-row win detection
3. **Minesweeper** (`games/minesweeper.js`) — 3 difficulties, flood-fill reveal, right-click flag
4. **Memory Match** (`games/memory.js`) — Configurable grid, 1-2 players, pair matching
5. **Hangman** (`games/hangman.js`) — Word guessing, on-screen keyboard, hangman figure
6. **Air Hockey** (`games/air-hockey.js`) — Canvas physics, touch/keyboard, 2-player
7. **Snakes & Ladders** (`games/snakes-ladders.js`) — 100-square board, animated dice, 2-4 players
8. **Ludo** (`games/ludo.js`) — Cross board, 4 tokens each, capture, home stretch
9. **Imposter** (`games/imposter.js`) — Social deduction, pass-and-play, discussion/vote phases
10. **Dumb Charades** (`games/dumb-charades.js`) — Team charades, timer, 2-8 players

### Core Fixes
- `game-utils.js`: Fixed `lineComplete` to treat 0/empty as falsy (was counting empty rows as wins)
- `game-shell.js`: Back button now uses `data-nav="back"` matching router listener
- All games: Wired `wireBack` for navigation, added aria-labels, sound/haptics on events

### Shared Infrastructure
- `js/game-shell.js`: Consistent chrome (back, title, meta, reset) + stage container
- `js/game-utils.js`: `nextPlayer`, `findWin`, `winLines`, `emptyBoard`
- `js/router.js`: Passes `navigate` to game modules for back-button wiring

### Files Added
- `games/air-hockey.js`, `games/snakes-ladders.js`, `games/ludo.js`,
  `games/imposter.js`, `games/dumb-charades.js`
- `js/game-shell.js`, `js/game-utils.js`
- Extensive CSS in `css/styles.css` for all game components

## 2026-09-24 — Complete Overhaul: bug fixes, 6 new games, homepage redesign

The UI was broken and no game worked as expected. This pass root-caused every
bug, rebuilt the setup-flow architecture, gave every game its own visual
identity, added 6 new games (including a from-scratch legal-move chess
engine), and redesigned the home screen.

### Root-cause bugs fixed
- **`wireBack()` crashed every game's render.** It referenced a stale
  `document.querySelector` instead of the passed-in container, throwing on
  mount for every single game.
- **Global flexbox layout bug** in the shared shell broke sizing for nearly
  every game's board/canvas — the game stage wasn't constrained, so canvases
  and grids rendered at collapsed or runaway sizes.
- **Router double-render race**: rapid navigation (or a slow dynamic
  `import()`) could mount two game instances into the same stage. Fixed with
  a `navToken` guard so only the latest navigation's render wins.
- **Blank/missing emoji icons** across the catalog grid (encoding issue) and
  **missing PWA icons** (`manifest.json` pointed at files that didn't exist).
- **CSS class collisions** between unrelated games (e.g. two games both using
  `.card` with conflicting rules) caused visual bleed-through.
- **Broken service worker paths** — `sw.js` cached the wrong asset paths,
  so the offline shell silently failed to update.
- **Wrong imports** in several game modules (copy-paste leftovers from a
  different game's helper functions).
- **Dumb Charades' visible countdown never updated** — `startTimer()` was
  mutating a dead, unused element instead of the one actually shown to
  the player.
- **Imposter had no setup screen** — player count was hardcoded and
  unreachable; sound/haptics were never wired into reveal/vote/result.

### Architecture changes
- **Every game now opens with a `renderSetup()` step** (players, difficulty,
  mode, timer, etc.) before play starts, instead of jumping straight into a
  hardcoded configuration. Choices persist per game via
  `loadJSON(KEYS.SETTINGS + ':<id>')`.
- **Per-game "vibe" theming** — each game layers its own accent-color CSS
  class (e.g. `.chess-vibe`, `.imp-vibe`) on the shared shell so the arcade
  doesn't read as one reskinned template.
- **Recently Played** — `js/router.js` now tracks the last 6 distinct games
  played (`KEYS.RECENT_GAMES`, most-recent-first, deduped) and the landing
  page surfaces them in a dedicated row above the full catalog
  (`renderGameList()` shared between both grids).
- **New joystick logo/favicon** — replaced the old placeholder mark with a
  custom badge design.

### Games added (6)
1. **Chess** (`games/chess.js`) — full legal-move engine built from scratch:
   pseudo-legal generation for all pieces, check detection via
   `isSquareAttacked`, full legality filtering (simulate + king-safety),
   castling (with transit-square-safety checks), en passant, pawn promotion
   (interactive picker), checkmate/stalemate detection, insufficient-material
   draws, and a heuristic AI opponent (material/check/center-square scoring +
   randomization). Board flips per-move in pass-and-play so it's always shown
   from the mover's perspective. Does not implement draw-by-repetition or the
   50-move rule (deliberate scope limit).
2. **Rock Paper Scissors** (`games/rps.js`) — vs. computer or 2P pass-and-play,
   best-of-N.
3. **2048** (`games/2048.js`) — slide/merge/rotate logic, keyboard + touch-swipe
   input, score/best-score persistence, win/game-over detection.
4. **Simon Says** (`games/simon.js`) — color-sequence memory game, increasing
   sequence length, speed setting, high-score persistence.
5. **Word Scramble** (`games/word-scramble.js`) — unscramble a typed-input
   word, hint/skip actions, round-based scoring.
6. **Whack-a-Mole** (`games/whack-a-mole.js`) — 3×3 reflex-tap game, timed
   rounds, score/miss tracking, high-score persistence.

### Verification
Every game (10 original + 6 new) was hard-reload-tested end to end in a real
browser: setup flow, at least one full gameplay loop per mode, win/lose/draw
detection, and a zero-console-errors check, at both desktop and 390px mobile
widths and in both themes.

### Scope decisions (see `README.md` "Scope notes")
- "Saving game states" = per-game settings persistence + Recently Played,
  not full mid-game board serialization.
- Chess omits draw-by-repetition/50-move-rule detection.

### Files added
- `games/chess.js`, `games/rps.js`, `games/2048.js`, `games/simon.js`,
  `games/word-scramble.js`, `games/whack-a-mole.js`
- `.gitignore`

### Files modified
- `js/game-catalog.js` (6 new entries), `js/router.js` (recently-played +
  shared `renderGameList()`), `js/storage.js` (`KEYS.RECENT_GAMES`),
  `js/game-shell.js`, `js/game-utils.js`, `css/styles.css` (structural + vibe
  CSS for all 16 games, recent-games section), `assets/favicon.svg`,
  `assets/logo.svg`, `index.html`, `sw.js`, and every original game module
  (setup flows, vibe theming, bug fixes).

## 2026-09-24 — Arcade room and tabletop pass

- Replaced the flat background with layered ambient lighting, cabinet-like
  game cards and richer surfaces that work in both themes.
- Adapted Pick's fixed-step, bouncing, tumbling six-sided die and 3D pip
  rendering for Ludo and Snakes & Ladders (self-contained, works offline).
- Snakes & Ladders now illustrates colored snake heads, bodies and tails, and
  full ladders, with varying endpoints and lengths for each new board. Every
  number has a high-contrast badge above the artwork, including at phone sizes.
- Ludo now has a full cross-shaped board, a 52-square shared track, four
  colored yards and separate home lanes. Players choose among movable tokens,
  with safe squares, captures, sixes and exact rolls to finish.
- Added a reusable fixed-step disc simulation with friction, elastic
  collision resolution, rail rebounds and pocket callbacks. Air Hockey now
  uses physical paddle–puck collisions and responsive local two-player input.
  Added an 8-Ball Pool table with cue aiming, power, racking and house rules.
- Added a Cards category with Blackjack and two-player Crazy Eights, including
  private pass-the-device handoffs for hidden hands.
- Rock Paper Scissors now plays a countdown and animated opponent-hand throw
  before revealing either side, and Minesweeper has mobile flag mode.
- Reworked the header as an arcade marquee with colored tactile controls,
  legible connected/off states, keyboard-focus rings and a dedicated room icon;
  sound and theme now display only the icon for their actual state.
- Fixed the previously unregistered service worker: `js/app.js` now installs
  it, and all current game modules, styles and helper modules are precached
  so games not yet visited still launch offline after installation.
- Added a persistent WebRTC room with manual invite/answer URLs, Web Share /
  clipboard fallback, per-guest peer connections, host-controlled admission,
  seat selection and game switching without rebuilding the room. Remote play
  currently supports Tic-Tac-Toe, Connect Four, Chess, RPS, Ludo and
  Snakes & Ladders; the lobby explicitly labels remaining games local-only.
  Hosts generate dice outcomes; the board layout is seeded and synchronized.
  Remote networking still needs internet/STUN and may fail without TURN;
  installed assets remain playable offline in local modes.

## 2026-09-24 — Intentional return and game-state memory

- Fresh visits and old game bookmarks open the home screen; only a recent
  unfinished local round automatically resumes. Per-game inactivity limits
  reflect the pace of play, from short reflex games to longer chess matches.
  Expired checkpoints are removed without deleting preferences or high scores.
- Every local game checkpoints its playable state and resumes without replaying
  setup; completed games no longer trigger automatic navigation on next visit.
  Online rooms remain ephemeral rather than pretending a closed WebRTC tab
  can resume its connection.
- Fixed genre filtering: clicking a category previously bubbled into the card
  handler, which mistook the stage container for a game card and replaced the
  filtered grid. Category buttons now update the selected tab and visible games.
- Chess now uses matching silhouettes for both sets, with contrasting enamel
  colors and edging so the sides remain distinguishable.

## 2026-09-24 — Faster physical play, party prompts and cards

- Air Hockey now parks the puck on the side opposite the scorer until that
  player strikes it. The speed floor no longer restarts a parked puck. Touch
  dragging has a faster paddle path while keyboard speed stays predictable.
- Game buttons provide immediate press feedback; collision and goal haptics,
  reused impact audio buffers, and a corrected sound-toggle volume reduce
  latency and keep effects working after unmuting. Ludo automatically moves a
  token when a roll leaves only one legal choice, locally and in rooms.
- Dumb Charades and Imposter now choose between their original prompts and
  Telugu movies. Four sourced post-2000 films provide original short
  storylines, year and cast after the reveal; expanding to all Telugu releases
  needs the provenance, coverage and editorial review described in README.
- Added offline local and host-authoritative room play for UNO-inspired cards.
  Remote guests see only their own hands; the host validates actions and
  distributes private updates. The simplified house rules are documented.
- Bumped the offline cache to v15 for new modules and refreshed game assets.
