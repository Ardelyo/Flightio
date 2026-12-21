# Flightio

A 2D side-view flight simulator sandbox for phones, with soft-body crash physics.

- Three aircraft: a light prop, a small jet and a twin-engine airliner
- Real lift, drag, stall, flaps, ground effect, wind and fuel burn
- Every airframe is a truss of nodes and beams that bend, crumple, tear and break apart:
  wings shear off, the hull snaps at its frames, panels, seats and bags spill out, tanks rupture and burn
- Two airports, hills, a lake, mountains, sea and a city to fly over (or into)
- Touch controls (stick, throttle, gear, flaps, brakes), keyboard on desktop, slow motion, failure menu

No build step: open `index.html` from any static host.

Keyboard: Up / Down (or W / S) pitch, Shift / Ctrl throttle, G gear, F / V flaps, B brakes, E engine, T slow motion, Z / X zoom, M menu, R reset.

## Mobile cockpit

[Play on GitHub Pages](https://ardelyo.github.io/Flightio/)

Release BRK, move THR to full and pull the left pad down at the indicated rotation speed. The analog gauges show indicated airspeed, engine speed as a percentage and altitude. Select **Menu → Digital instruments and map** for the attitude display and terrain profile.

Choose **Menu → Impact test → Start flight** for a steep descent onto ALFA. The VFX switch suppresses smoke, flame sprites, sparks, flash, camera shake and ground marks. Structural failure, detached panels, fire damage and audio continue. Automatic slow motion has a separate menu switch.

The model runs six structural substeps per 10 ms control update. Collision velocity changes load local joints, compression shortens members permanently, and fractured edges release their triangle constraints. This is a stylized 2D model. It cannot simulate out-of-plane rotation or predict real aircraft crash outcomes.

Run `node tests/flight.mjs` with Node 22.12+ to check takeoffs, touchdowns, steep impacts and gear cycling. Barlow Condensed is distributed under the [SIL Open Font License](fonts/OFL.txt).

## Water and wreckage

Under **Menu → Start**, try **Ditching** for a shallow water entry or **Water impact** for a steep descent. Use **Start flight** to apply the selection. The water readout gives horizontal speed and distance travelled from first contact. For a lower-drag approach, keep retractable landing gear up. The Finch has fixed gear.

After a ground crash, drag the scene or pinch to zoom. Tap the amber **Report** indicator to inspect damage, then **Cockpit** to return. Tap or drag the strip in the cockpit report to jump along the debris field. Amber marks initial contact, white marks the main wreck and the outlined area shows the camera view. **Center** returns to the largest section.

See [the realism audit](AUDIT.md) for the scenarios, changes and model limitations.

## Replay, cameras and cabin

**Replay** pauses the live simulation. Drag the recording timeline, jump to **Impact**, or cycle through ¼×, ½×, 1× and 2×. **Back to live** resumes where you left off. The recorder keeps roughly six seconds of recent flight and up to 30 seconds after the incident, in memory only. Restarting or reloading clears it. Playback is silent and samples visual particles to limit mobile memory usage.

The view selector works in live flight and replay. Follow and Wide track the main section. Cockpit, Wing and Tail follow their respective structural nodes, even after separation. Fixed holds a world position. Free lets you pan. Rescue tracks the exit once evacuation starts. Turn on **X-ray** to see the side cutaway, passenger seats and cargo.

Choose **Cabin** for a close-up cutaway. Drag to pan and pinch to zoom. The corner icon at the top right hides or restores the controls. Flight continues while the controls are hidden. Use **Hide people** on the impact warning or **Menu → Options → Show people** to control visibility in live flight and replay.

Each visible passenger has ten spring-driven joints responding to local acceleration and rotation. The hips stay anchored to the seat. This is a non-graphic side view with joint limits and no individual limb collision solver.

SOS is a simulated event and does not contact emergency services. Once the wreck slows, the game stages a response vehicle or raft. The count represents one visible row of seats. Only intact bays connected to the main wreck contribute to the exit sequence. Remaining seats are marked for search. This is a visual simulation with no injury prediction.

Run `node tests/recorder.mjs` to check that replay preserves the live simulation, passenger poses, structural damage, debris and emergency response.

## Flying after impact

Pitch, throttle, flaps, brakes and gear remain accessible after an incident. A disconnected cockpit shows **Link lost**. Commands only affect connected working parts. The initial incident cuts engine power. Restart with the engine switch if a working engine is still connected, dry and fuelled. Ditching and evacuation inhibit restart.

Use **Cabin** or **X-ray** to watch passengers brace, breathe, reach towards neighbours and cover their faces near smoke. **Rescue** follows the exit. Neighbours can wait for each other and move together down the evacuation route. These are simulated behaviours based on local motion, visible fire sources and nearby passengers. Smoke exposure is an approximation. The game does not simulate lung physiology, injury or independent human reasoning.

## Helicopter rescue

Select **Rescue** after impact. Once the aircraft slows enough for evacuation, the camera frames the exit and pickup zone. A helicopter approaches over the truck or raft, lowers a winch, lifts the first evacuee and departs. The other passengers stay at the staging area. This is a scripted rescue sequence with accelerated timing. Replay shows the portion captured during the recording window.

The same passenger artwork, proportions and clothing carry from the seat to the slide and hoist. **VFX off** suppresses rotor wash, searchlight glow, flashing beacons and impact particles while keeping the aircraft, debris and rescue equipment visible.
