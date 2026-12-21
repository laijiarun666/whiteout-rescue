# WHITEOUT RESCUE — 4 story sorties, 8 rescue contracts, 6 hangar refits, 8 medals, sectional damage & a flight recorder, before the storm closes the Kestrel Range

[![make.fun](https://make.fun/badge/best-flight-game-20261220-1200.svg)](https://make.fun/bounty/best-flight-game-20261220-1200)
[![rank](https://make.fun/badge/best-flight-game-20261220-1200/laijiarun666/whiteout-rescue/rank.svg)](https://make.fun/bounty/best-flight-game-20261220-1200)
[![reward](https://make.fun/badge/best-flight-game-20261220-1200/laijiarun666/whiteout-rescue/reward.svg)](https://make.fun/bounty/best-flight-game-20261220-1200)

Entered in [Make the best flight game](https://make.fun/bounty/best-flight-game-20261220-1200) on make.fun.

Five climbers are stranded in the Kestrel Range and a storm is coming over
the peaks. You fly the rescue service's little orange ski-plane — the one
colour that reads against snow — through a story told in changing light,
then keep flying the contract board pinned up in the hangar.

## The story — 4 sorties

1. **First Light Search** — thread the search rings up the valley at dawn,
   aurora fading overhead, hunting for a flare on the moraine.
2. **Bread From the Sky** — six crates, three hungry camps, and a noon
   valley wind that wants every drop. Lead the drift.
3. **Whiteout Pickup** — land on the Glacier Shelf strip in a blizzard,
   stop in the lit zone to load the party, climb out through the exit ring.
4. **Bring Them Home** — five souls aboard at dusk, aurora curtains and the
   searchlight pooling on the snow, grease the landing before dark.

## The contract board — 8 contracts + free flight

After (or instead of) the story, the board offers eight paid contracts
from a first-light mail run to **Before the Range Closes**, a five-star
storm epic: feed Saddle Col, land on the shelf in the blizzard, load five,
and beat the storm home. Contracts recombine search rings, crate drops,
glacier landings and passenger pickups across dawn, noon, blizzard and
dusk, each with its own wind, clock, payload and pay — settled with a
letter grade, and your best grade kept in the pilot log. **Free Flight**
drops the clock entirely; keys 1–4 change the weather and light.

## The hangar — 6 refits, room for 3

Bolt on any three before you fly; every choice buys something real and
pays for it somewhere else:

- **Reinforced Skis** — rough landings hurt half as much; heavier, more drag.
- **Engine Tune** — more climb thrust; drinks fuel 25% faster.
- **Searchlight Array** — a wider, brighter pool of light; steals a little power.
- **Extra Fuel Tank** — 130% fuel; weight raises the stall speed.
- **De-Ice Boots** — wing ice builds 70% slower and sheds fast; boot drag.
- **Cargo Pod** — two extra crates aboard; a belly pod is not slippery.

## Systems that bite

- **Wing icing** builds in falling snow and the high cloud band: lift
  goes, drag rises, the stall speed climbs, frost creeps over the
  windshield. De-ice boots help; clear low air sheds it.
- **Divert or push** — when ice or fuel runs short on the way to the
  glacier shelf, the game asks once: press **1** to push on (+400 if you
  make it) or **2** to divert home for third pay and a whole aeroplane.
- **Sectional damage** — engine, wing, skis and fuselage each keep their
  own score, and each changes how she flies when hurt.
- **Landing score** split four ways — sink rate, centreline offset,
  touchdown point, crosswind held — shown on touchdown and in the debrief.
- **Flight recorder debrief** — max altitude, distance, fuel used, worst
  wing ice, hardest touchdown, damage by section, job grade.
- **8 medals** (First Rescue, Greaser, Dead Centre, Ice Walker, Contract
  Pro, Full Board, Feather Touch, Last Light), best grades and fitted
  refits persist in `localStorage` between visits.

## Flying her

W/S throttle, arrow keys (or hold the mouse) to bank and pitch, F flaps,
SPACE to drop a crate, L for the rescue searchlight (it comes on by
itself in the storm and at dusk), C chase/cockpit, B brakes, P pause,
R restart, M mute. Bank is what turns her, pitch trades speed for height,
and the wing stalls if you haul the nose up slow. The cockpit is a real
one: six lit gauges, a warning-light row (ICE / STALL / FUEL / FLAPS /
LIGHT / BRAKE), stick and throttle quadrant, blizzard strip lights
through the windshield. Round dials, a compass tape, a paper chart with
the objective marked, and radio banners from the valley keep you oriented
when the whiteout takes the horizon.

## Under the snow

A software 3D renderer on a 2D canvas — an analytic heightfield of peaks,
pine valleys, a frozen lake and two ski strips, drawn as shaded low-poly
facets with aerial-perspective fog, drifting clouds, falling snow, rayed
aurora curtains at both ends of the day, wingtip vapour trails in a hard
turn, navigation lights and a pulsing beacon, flare smoke leaning
downwind over the camps, lit windows at the base hangar, and rescue
livery — cheatline, wing stripe and a red cross on the fin. No engine, no
assets, no network: every sound (radial engine, wind, radio chirps, the
menu tune) is synthesised with WebAudio. The source is split by job under
`game/src/`: `world.js` (the range and weather), `flight.js` (how she
flies, icing and sectional damage), `missions.js` (the four sorties),
`contracts.js` (the eight contracts and free flight), `hangar.js` (refits,
medals and the pilot log), `render.js` (the mountain, the aeroplane and
the cockpit shell), `hud.js` (instruments, contract board and debrief),
`audio.js` (the sounds) and `main.js` (input, objectives, the frame loop).

Run it with any static server over `game/` — for example
`python3 -m http.server --directory game` — and open it in a desktop
browser. `main.ts` at the repository root hands the game in: it copies
`game/` and `screenshots/` to the output directory and writes
`dossier.json` with the vendored make.fun library.
