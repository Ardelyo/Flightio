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

## Modes and custom starts

- **Free flight** with any aircraft and start. **Custom** start sets the airport (ALFA or BRAVO), distance out, altitude (0 starts on the runway), speed, fuel, payload and an experimental gravity setting (Moon, Mars, Earth or anything from 1.6 to 20 m/s²).
- **Flight School:** Lesson 1 takes you through a takeoff step by step and waits for each action; Lesson 2 is a landing from final.
- **Precision landing:** touch down on the yellow AIM marker 400 m past the ALFA threshold. Scored on distance (40), touchdown quality (50) and stopping on the runway (10).
- **Emergency landing:** an engine failure, engine fire, gear jam or empty tanks at a random moment on the way in.
- Best scores are kept per aircraft. Settings and scores are saved with a version number and a backup copy, restored automatically if the save is damaged.

## Black box, touchdown grade and damage inspector

- **Black box** (after a flight, or Menu → Flight → Black box): 10 Hz charts of airspeed, height, vertical speed, load, throttle and engine, fuel and structural stress, with touchdowns, stalls, failures and first contact marked. Drag across the charts to read values.
- **Touchdown grade** A–F from sink rate, load and bounces of more than 25 cm.
- **Damage inspector:** after a crash, tap **Damage** to colour the aircraft by health: green, amber, red. The crash report lists the worst parts

## Predictive camera

Follow mode moves the aircraft toward the back of the screen as speed rises, frames more of the runway on approach, and (with automatic zoom) widens at speed, for high ground ahead and with the engines gone. Menu → Settings → Camera sets look-ahead, smoothing and shake strength, and can draw the projected flight path for the next 10 seconds with a mark where it meets the ground.

## Cinematic incidents

Choose **Meridian 220** in the flight menu, then **Dusk slide** for a gear-up runway emergency or **Hillside** for a grass slope impact. Start flight to load the scenario. The cinematic camera pulls back as debris spreads. Use the corner control to hide instruments or switch to **Runway** for a fixed ground view.

Choose **Hangar** to start just west of the maintenance building at BRAVO. Switch to **Fixed** to watch the building settle or **Free** to inspect the wreck. Replay restores missing walls, falling floors, and settled rubble. The original city blocks, hangars and control towers are solid. Distant apron buildings remain scenery.

The weather tab includes golden hour, overcast skies, rain and fog. Rain reduces braking traction and changes grass to mud. Settings include Mobile, High and Ultra particle budgets, independent sound levels, reduced audio peaks, and separate switches for camera shake and flashes. The sound bank uses original synthesized samples generated in the browser. No external recordings or reference footage are bundled.

Run `node tests/realism.mjs` to compare both scenarios with visual effects enabled and disabled. Use `CHROMIUM_PATH=/usr/bin/chromium npm test` with system Chromium or `npm test` with Playwright Chromium installed.

## Mobile cockpit

[Play on GitHub Pages](https://ardelyo.github.io/Flightio/)

Release BRK, move THR to full and pull the left pad down at the indicated rotation speed. The analog gauges show indicated airspeed, engine speed as a percentage and altitude. Select **Menu → Settings → More → Digital instruments** for the attitude display and terrain profile.

Choose **Menu → Impact test → Start flight** for a steep descent onto ALFA. The VFX switch suppresses smoke, flame sprites, sparks, flash, camera shake and ground marks. Structural failure, detached panels, fire damage and audio continue. Automatic slow motion has a separate menu switch.

The model runs six structural substeps per 10 ms control update. Collision velocity changes load local joints, compression shortens members permanently, and fractured edges release their triangle constraints. This is a stylized 2D model. It cannot simulate out-of-plane rotation or predict real aircraft crash outcomes.

Run `node tests/flight.mjs` with Node 22.12+ to check takeoffs, touchdowns, steep impacts and gear cycling. Barlow Condensed is distributed under the [SIL Open Font License](fonts/OFL.txt).

## Water and wreckage

Under **Menu → Start**, try **Ditching** for a shallow water entry or **Water impact** for a steep descent. Use **Start flight** to apply the selection. The water readout gives horizontal speed and distance travelled from first contact. For a lower-drag approach, keep retractable landing gear up. The Finch has fixed gear.

After a ground crash, drag the scene or pinch to zoom. Tap the red message ending in **Report** to inspect damage, then **✕** to return. Tap or drag the strip in the cockpit report to jump along the debris field. Amber marks initial contact, white marks the main wreck and the outlined area shows the camera view. **Center** returns to the largest section.

See [the realism audit](AUDIT.md) for the scenarios, changes and model limitations.

## Replay, cameras and cabin

**Replay** pauses the live simulation. Drag the recording timeline, jump to **Impact**, or cycle through ¼×, ½×, 1× and 2×. **Back to live** resumes where you left off. High and Ultra keep about 15 seconds before an incident and 60 seconds afterward. Mobile keeps about six seconds before and 30 seconds afterward. Restarting or reloading clears the recording. Replay uses timed sound events and sampled visual particles. Pausing or scrubbing stops transient sounds.

The view selector works in live flight and replay. Follow and Wide track the main section. Nose, Wing and Tail follow their respective structural nodes, even after separation. Fixed holds a world position. Free lets you pan. Rescue tracks the exit once evacuation starts. Turn on **X-ray** to see the side cutaway, passenger seats and cargo.

Choose **Cabin** for a close-up cutaway. Drag to pan and pinch to zoom. The eye button opens the view tools; **Hide all** clears the screen and the corner icon restores the controls. Flight continues while the controls are hidden. Use **Hide people** on the impact warning or **Menu → Settings → Show people** to control visibility in live flight and replay.

Each visible passenger has ten spring-driven joints responding to local acceleration and rotation. The hips stay anchored to the seat. This is a non-graphic side view with joint limits and no individual limb collision solver.

SOS is a simulated event and does not contact emergency services. Once the wreck slows, the game stages a response vehicle or raft. The count represents one visible row of seats. Only intact bays connected to the main wreck contribute to the exit sequence. Remaining seats are marked for search. This is a visual simulation with no injury prediction.

Run `node tests/recorder.mjs` to check that replay preserves the live simulation, passenger poses, structural damage, debris and emergency response.

## Flying after impact

The levers stay available until the aircraft comes to rest, then the view tools take their place; the keyboard controls keep working. A disconnected cockpit shows **Link lost**. Commands only affect connected working parts. The initial incident cuts engine power. Restart with the engine switch if a working engine is still connected, dry and fuelled. Ditching and evacuation inhibit restart.

Use **Cabin** or **X-ray** to watch passengers brace, breathe, reach towards neighbours and cover their faces near smoke. Two pilots fly the airliner while cabin crew work and passengers get up to stretch, chat, open a locker or use the lavatory. All of them can be hurt, killed or thrown about in a crash. Those able to leave unbuckle, stand, queue in the aisle and walk to the door; the crew follow and the captain leaves last. The door is opened, the slide drops and inflates, and people slide, brake on the flat end, get their feet under them and stand up. The small aircraft have no slide: people jump down from the sill. **Rescue** follows the exit. Neighbours can wait for each other and move together down the evacuation route. These are simulated behaviours based on local motion, visible fire sources and nearby passengers. Smoke exposure is an approximation. The game does not simulate lung physiology, injury or independent human reasoning.

## Instrument panel

The panel shows only what you need to fly, ranked by how often you use it. Pitch grip on the left, throttle on the right, speed and altitude gauges in the middle with V/S and fuel under them, then flaps and brake. The top row has gear, one message window and the menu. The message window carries every warning: white for normal, blue for what to do next, amber for cautions such as ENGINES OFF or GEAR, red for STALL, FIRE or IMPACT. Engines, flight assist and visual effects are in the Menu. In landscape the small controls stack to the right of the gauges.

![Instrument panel](docs/panel-preview.png)

## People and rescue

Every passenger is one character model, drawn from their seat number: build, height, age, skin tone, hair, clothes, glasses, bags. They keep that look in the seat, on the slide, walking, in the raft, hanging from the winch and when thrown clear. The skeleton has hips, knees, ankles, shoulders, elbows and a neck. Walking uses a keyframed gait with heel strike and toe-off. The feet are planted on the ground and the stride is driven by distance covered, so feet do not slide. Gaits vary by person: brisk, hurried, elderly, limping, assisted by a neighbour or crawling across a raft.

After the slide, people stand up, walk to the assembly line and settle into their own idle: arms crossed, hands on head, on the phone, catching their breath, sitting on the grass, a hand on a neighbour's shoulder, waving at the helicopter, glancing back at the wreck. Firefighters run from the tender. One steadies people at the foot of the slide and one works a hose on the nearest fire. A medic moves along the line and hands out foil blankets.

Select **Rescue** after impact. The helicopter approaches and the winchman rides the cable down. A strop goes around the first evacuee, and both are lifted together with a damped swing. This is a scripted sequence with accelerated timing.

When a cabin bay breaks open, its occupant becomes a ragdoll: 13 verlet points with bone lengths, soft joint limits, air drag, ground friction and buoyancy in water. After coming to rest they lie still for a few seconds, then kneel, stand and walk clear of the wreck. After a very violent ejection they stay down for the search. Nothing graphic is drawn. Replay records the ragdoll poses.

The helicopter has two pilots in the cockpit and a hoist operator at the sliding door. It pitches nose down to fly in, flares to a hover, and its rotor wash flattens grass and throws dust or spray. After the pickup the door closes with the rescued person aboard, and it turns and leaves nose first.

**Injuries and casualties.** Hard contacts leave wounds on the body part that hit, with blood spray and stains on the ground. A person who hits hard enough dies: they stay where they fell, a pool spreads under them, and later they are covered with a blanket. Survivors keep their wounds and limp. Seriously hurt evacuees are drawn with wounds too. Turn this off with **Injuries and blood** in Settings.

**Injuries.** Wounds have a kind: cut, graze, bruise, burn or broken bone, placed by where and how the body was hit or how long it lay near fire. Cuts soak clothing and dry darker; the medic's visit leaves a dressing. Bodies are never dismembered. All of it is behind **Injuries and blood**, off by default.

**Cabin and airport life.** `js/aisle.js` runs the airliner's crew and passengers in the aisle: safety demonstration, trolley, belt checks, the lavatory. Anyone standing is thrown by a hard jolt and gets up when it is steady. `js/airport.js` draws boarding, baggage, fuelling, maintenance and spotters from the clock and the aircraft's state, so replays match; after a crash nearby people run clear and watch. Run `node tests/living.mjs`.

**Wreck detail.** Suitcases burst open and scatter clothing, shredded insulation drifts away from torn fuselage, cut wiring sparks for a few seconds, and oxygen masks hang swinging in torn cabin sections.

![Rescue crew, ragdoll recovery and seated passengers](docs/people-preview.png)

Run `node tests/people.mjs` to check foot contact through every gait, ragdoll ejection and recovery, and replay. Open `tests/people.html` from the local server for a sheet of characters and poses.

## Android

The Google Play app is in `android/`; it packs this same game. The release plan, store text and pictures are described in [docs/play-store.md](docs/play-store.md) (Indonesian).

## Portable build

Run `node tools/standalone.mjs Flightio.html` to embed the code, styles, icons, font and font license in a single HTML file. Open it in a current browser supporting ES modules and import maps. Sound starts after a user gesture.

## Simulation limits

The side view models pitch and vertical and longitudinal motion. It cannot represent the full roll and yaw of a 3D aircraft. The force model and structural thresholds are game approximations. Buildings use a simplified structural grid. Vertical support and adjacent bays determine which floors fall after damage. Fallen sections collapse into lower collision shapes and remain in the scene. The simulation omits twisting and out-of-plane collapse. Evacuation uses a three-lane ground model. People can move around debris, queue and wait when every lane is blocked. They share an exit and the deployed slide stays in place.

## Frame pacing

Enable **Menu → Settings → More → Frame rate** to see the moving average. For a repeatable test, run `node tools/benchmark.mjs` with Playwright Chromium installed. Set `CHROMIUM_PATH` to use a system browser. Optional arguments select starts, for example `node tools/benchmark.mjs air slide`. Each run loads the portable game with networking disabled, uses a fresh page, disables automatic slow motion and samples 5.5 seconds. The table reports average FPS, 95th percentile frame time in milliseconds, simulation seconds per real second and beam breaks. The smaller viewport is a browser test, not a physical phone benchmark.

Run `node tests/structures.mjs` for hangar collapse, support, replay and evacuation checks. Performance depends on hardware, screen resolution and effect density.
