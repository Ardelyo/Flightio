# UX audit and plan

Measured on commit 915c824 in headless Chromium at 390x844, 844x390 and
1366x768. Not tested on a real phone or with players.

![Now and concept](ux-concept.png)

The concept picture is a mock-up drawn over the real game scene, not a build.

## Principle

The world is the interface. Every permanent item on screen has to answer
"does the player need this in the next three seconds?" If not, it goes to
the menu, or appears only in the phase that needs it.

## Findings

### High

1. **Too little clear view.** 54% of the screen in portrait and 52% in
   landscape. The deck takes 38% and 42%; the rest goes to the button rows.
2. **Every control is shown all the time.** 16 controls in every phase:
   brake at 3,000 ft, replay before anything has happened.
3. **Amber means five things:** the main button, the selected menu item,
   REPLAY, GEAR UP (normal in cruise) and a real caution. Green shows
   BRAKES while the lamp beside it is amber.
4. **FIRE hides STALL and PULL UP.** The display shows one message and FIRE
   is checked first (`syncButtons` in js/main.js), so the player is not told
   about the danger that kills them soonest.
5. **No first step.** A new player gets a parked airliner and the word
   BRAKES. Flight School is inside the menu.

### Medium

6. **Warnings name the problem, not the action.** STALL does not say to
   lower the nose.
7. **Lesson steps are far from their control.** "TAP BRAKE" shows at the
   top of the deck while the brake button looks the same as always.
8. **The crash report is engineering data.** "10 members failed",
   "0% mass separated", "engine 1 0%". It does not say what happened.
9. **Two heights disagree.** On the runway the gauge reads 79 and the line
   above reads 0 FT AGL (sea level against ground level).
10. **The menu is one long form.** The Flight tab scrolls 811 px in a 388 px
    window. In landscape it covers the whole scene, so weather changes
    cannot be seen. Some settings apply at once, others need Start flight.
11. **Small targets.** 10 of 16 controls in portrait and 13 of 16 in
    landscape are under 44 px on one side (32 px for flaps and brake).
12. **Small, faint text.** FLAPS is 9 px. Unselected flap numbers and the
    pitch arrows have 3.1:1 contrast; 4.5:1 is the usual minimum.
13. **The content notice is wrong by default.** It says crashes show blood,
    but `blood` defaults to off since 47208ef.

### Low

14. 182 different colours and 15 corner-radius values, with no shared set.
15. The menu is called three things: the ☰ icon, Menu and Hangar.
16. No vibration, and the system "reduce motion" setting is ignored.
17. English only.

## Visual language

| Meaning | Colour |
|---|---|
| Normal | no colour: grey and white |
| Do this now (lesson, goal) | blue |
| Caution | amber, nothing else |
| Danger | red, nothing else |
| Main button, selected item | white |

Colour never carries meaning alone: each state also has a word or a shape.
Three text sizes on the deck (12, 16, 26 px), one corner radius per level,
one spacing unit (4 px).

## Plan

Steps 1 and 2 are built. Two changes from the plan: two small gauges stay, and
STALL comes before PULL UP, because pulling while stalled makes it worse.

### Step 1: Fix what misleads (findings 3, 4, 6, 9, 11, 12, 13)
- Colour rules above; warnings ordered by time to impact, with the action:
  PULL UP, then STALL · NOSE DOWN, then FIRE.
- One height, above ground. Text at least 12 px, targets at least 44 px.
- Notice text matches the actual setting.

### Step 2: Phase-aware cockpit (1, 2, 7)
- Landscape: pitch and throttle on side rails, one thin strip below.
  Portrait: a shorter deck. Target: at least 70% clear view.
- Ground: brake and flaps. Flight: gear and flaps. After a crash: replay,
  X-ray, damage and report only.
- Camera, zoom and slow motion move to gestures and one view button.
- The control a lesson asks for glows.

### Step 3: First flight (5)
- First launch starts in the air on an easy approach: "Land this plane".
  Skippable. Takeoff lesson follows.

### Step 4: After the crash (8)
- One sentence for the cause, then "Watch it again" and "Try again from
  10 seconds before". Numbers move behind Details.

### Step 5: Menu (10, 15)
- Three pages: Fly, World, Settings. World changes show live behind a half
  screen panel in both orientations. One name everywhere.

### Step 6: Feel (16, 17)
- Stick shaker and touchdown vibration (Android only; Safari has no
  vibration API), with a switch. Reduced motion respected. Indonesian.

## How to know it worked

- Clear view at least 70% in flight, checked by the UI test.
- No control under 44 px and no deck text under 12 px or 4.5:1, also tested.
- Five people who have never played: each takes control within 10 seconds
  and can say why they crashed, without help.
