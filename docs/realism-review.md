# Flightio realism review • 04e1bf2

Flightio works best as a side-on flight and structural damage sandbox. The strongest part is the connection between moving aircraft parts, aerodynamic forces and structural failure. The biggest visible inconsistencies occur when a character, aircraft and building meet, and when the wreck changes which section drives the instruments.

## Measurements

Run `node tools/realism.mjs` from the repository root. The script seeds randomness once for the full sequence. Each aircraft starts 28 m above ALFA at 1.48 times its own approach speed, flight path −0.48 radians, gear down, 20% throttle, calm air, effects disabled. Results after three simulated seconds follow.

| Aircraft | Nodes | Beams | Breaks recorded | Largest section as % of aircraft mass |
|---|---:|---:|---:|---:|
| Finch T1 | 54 | 140 | 14 | 99.9% |
| Arrow J2 | 58 | 150 | 72 | 52.9% |
| Meridian 220 | 123 | 357 | 212 | 47.4% |

A broken beam can leave other load paths intact. The Finch illustrates why counting breaks alone gives a poor measure of separation. Speeds and structural resolution differ, so these results cannot rank crashworthiness. Repeat at matched normal and tangential velocities, then compare deformation, detached mass and stopping distance across seeds.

**Gravity passes the isolated check.** At 600 steps/s, 1 kg and 1,000 kg points both fell 19.63635 m in two seconds and reached −19.620 m/s. Constant-gravity theory gives 19.620 m and −19.620 m/s. The 1.64 cm difference matches finite-step integration. Keep 9.81 m/s². Aircraft, loose parts and people have separate resistance and contact models, so this result only validates unconstrained point motion.

## Highest priority

1. **Fix coastal wind continuity.** In js/world.js, windAt uses terrain height even underwater. With steady wind set to 10 m/s and gusts off, a sample 1 m above ALFA reads 5.835 m/s. At the same clearance above the sea at x = −9000 it reads 10.027 m/s. The extra wind comes from 60 m of submerged terrain. Use the exposed surface as the reference, as aircraft.js already does for clearance. Test equal clearances across a sloping shoreline and compare gear-up ditching runs. If sea roughness should differ, model that separately.

2. **Keep wreck telemetry attached to one physical section.** In js/aircraft.js lines 497–520 and 629–642, velocity follows the largest connected mass, pitch follows two wing-box points, and acceleration compares successive center velocities. Losing a fast-moving section can change that average without an equivalent acceleration at any seat. In the Arrow run the filtered load reached 49.55 g on ticks losing over 5% of main mass. This does not establish how much was a physical impulse. Neither wing-box pair separated in these three runs. Add a controlled separation with known point velocities, compare the same surviving points across the change, and suppress pitch when no intact reference remains. Keep occupant loads local to their seats.

3. **Give people the same solid surroundings as the aircraft.** js/occupants.js models eight seated activities and local acceleration. js/dolls.js lines 90–116 constrain limb lengths and hinge directions, but ground contact only samples terrain. Lines 173–193 blend kneeling into standing and drive gait by distance. The walking check sees water and goal distance but misses walls, wreckage and steep drops. A survivor can cross a hangar wall. Test a path toward each side of the ALFA hangar and a detached fuselage. Stop or turn at the first blocked step, check headroom before standing and place feet independently on slopes. Resolve falls along the terrain normal so a downhill slide does not count as a vertical strike.

## Aircraft and wreck detail

- **Flight envelope.** js/aircraft.js lines 324–367 use air-relative velocity, density, angle of attack, a smooth stall transition, induced drag, ground effect and flap/spoiler changes. The model resolves pitch in a vertical plane. Losing one wing can reduce lift but cannot reproduce roll or yaw. Show this limitation in the flight guide. Record power-off glide ratio, stall onset and recovery altitude with assist off for all three aircraft, then repeat with landing flaps and two fuel loads. Compare to documented design targets before describing handling as calibrated.
- **Visible controls.** js/acdraw.js draws fan rotation, propeller motion, wheel rotation, elevator, flaps and spoilers. Check close-up footage at rotation, touchdown and breakup. A detached control surface should stop following pilot input. Lines 557–562 gate several drawings by skin and cell state while using aircraft-wide control values. Test a disconnected but intact panel and freeze its actuator or let it trail under airflow.
- **Debris.** js/physics.js uses permanent shortening, accumulated damage and separate section sleep. js/aircraft.js samples wind at the main body and uses wing-box altitude for density across nodes. Widely separated pieces can experience the wrong air. Sample once per detached moving group and compare two identical fragments at different heights. Verify that supported pieces settle without freezing another piece in flight.

## Land, infrastructure and architecture

- The terrain spans 49 km at 2 m spacing with six surface types. ALFA and BRAVO have 2,800 m and 2,400 m marked runways. The extra 60 m at each end agrees between painted pavement and friction boundaries. Check braking distance on equal-speed, equal-slope surface strips. Natural slopes otherwise confound the comparison.
- js/world.js separates background terminals from solid hangars, tanks, towers and city blocks. Preserve that depth distinction with lower background contrast and consistent parallax. The control tower in js/render.js lines 497–510 has a 56%-width shaft and 140%-width base. js/physics.js lines 250–278 use a single 11 m rectangle. That leaves 2.42 m of invisible shaft collision and 2.20 m of passable base per side before node radius. Use separate shaft, base and cab rectangles derived from shared dimensions. Sweep a small point across each height from both sides.
- The city varies block widths, heights and gaps. Improve visual orientation with street-level entrances, service roads and repeated floor heights. Prioritize runway exits, apron connections and hangar access before adding skyline detail. Keep all background roads visually behind the flight plane.

## Fluidity and verification

js/main.js lines 489–545 advance 100 simulation ticks/s with six solves per tick. At normal speed the 50 ms frame cap advances at most half a second per real second at sustained 10 fps. Above 100 fps some frames have no new simulation state. js/recorder.js already interpolates 20 Hz snapshots across continuous structural states. Use a similar continuity check for live rendering and invalidate it on fracture, restart or camera target change. Measure frame-time percentiles and simulated time versus elapsed time at 30, 60 and 120 Hz during a Meridian breakup. Keep deliberate slow motion disabled for that comparison.

Six Node suites passed. The standard UI launch lacked the Playwright browser binary. The same UI assertions passed with system Chromium using a temporary launch-path override. These checks cover menu, keyboard, impact and restart. This review did not measure device frame rates, manually inspect every animation or validate the models against real aircraft or injury data.
