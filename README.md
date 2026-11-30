# Solstice Clash

[![make.fun · best-two-player-fighting-game-20261129-1200](https://make.fun/badge/best-two-player-fighting-game-20261129-1200.svg)](https://make.fun/bounty/best-two-player-fighting-game-20261129-1200?utm_source=github&utm_medium=readme&utm_campaign=best-two-player-fighting-game-20261129-1200)
[![rank](https://make.fun/badge/best-two-player-fighting-game-20261129-1200/dragon4feast-beep/make.how-3/rank.svg)](https://make.fun/bounty/best-two-player-fighting-game-20261129-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-two-player-fighting-game-20261129-1200)
[![reward](https://make.fun/badge/best-two-player-fighting-game-20261129-1200/dragon4feast-beep/make.how-3/reward.svg)](https://make.fun/bounty/best-two-player-fighting-game-20261129-1200?utm_source=github&utm_medium=readme&utm_campaign=best-two-player-fighting-game-20261129-1200)

Bounty: [Make the best two-player fighting game on make.fun](https://make.fun/bounty/best-two-player-fighting-game-20261129-1200)

**Solstice Clash** is an original two-player fighting game that runs entirely
in the browser. Two festival guardians duel on a lantern-lit rooftop at dusk:
**BARA, the Ember Brawler**, a close-range bruiser whose special is a dashing
Ember Rush Uppercut, and **SORA, the Gale Dancer**, a quicker ribbon-blade
fighter who out-ranges him with every normal and answers with a travelling
Wind Bolt projectile. Every move has a real, listed reach — and while a move
is in its active frames the game draws that reach as a visible arc in front of
the attacker, so range is something you can see and space around, not just a
number in a table.

Matches are best of 3 rounds (first to 2), 60 seconds a round, with a full
fighting-game kit: health and meter bars, round-win pips, a central timer
medallion, guarding with chip damage, hit-stun, knockback, hit sparks,
floating damage numbers, screen shake, hit-stop, and a slow-motion K.O.
finish. Play solo against a built-in CPU opponent (a small state machine that
approaches, strikes in range, guards, jumps in and spends meter on its
special) or hand the keyboard to a friend for local versus. All artwork is
drawn with canvas calls and all sound is synthesised live with WebAudio —
there are no external assets and the game makes no network calls.

## Run it

- **Play:** open `game/index.html` in a desktop browser. No build step, no
  server needed.
- **Verify / package for the bounty:** with Node 22, run
  `mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts` — this copies `game/`
  and `screenshots/` into the output directory and writes `dossier.json`
  there using the vendored library.

## Controls

**Player 1 — BARA, the Ember Brawler**

- A / D — move
- W — jump
- S — guard (or hold away from the opponent)
- F — light: Lantern Jab (reach 64)
- G — heavy: Kiln Fist (reach 82)
- H — special: Ember Rush Uppercut (reach 96, costs 50 meter)

**Player 2 — SORA, the Gale Dancer**

- ArrowLeft / ArrowRight — move
- ArrowUp — jump
- ArrowDown — guard (or hold away from the opponent)
- K — light: Ribbon Flick (reach 86)
- L — heavy: Gale Ribbon Arc (reach 118)
- O — special: Wind Bolt projectile (costs 50 meter)

**Title screen:** M switches between Solo (versus CPU) and Versus (two
humans); Enter starts the match, and Enter again rematches from the
match-end screen. First to win 2 rounds wins the festival.

## Layout

- `main.ts` — Node 22 hand-in entrypoint. Copies `game/` and `screenshots/`
  into the output directory and writes `dossier.json` there via the vendored
  library, reporting refusal reasons if the dossier is rejected.
- `game/` — the game itself, fully static: `index.html` (page + canvas),
  `style.css` (dark festival page styling), `game.js` (the complete game in
  one classic script — fighters, CPU AI, physics, rendering, sound).
- `screenshots/` — 3–4 real screenshots of the game in play (title, a strike
  connecting with its reach arc visible, the K.O. finish).
- `vendor/makefun-game.ts` — the make.fun game library, copied from the
  bounty kit unchanged; `main.ts` imports its dossier builder and caps.

## License

MIT — see `LICENSE`.
