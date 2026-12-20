# Open City Streets design references

Start here when someone shares a game, clip or production technique. Add the original link, a specific moment worth studying, what the game already does and one experiment with a pass condition. Link related ideas to the same experiment. When an experiment lands, add the commit and evidence. If we drop it, keep the reason.

First review on 2026-12-19. Existing features below come from the [game guide](../README.md) at `b4e9754`. These proposals have no scheduled release.

## Experiments

| Order | Experiment | Source | Status |
| --- | --- | --- | --- |
| 1 | Read a crosswind on approach to Billy Bishop | [Velia](#velia) | Proposed |
| 2 | Watch the same approach from a passenger seat | [AERIS](#aeris) | Proposed |
| 3 | Discover another aircraft's journey | [Atlas](#atlas) | Proposed |
| 4 | Make one Queen Street storefront hold up at walking distance | [Blender workflow](#blender-workflow) | Proposed |
| 5 | Clear a blocked 501 streetcar during free drive | [Police Simulator](#police-simulator) | Proposed |
| 6 | Show where a faster Harbourfront run is possible | [ChronoRush](#chronorush) | Proposed |
| 7 | Put a player's race poster on the Eaton Centre screen | [Formula Racer](#formula-racer) | Proposed |

The first two can share one repeatable flight. Start on final for Billy Bishop 08 at sunset. Keep the aircraft, starting position, time and camera sequence fixed across runs. Capture the approach in the game so changes in lighting, motion and handling can be compared separately.

## Velia

[Launch clip](https://x.com/zhaolou/status/2134168350721032373) · [Play](https://velia.lucidlakelabs.com/) · [Source and flight guide](https://github.com/lucid-lake/velia)

The clip opens under a low cloud ceiling. Around 18 seconds, the glider skims open water in sunshine. The lake gives a sense of height in both shots. The flight guide describes an especially useful cue outside the clip. A circling eagle marks rising air that the pilot can use to climb. Scenery can teach a player how to fly.

Toronto already has [altitude-dependent weather and clouds](../README.md#flying) and assisted landings. Try a runway windsock and lateral drift driven by the same wind. Start with calm and two opposite steady winds in an optional approach challenge. Keep the ordinary assisted landing available. If the windsock is too small on final, test a nearer cue such as smoke drifting along the waterfront.

**Pass when** reversing the wind reverses both the visible cue and uncorrected drift, calm reproduces the original approach, and a new player can predict the direction of drift before the correction prompt appears. Check from the cockpit on a phone as well as desktop.

## AERIS

[Launch clip](https://x.com/bardia_safari/status/2133971805522268641) · [Play and controls](https://playaeris.com/)

Around 12 to 18 seconds the camera moves from the aisle to a framed window and then the wing. The window edge and wing give the eye stable references while the horizon moves. A familiar passenger perspective makes the scale of a bank legible.

Toronto already offers Chase, Cockpit, Cinema and Window, with muffled cabin audio, gear sounds and runway rumble. Try an optional passenger replay of the last approach. Use the recorded aircraft motion so the pilot can enjoy the view after landing without steering from a side window.

**Pass when** the wing stays in frame without clipping, gear and touchdown sounds line up with the recorded events, and leaving replay returns to the same parked aircraft state.

## Atlas

[Launch clip and feature list](https://x.com/talkaboutdesign/status/2134098704290255011)

The creator describes selecting a simulated plane to discover its destination. That tiny interaction turns background traffic into a reason to explore. Dusk approach lights also make the destination easier to find.

Toronto already simulates flights and optionally shows nearby live aircraft. Start with one scheduled simulated service. Let the player select its marker, see its destination and follow its local arrival from the ground. Label the simulation and show only the playable Toronto leg. Montréal is outside the map.

**Pass when** a player can find out where the aircraft is going, watch it arrive and return to their own view without losing their position. A live aircraft with no known destination must never inherit a fictional route.

## Blender workflow

[Before and after clip](https://x.com/semichenkko/status/2134071807774802021) · [Creator's linked workflow](https://x.com/semichenkko/status/2125607927939551327)

Pause around 11 seconds. The first vending machine reads from across the street. The refined one still reads at arm's length because the cans, buttons and labels survive the close-up. The linked guide recommends measured references and checking individual parts. The comparison alone cannot isolate the effect of prompt wording.

Toronto already has wet streets, lit windows and reconstructed storefronts. Pick one Queen Street storefront. Match a reference photo at eye level, then capture the same facade from across the road, the curb and the doorway. Review proportions, signage, material response and light spilling onto wet pavement separately. Reuse only details that survive in the browser.

**Pass when** the shop is recognizable from across the street, the entrance and handle are clear up close, and reflections meet the facade at ground level. Save matching day and rain captures plus before and after frame times on the same device before repeating the treatment elsewhere.

## Police Simulator

[Gameplay trailer](https://x.com/ninjago9101/status/2134337956962045967) · Reviewed 2026-12-20

Around 0:32 the trailer shows a district map with assignments. Around 0:54 paramedics carry a stretcher and an ambulance leaves. The edit suggests a useful way to end a job. Let the player see another crew take over and ordinary city life resume.

**Proposed callout: 501 blocked at Queen and John.** The [501 already runs here](../README.md#transit). [City events](../README.md#city-events) clear streetcars, pedestrians and regular traffic from the course, so try this during solo free drive. Offer an optional dispatch pin when a stalled car blocks the tracks. Let the player park, walk over to check on the driver and request a tow. Once the tow clears the rails, the same streetcar rings its bell and pulls away. Give credit for keeping the tracks clear with the player's own vehicle. Leave the stopwatch out.

**Pass when** the player can see the streetcar wait and resume without a scene reset, nearby pedestrians and traffic remain active, and declining or abandoning the call lets a city crew clear the obstruction on its own. Test a second call to catch duplicate vehicles or stuck routes.

## ChronoRush

[Uncut run on Le Barrage](https://x.com/chronorushfr/status/2134367657181012290) · [Play](https://chronorush.fr/) · Reviewed 2026-12-20

Pause at 0:44. The 42.167-second finish breaks down into six sectors. The screen shows a theoretical best built from the player's fastest sectors and offers an immediate retry. This is a first run, so the comparison column stays blank. A slower run can still teach you something if you took one corner better.

**Proposed experiment: find the time on Harbourfront.** Start with the 388 m, four-gate [solo trial](../README.md#solo-events). Keep the [live split](../deck/race.js) against the existing ghost. At the finish, compare each gate-to-gate duration with the player's previous best for that stretch. Name the stretch with the most time to gain and offer a one-action retry. Give credit for a faster sector even when the whole run was slower.

Compute durations by subtracting consecutive crossing times, starting at zero. Save the fastest duration per sector from completed player runs on the same course version. Exclude the starter ghost and abandoned runs. Sum the best durations before rounding. Label the sum as theoretical because one corner's exit speed affects the next. Only an actual full run can set the record or replace the ghost.

**Pass when** a first finish sets a baseline without invented deltas. For a two-sector test, a 5 + 7 second run followed by 4 + 9 leaves the 12-second record and ghost intact, shows an 11-second theoretical best and highlights the second sector's 2-second loss on the latest attempt. Retry keeps the sector bests.

## Formula Racer

[Original Mindblown post](https://x.com/mindblown_ai/status/2134459280837288244) · [Player's reply](https://x.com/tigbuilds/status/2134462642626466201) · [Play](https://formula.mindblown.ai/) · Reviewed 2026-12-20

The original post was unavailable at review. A screenshot in a direct reply shows the car and a custom image on the Las Vegas Sphere in the same frame. The game's Sphere Art menu lets players describe an image or video, preview it, apply it and restore the original display. The payoff comes when you recognize your own work from the driver's seat.

**Proposed experiment.** Finish the [Eaton Centre solo trial](../README.md#solo-events) and choose a poster design featuring your car colour, the course and your finish time. Preview it on the [curved screen at Yonge and Dundas](../scene/yonge_dundas.py#L71), then drive past it in solo free drive. Start with local templates and swap only the [mall screen artwork](../deck/surfaces.js#L220). Keep the surrounding ads intact. As with [ChronoRush](#chronorush), distinguish a completed run from a theoretical best. Only a time the player actually drove belongs on the poster.

**Pass when** the player can frame the car and the legible poster in one HUD-free shot from the street. Check that the design stays aligned around the curve, cancelling the preview leaves the current artwork alone, and restoring the original works without reloading the city.
