# Flightio realism audit

Baseline commit `289bc95`. Reproduce the physics checks with `node tests/flight.mjs`. Tests use calm air, a 100 Hz update and six structural solves per update.

| Finding | Correction and check |
| --- | --- |
| Wing separation at cruise immediately detonated fuel. | Separate leaks from ignition. Check for a nearby fire or hard scrape. The clean separation test checks for leaks without ignition on all aircraft. |
| A crushed trainer could remain flyable. Broken jets could retain thrust. | Detect sustained hull contact, structural separation and gear collapse. Shut down propulsion on wrecking. Check thrust and position after settling. |
| Detached parts vibrated and could delay the report indefinitely. | Use mass-weighted motion per connected section, then sleep supported sections independently. Check for drift after rest. |
| Panels intersected sloping ground. The shadow retained the outline of a whole plane. | Support rotated panel corners against terrain. Project surviving members and debris separately, with contact shadows and sun angle. |
| The report covered the wreck. Flight data could come from a detached wing box. | Move the report to the instrument deck. Track the largest section, use its velocity after breakup and let the player inspect the trail. |
| Water starts could spawn below sea level. Entry drag was almost immediate. | Measure spawn height from the surface. Apply immersion-dependent resistance, buoyancy, planing lift and flooding. Compare matched-speed entries, including extended gear. |

## Water checks

The Meridian test starts 5 m above calm water at 76.32 m/s, descending at 0.045 radians with one flap setting and idle throttle. The first wet node starts the measurement. In the shallow run the airframe stayed intact and travelled about 275 m in 23 seconds. The extended-gear run covered less ground over the first two seconds. The 0.55 radian dive broke structural members and lost more speed during the first second. The tests compare outcomes instead of requiring an exact distance.

Each wet node uses a share of the projected area. The quadratic resistance term uses half the water density times drag coefficient, immersed area and speed squared. A separate vertical response damps entry. Buoyancy depends on displaced volume, which decreases faster in breached sections. Brief contact can clear the surface before sustained immersion. The wake follows the wet parts of the airframe.

## Limits

This is a two-dimensional sandbox. The projected areas, drag, planing, flooding and fracture coefficients are estimates. There is no sideways motion, asymmetric roll, simulated wave field or fluid solver. Loose cosmetic panels collide with terrain and water but do not load the airframe. Peak G is a filtered estimate from section motion, not an occupant measurement. Browser layout tests use emulated phone sizes.
