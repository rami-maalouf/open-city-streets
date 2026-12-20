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
