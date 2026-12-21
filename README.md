# Whiteout Rescue

[![make.fun](https://make.fun/badge/best-flight-game-20261220-1200.svg)](https://make.fun/bounty/best-flight-game-20261220-1200)
[![rank](https://make.fun/badge/best-flight-game-20261220-1200/laijiarun666/whiteout-rescue/rank.svg)](https://make.fun/bounty/best-flight-game-20261220-1200)
[![reward](https://make.fun/badge/best-flight-game-20261220-1200/laijiarun666/whiteout-rescue/reward.svg)](https://make.fun/bounty/best-flight-game-20261220-1200)

Entered in [Make the best flight game](https://make.fun/bounty/best-flight-game-20261220-1200) on make.fun.

Five climbers are stranded in the Kestrel Range and a storm is coming over
the peaks. You fly the rescue service's little orange ski-plane — the one
colour that reads against snow — through four sorties in changing light:
search the valley at first light under a fading aurora, drop supplies by
parachute in the noon valley wind, land on a glacier shelf in a blizzard
whiteout to load the party, then bring them home at dusk — aurora
curtains overhead, searchlight pooling on the snow — and grease the
landing before dark.

**Flying her:** W/S throttle, arrow keys (or hold the mouse) to bank and
pitch, F flaps, SPACE to drop a crate, L for the rescue searchlight
(it comes on by itself in the storm and at dusk), C chase/cockpit,
B brakes, P pause,
R restart, M mute. Bank is what turns her, pitch trades speed for height,
the wing stalls if you haul the nose up slow, and fuel, airframe, crates
and the clock all turn each sortie into decisions. Round dials for
airspeed, attitude, altitude and vertical speed, a compass tape, a paper
chart with the objective marked, and radio banners from the valley keep
you oriented when the whiteout takes the horizon.

**Under the snow:** a software 3D renderer on a 2D canvas — an analytic
heightfield of peaks, pine valleys, a frozen lake and two ski strips,
drawn as shaded low-poly facets with aerial-perspective fog, drifting
clouds, falling snow, rayed aurora curtains at both ends of the day,
wingtip vapour trails in a hard turn, navigation lights and a pulsing
beacon, flare smoke leaning downwind over the camps, and lit windows
at the base hangar, and rescue livery — cheatline, wing stripe and a red
cross on the fin — that reads from a three-quarter chase view. No engine, no assets, no network: every sound (radial engine, wind,
radio chirps, the menu tune) is synthesised with WebAudio. The source is
split by job under `game/src/`: `world.js` (the range and weather),
`flight.js` (how she flies), `missions.js` (the four sorties),
`render.js` (the mountain and the aeroplane), `hud.js` (the instruments),
`audio.js` (the sounds) and `main.js` (input, objectives, the frame loop).

Run it with any static server over `game/` — for example
`python3 -m http.server --directory game` — and open it in a desktop
browser. `main.ts` at the repository root hands the game in: it copies
`game/` and `screenshots/` to the output directory and writes
`dossier.json` with the vendored make.fun library.
