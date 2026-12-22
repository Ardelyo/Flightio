# Flightio • structural damage and rescue

## Try the scenarios

Use the Meridian 220 with the default wind and turn automatic slow motion off for real-time comparisons. Use Replay and the timeline to inspect the same incident at different speeds.

| Start | What to inspect |
|---|---|
| Airborne | Watch the aircraft relative to the frame. Follow absorbs changes in the look-ahead offset while matching the interpolated aircraft position. |
| Dusk slide | Watch the first scrape, engine damage, trail of deposited fuel, flame drift and separate ground fires. Use Wide to see the trail. |
| Hillside | Watch local fuselage deformation and the soil wake. A low-power engine breaking on grass can remain unlit. |
| Hangar | Follow the first hit into the maintenance building at BRAVO. Use Free to pan back to the failed bays and inspect the remaining structure. |
| Ditching | Use Cabin and Rescue to follow the occupants, raft and helicopter. |

## Structural model

Buildings are divided into horizontal spans and vertically stacked bays. Each span has its own collision bounds and a finite damage capacity determined by its material. The solver uses the normal component of local kinetic energy and deducts rupture work. A glancing hit can leave localized damage. A failed bay loses support, and a floor above can bridge a gap to a neighboring support. Once no support remains, gravity pulls the affected bays down. Broken sections compact on impact. A secondary loss of support wakes the rubble above it.

The airport tower has separate base, shaft, deck, glazing, roof and antenna sections. The hangar uses corrugated surfaces and trusses. Distant terminals, traffic and jet bridges remain scenery. The model is a game approximation. It does not calculate structural stresses to engineering standards, simulate three-dimensional torsion or represent complete building interiors.

## Evacuation

The simulation compares paths from both ends of the surviving cabin. Each candidate is sampled at half-metre intervals. Three lateral lanes allow detours around debris in a side projection. Ground slope, water, physical structures, nearby heat, wind direction, detached aircraft parts and loose panels affect the route. The selected exit stays fixed after deployment. The path is checked four times per simulated second. A blocked outbound group can hold, then resume once the path clears. Paired passengers and the rescue sequence share the same clock. Separation between lanes is depicted through vertical offset and scale.

js/evac.js works out the walk from seat to door once, when the evacuation starts: reaction time, standing up, the queue and each person's departure. Positions are then a pure function of rescue time, so replay matches. js/cabin.js continues from the sill: door and slide timing, sliding under gravity and friction, getting up, walking. js/ease.js remembers how each figure was last drawn and fades out any sudden change of pose or place, so a new state never shows as a jump. It affects drawing only and starts afresh when the replay is dragged. tests/smooth.mjs plays whole rescues and fails if anything jumps. js/aisle.js holds the crew, pilots and passengers who are up during flight.

Unrestrained characters outside the cabin use shorter local checks. Passengers do not independently navigate a full 3D cabin, and rescue vehicles follow scripted approaches. Fire, smoke exposure and character outcomes are illustrative.

## Rendering and audio

The adaptive renderer caches the sky, instrument faces, panel paint and animated flame shapes. Near the frame budget it reduces background detail and particle overdraw. It retains structural physics, cabin state and collision updates. Instrument readouts refresh at up to about 30 Hz. Enable Frame rate under Options to watch rendering speed.

The audio system synthesizes its own sounds. Nearby buildings add a short filtered reflection. Emergency response adds vehicle, siren and rotor layers. Sound starts with a user gesture.

## Regression checks

Run the test suite with npm test. The structural tests verify an actual hangar impact, support after settling, replay rewind, a tower shaft failure, light facade contact, alternate lanes, blocked routes and resumption. The camera test drives the real browser frame loop at 30, 60, 120 and 144 Hz. These are simulated refresh intervals for testing camera stability, separate from real-time throughput.

## Release benchmark

One run of the bundled offline game in headless Chromium, with sound unlocked and automatic slow motion disabled. Each scenario starts on a fresh page and runs for 5.5 seconds. The smaller window uses the Mobile graphics preset on the same machine. It does not measure a physical handset. Frame averages and the slowest intervals vary with host load.

| Scenario | High 1280 × 720 FPS | 95th percentile frame | Mobile 812 × 375 FPS | 95th percentile frame | Beam breaks in both runs |
|---|---:|---:|---:|---:|---:|
| Airborne | 59.5 | 16.8 ms | 59.6 | 16.7 ms | 0 |
| Dusk slide | 50.8 | 33.4 ms | 57.1 | 16.8 ms | 53 |
| Hillside | 54.2 | 33.3 ms | 59.1 | 16.8 ms | 182 |
| Hangar | 54.9 | 33.3 ms | 58.0 | 16.8 ms | 319 |

Simulation time advanced at 1.001–1.004 times wall time. The remaining performance gap is visible during heavy crashes, especially overlapping runway fires. The 60 FPS target requires a frame every 16.67 ms. Use the benchmark tool to repeat this measurement on the target device.
