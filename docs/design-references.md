# Open City Streets design references

Start here when someone shares a game, clip or production technique. Add the original link, a specific moment worth studying, what the game already does and one experiment with a pass condition. Link related ideas to the same experiment. When an experiment lands, add the commit and evidence. If we drop it, keep the reason.

First review on 2026-12-19. Existing features below come from the [game guide](../README.md) at `b4e9754`. These proposals have no scheduled release.

See [Cars film character references](cars-character-references.md) for McQueen, the four neon tuners and cast galleries from all three films.

## Experiments

| Order | Experiment | Source | Status |
| --- | --- | --- | --- |
| 1 | Read a crosswind on approach to Billy Bishop | [Velia](#velia) | [In game, `62c8b6f`](#the-wind-on-final) |
| 2 | Watch the same approach from a passenger seat | [AERIS](#aeris) | [In game, `a867086`](#the-seat-behind-the-wing) |
| 3 | Discover another aircraft's journey | [Atlas](#atlas) | [In game, `8e697e4`](#the-service-from-montréal) |
| 4 | Make one Queen Street storefront hold up at walking distance | [Blender workflow](#blender-workflow) | [In game, `1fbc399`](#the-storefront-in-the-game) |
| 5 | Clear a blocked 501 streetcar during free drive | [Police Simulator](#police-simulator) | [In game, `06087aa`](#the-call-in-the-game) |
| 6 | Show where a faster Harbourfront run is possible | [ChronoRush](#chronorush) | In game, `3744218` |
| 7 | Put a player's race poster on the Eaton Centre screen | [Formula Racer](#formula-racer) | [In game, `a24cd25`](#the-poster-in-the-game) |
| 8 | Show when to brake and get back on power through Harbourfront | [Dynamic racing line](#dynamic-racing-line) | In game, `f438c38` |
| 9 | Make a trip through gravel cost time even at full throttle | [Formula Racer update](#formula-racer-update) | Implemented and tested in Exact Racing |
| 10 | Feel the front and rear wheels cross a road seam in Midtown | [Bike Around NYC](#bike-around-nyc) | [In game, `63031de`](#the-seam-in-the-game) |
| 11 | Follow the car low through bends, then try a continuous drive west of Calgary | [Sorpasso](#sorpasso) | Camera in both games, [road in game, `46c829f`](#the-road-to-canmore-in-the-game) |
| 12 | Make the car and street share the same light and sense of scale | [Sorpasso](#sorpasso) and [Bike Around NYC](#bike-around-nyc) | [In game, `c921598`](#the-car-and-the-street) |

The first two can share one repeatable flight. Start on final for Billy Bishop 08 at sunset. Keep the aircraft, starting position, time and camera sequence fixed across runs. Capture the approach in the game so changes in lighting, motion and handling can be compared separately.

## Velia

[Launch clip](https://x.com/zhaolou/status/2134168350721032373) · [Play](https://velia.lucidlakelabs.com/) · [Source and flight guide](https://github.com/lucid-lake/velia)

The clip opens under a low cloud ceiling. Around 18 seconds, the glider skims open water in sunshine. The lake gives a sense of height in both shots. The flight guide describes an especially useful cue outside the clip. A circling eagle marks rising air that the pilot can use to climb. Scenery can teach a player how to fly.

Toronto already has [altitude-dependent weather and clouds](../README.md#flying) and assisted landings. Try a runway windsock and lateral drift driven by the same wind. Start with calm and two opposite steady winds in an optional approach challenge. Keep the ordinary assisted landing available. If the windsock is too small on final, test a nearer cue such as smoke drifting along the waterfront.

**Pass when** reversing the wind reverses both the visible cue and uncorrected drift, calm reproduces the original approach, and a new player can predict the direction of drift before the correction prompt appears. Check from the cockpit on a phone as well as desktop.

### The wind on final

**In game at `62c8b6f`.** Press **B** in a flight. A buoy 200 m in front of runway 08 burns with orange smoke. At the start of the approach the windsock beside the runway is too small to see, so the smoke is the cue and the windsock confirms it later.

![The same moment on final from the cockpit, with the wind from the left and from the right](screenshots/crosswind.jpg)

| What was tested | Result |
| --- | --- |
| The wind turns around | Smoke, windsock, leaves and rain point the other way. Ten seconds without steering put the two aircraft 114 m apart, one on each side |
| Calm air | The practice equals the ordinary approach in every tick of the simulation |
| The cue comes before the answer | The prompt asks for the wind until 900 m before the runway. Only then it names the side and the key |
| Phone, held upright | The smoke stands in the middle of the windscreen above the instruments, for both sides |
| A nose that points into the wind | It lands, then swings onto the line of the runway |

## AERIS

[Launch clip](https://x.com/bardia_safari/status/2133971805522268641) · [Play and controls](https://playaeris.com/)

Around 12 to 18 seconds the camera moves from the aisle to a framed window and then the wing. The window edge and wing give the eye stable references while the horizon moves. A familiar passenger perspective makes the scale of a bank legible.

Toronto already offers Chase, Cockpit, Cinema and Window, with muffled cabin audio, gear sounds and runway rumble. Try an optional passenger replay of the last approach. Use the recorded aircraft motion so the pilot can enjoy the view after landing without steering from a side window.

**Pass when** the wing stays in frame without clipping, gear and touchdown sounds line up with the recorded events, and leaving replay returns to the same parked aircraft state.

### The seat behind the wing

**In game at `a867086`.** Land, stop, and press **J** or choose **Watch the landing**. Below 160 m the game keeps twenty poses a second of each approach, and the exact moment of the touchdown. The film plays them from the seat behind the wing. The gear, the flaps, the spoilers, the shadows and the sounds all follow that one recording.

![The Dash 8 over the harbour with its gear down, and the A220 on the runway with its spoilers up](screenshots/window-seat.jpg)

| What was tested | Result |
| --- | --- |
| The film against the landing it shows | The gear leaves its bay, the gear locks, the wheels touch and the nose wheel follows, each at most one frame, 17 ms, away from the landing itself. Dash 8 in a wide and in an upright window, A220 at Pearson |
| The wing | It stays in the picture from the approach to the stop, on a desktop and on a phone, and nothing of the cabin cuts into it |
| The way back | The parked aircraft and the camera are the same as before in every one of fourteen landings, although the keys for power, gear, reset and a new landing were pressed during the film |
| Length | 38 s for the Dash 8 and 41 s for the A220 |

## Atlas

[Launch clip and feature list](https://x.com/talkaboutdesign/status/2134098704290255011)

The creator describes selecting a simulated plane to discover its destination. That tiny interaction turns background traffic into a reason to explore. Dusk approach lights also make the destination easier to find.

Toronto already simulates flights and optionally shows nearby live aircraft. Start with one scheduled simulated service. Let the player select its marker, see its destination and follow its local arrival from the ground. Label the simulation and show only the playable Toronto leg. Montréal is outside the map.

**Pass when** a player can find out where the aircraft is going, watch it arrive and return to their own view without losing their position. A live aircraft with no known destination must never inherit a fictional route.

### The service from Montréal

**In game at `8e697e4`.** PD2458 comes in over the lake half a minute after the start and then every five minutes. A mark hangs on the aircraft in the sky, and a second one lies on the map. Select either one or press **L** to read where it goes, where it comes from and when it lands. **Watch** leads to the grass beside runway 08, and the simulation waits there.

![The note in HTO Park, and the touchdown in front of the CN Tower](screenshots/arrival.jpg)

| What was tested | Result |
| --- | --- |
| Where does it go? | The note says "PD2458 to Billy Bishop (YTZ)" and "Simulated · from Montréal", with the time to the landing. Between the houses of Queens Quay the aircraft is out of sight. There the mark hides too, and the map still shows the way |
| Watch it arrive | Three views from the first light over the lake to the stop. At the first place, 240 m from the touchdown, the tires are heard 0.7 s after their smoke is seen |
| The way back | Place, heading, car and camera are the same in every run, on foot and in the car, although keys for driving, flying and the map were pressed at the runway. `scene/check-arrival.mjs` repeats this on a desktop and on an upright phone |
| Live aircraft | They have a position and a speed, no mark and no route. A test gives the relay a feed with a destination in it, and none of it reaches the game |
| Between two arrivals | Nothing is in the scene or on the page. One comparison of two times remains in a frame |

## Blender workflow

[Before and after clip](https://x.com/semichenkko/status/2134071807774802021) · [Creator's linked workflow](https://x.com/semichenkko/status/2125607927939551327)

Pause around 11 seconds. The first vending machine reads from across the street. The refined one still reads at arm's length because the cans, buttons and labels survive the close-up. The linked guide recommends measured references and checking individual parts. The comparison alone cannot isolate the effect of prompt wording.

Toronto already has wet streets, lit windows and reconstructed storefronts. Pick one Queen Street storefront. Match a reference photo at eye level, then capture the same facade from across the road, the curb and the doorway. Review proportions, signage, material response and light spilling onto wet pavement separately. Reuse only details that survive in the browser.

**Pass when** the shop is recognizable from across the street, the entrance and handle are clear up close, and reflections meet the facade at ground level. Save matching day and rain captures plus before and after frame times on the same device before repeating the treatment elsewhere.

### The storefront in the game

Sweet Prairie Pies and its neighbours stand on the north side of Queen Street West, near Augusta Avenue. Their walls are flat. The [shader](../deck/facades.js) builds the shelves, the room and the door for each window, so the same treatment reaches every shop of the six cities without a new draw call.

![The same shops by day, in the rain and on a wet night, from across the street, the curb and the door](screenshots/queen-street.jpg)

| What was tested | Result |
| --- | --- |
| From across the street, 16 m away | The name, the colour of the front and the goods tell each shop from the next one |
| At the door | A pull on two arms, a frame that stands out from the glass, a plate against kicks, the street number and the opening hours |
| At ground level | Puddles and the wet road mirror the front from the foot of the wall |
| Light on the pavement | Each lit window adds its own patch to the [map of the street lamps](../deck/lamps.js), in the colour of its room |
| Neighbours | 696 pairs of shops within 30 m had the same name. Now 56 have, and 43 of those are two windows of one house |
| Frame time on one Mac, before and after | On a desktop screen 2.73 and 2.73 ms by day, 2.94 and 2.87 ms at night. On a phone screen 0.95 and 0.95 ms by day, 0.84 and 0.88 ms at night. The noise is ±3 to ±5% |

The [seeds of the shops](../scene/shops.py) keep one name 110 m apart where the streets allow it. The [tests](../scene/facades.test.mjs) hold that rule and the place of every lamp.

## Police Simulator

[Gameplay trailer](https://x.com/ninjago9101/status/2134337956962045967) · Reviewed 2026-12-20

Around 0:32 the trailer shows a district map with assignments. Around 0:54 paramedics carry a stretcher and an ambulance leaves. The edit suggests a useful way to end a job. Let the player see another crew take over and ordinary city life resume.

**The callout: 501 blocked at Queen and John.** The [501 already runs here](../README.md#transit). [City events](../README.md#city-events) clear streetcars, pedestrians and regular traffic from the course, so try this during solo free drive. Offer an optional dispatch pin when a stalled car blocks the tracks. Let the player park, walk over to check on the driver and request a tow. Once the tow clears the rails, the same streetcar rings its bell and pulls away. Give credit for keeping the tracks clear with the player's own vehicle. Leave the stopwatch out.

**Pass when** the player can see the streetcar wait and resume without a scene reset, nearby pedestrians and traffic remain active, and declining or abandoning the call lets a city crew clear the obstruction on its own. Test a second call to catch duplicate vehicles or stuck routes.

### The call in the game

The [story](../deck/tow-service.js) puts one car and one truck into the same [traffic](../deck/traffic-flow.js) that drives there anyway, so other cars queue behind them, streetcars stop for them and the crossings keep working. A call can start at six stops with straight rails, and only where a 501 is on its way. The simulation is unchanged.

| What was tested | Result |
| --- | --- |
| The streetcar waits, and the same one goes on | It stands still to the centimetre until the tow leaves, then rings and passes the place |
| Life around it | People walk by, cars queue and pass, the scene is never built again |
| The player's car on the tracks | The truck waits behind the queue, also when more streetcars arrive, and comes when the car is gone |
| Declined, or ignored for four minutes | A city crew clears the rails without the player |
| A second call | Another stop, one car and one truck, no streetcar and no car stuck a minute later |

From the call for a tow to the bell it takes about 75 seconds. The [tests](../scene/tow-service.test.mjs) run whole calls against the real rails and roads, and the [check](../scene/check-callout.mjs) plays one with the keyboard and leaves another one to the city.

## ChronoRush

[Uncut run on Le Barrage](https://x.com/chronorushfr/status/2134367657181012290) · [Play](https://chronorush.fr/) · Reviewed 2026-12-20

Pause at 0:44. The 42.167-second finish breaks down into six sectors. The screen shows a theoretical best built from the player's fastest sectors and offers an immediate retry. This is a first run, so the comparison column stays blank. A slower run can still teach you something if you took one corner better.

**Find the time on Harbourfront.** Start with the 388 m, four-gate [solo trial](../README.md#solo-events). Keep the [live split](../deck/race.js) against the existing ghost. At the finish, compare each gate-to-gate duration with the player's previous best for that stretch. Name the stretch with the most time to gain and offer a one-action retry. Give credit for a faster sector even when the whole run was slower.

Compute durations by subtracting consecutive crossing times, starting at zero. Save the fastest duration per sector from completed player runs on the same course version. Exclude the starter ghost and abandoned runs. Sum the best durations before rounding. Label the sum as theoretical because one corner's exit speed affects the next. Only an actual full run can set the record or replace the ghost.

`3744218` adds the [sector table](../deck/sector-results.js) to all three solo trials. The [keyboard race](../scene/check-race.mjs) completed Harbourfront in Chromium and verified free drive and the next ghost. The [guide run](../scene/check-line.mjs) checked Retry and a new start. With `COMPARE=1` the same driver completed a second, slower run. The [finish screen](screenshots/harbourfront-sectors.jpg) kept the 20.25-second theoretical best after a 23.00-second finish and identified the first sector as the biggest loss. The [sector test](../scene/sectors.test.mjs) checks the two-run example below. Sector history is local to the event, gate distances, car and weather.

**Pass when** a first finish sets a baseline without invented deltas. For a two-sector test, a 5 + 7 second run followed by 4 + 9 leaves the 12-second record and ghost intact, shows an 11-second theoretical best and highlights the second sector's 2-second loss on the latest attempt. Retry keeps the sector bests.

## Formula Racer

[Original Mindblown post](https://x.com/mindblown_ai/status/2134459280837288244) · [Player's reply](https://x.com/tigbuilds/status/2134462642626466201) · [Play](https://formula.mindblown.ai/) · Reviewed 2026-12-20

The original post was unavailable at review. A screenshot in a direct reply shows the car and a custom image on the Las Vegas Sphere in the same frame. The game's Sphere Art menu lets players describe an image or video, preview it, apply it and restore the original display. The payoff comes when you recognize your own work from the driver's seat.

**Proposed experiment.** Finish the [Eaton Centre solo trial](../README.md#solo-events) and choose a poster design featuring your car colour, the course and your finish time. Preview it on the [curved screen at Yonge and Dundas](../scene/yonge_dundas.py#L71), then drive past it in solo free drive. Start with local templates and swap only the [mall screen artwork](../deck/surfaces.js#L220). Keep the surrounding ads intact. As with [ChronoRush](#chronorush), distinguish a completed run from a theoretical best. Only a time the player actually drove belongs on the poster.

**Pass when** the player can frame the car and the legible poster in one HUD-free shot from the street. Check that the design stays aligned around the curve, cancelling the preview leaves the current artwork alone, and restoring the original works without reloading the city.

### The poster in the game

The results of the Eaton Centre trial offer "Show this run at Yonge and Dundas". The [choice](../deck/poster-panel.js) puts the car in the curb lane of Dundas Street and draws each of three designs on the [real screen](../deck/mall-poster.js), so the preview is the place itself. Every design is a local template with the colour of the car, the course and the time.

![The choice of a design, and the poster with the car from the street](screenshots/eaton-poster.jpg)

| What was tested | Result |
| --- | --- |
| A driven run | The [race check](../scene/check-race.mjs) drives the 2.4 km with the keyboard. The poster shows the time of that run, 1:36.91. The theoretical best stays in the results |
| One picture | H hides the display. The car and the whole poster fit in one picture from the street, on a desktop and on a phone held upright |
| Around the curve | The screen bends in six parts of 4.9 to 5.8 m. Each part gets its true share of the design, so the letters keep their width |
| Cancel | The picture that hung there comes back, also when it was another poster |
| Take it down | One button in the list of races. The picture of the mall returns in the same city, without a reload |

The poster stays in this browser. The other screens of the square are unchanged.

## Formula Racer update

[Mindblown's 70-second clip](https://x.com/mindblown_ai/status/2134706705782943940) · [Play](https://formula.mindblown.ai/) · Reviewed 2026-12-21

Watch the pedals at 36.7 and 37.7 seconds. The Formula car is in gravel with full throttle and no brake, yet the display drops from 224 to 150 km/h. The gap to Cruz grows from 4.38 to 4.84 seconds. Seeing the next car pull away gives the excursion a cost. The wing is already damaged, so the clip cannot tell us how much of that loss came from the gravel.

**What changed in Exact Racing.** At `9fd09b4` the Formula car accelerated from 224 to 239.61 km/h in one second of full throttle on gravel. The GT slowed to 220.26 km/h. Sampling grip and resistance under each tyre now brings the Formula car down to 191.44 km/h and the GT to 182.25 km/h. Asphalt speeds stayed the same. The setup and samples are in [the runoff test](../../exact-racing/docs/gravel-runoff.md).

**How we checked it.** At the 50 m gate both cars lost about 0.09 s with all four tyres off, compared with 0.04 to 0.05 s with two off. Both could drive back from a standstill on either side. Drivers retain steering control and opponents use the same surface rules.

## The car and the street

The part of [Sorpasso](#sorpasso) to watch is the sweep of light over the rear shoulders as the road turns. In [Bike Around NYC](#bike-around-nyc), watch how the nearest shop windows move against the far end of the street. Both give the eye a way to judge distance while moving.

**In game at `c921598`.** Compare the Vector GT on [Bremner Boulevard at 18:00](screenshots/bremner-gt.jpg) with the [same car in Times Square at 16:00](screenshots/midtown-glass.jpg). In Toronto the sky reaches across the rear glass. In Midtown the towers leave a narrow strip of sky down the middle. The [paint and glass](../deck/vehicle-reflections.js) use nearby roof edges and working streetlights. A 512-sample skyline updates every half metre. It approximates the buildings and windows, so the lettering on a passing billboard will not appear in the paint.

**Production cars.** Compare the [current garage](screenshots/garage.jpg) with the earlier Vector GT above. On the 911, follow the reflection from the rear arch over the low engine cover. The [BMW M3](screenshots/bmw-m3.jpg) has a separate trunk and carbon roof. On the [G 63](screenshots/amg-g63.jpg) the windows stay nearly vertical, so more of a building stays visible across the side glass. [Model sources and references](../scene/production/README.md) record how to reproduce the fleet.

**How to check it.** Pick Drive in the garage, hide the controls with H and drag around the car. The [sun shadow](../deck/vehicle-shadow.js) should stay on the same side of the car as the camera moves. Drive into building shade and look for the smaller shadows under the tyres. Switch to night with N and pass a streetlight. The highlight should travel across the paint while the tail lights stay distinct. On Seventh Avenue, use the cockpit view to watch displays slip behind the [shop window frames](../deck/shop-window.js). Check the worn [crosswalk paint](../deck/street-finish.js) against the road texture.

The driving physics, road layout and sound are unchanged. The axle and mountain route ideas below remain separate proposals.

## Bike Around NYC

[Anmol Tukrel's ride](https://x.com/anmoltukrel/status/2135147978532737435) · [Play](https://bikearoundnyc.com/) · [Data and asset credits](https://bikenyc.netlify.app/credits) · [Browser code reviewed](https://bikenyc.netlify.app/code/main-CGLIIyFK.js) · Reviewed 2026-12-21

Watch Chinatown around 0:31. The handlebars and hands stay close, parked cars sweep past and the far end of the street barely shifts. The lanterns cast shadows across the rider's path. Real kerb lines, tree sizes and shop locations give the street a convincing scale even though the shop names are invented.

**Why the ride feels physical.** The handlebar camera follows pedal strokes, leans into turns and responds to the surface under the wheels. The camera vibration setting for stone paving blocks is five times the one for ordinary asphalt. The same surface selects the rolling sound. On paving with joints, the game plays a second thump after 1.08 metres divided by speed in metres per second. At 16 mph the rear wheel follows about 151 ms after the front. The wind mix also changes between ears as you turn.

**Where the frame time goes.** The [world manifest](https://bikenyc.netlify.app/files/world__manifest-e465507085.json) separates 94 area packs from three distant scenery files. The game streams detail, prepares geometry in workers and tries WebGPU with a WebGL 2 fallback. The desktop renderer uses roughly 1.1 million pixels as a starting target for the main scene, subject to scale limits. It adapts resolution to frame timing and can use depth and motion to reposition the last image between full renders in handlebar view. The active settings can vary from ride to ride. The creator's [48 seconds to under 20](https://x.com/anmoltukrel/status/2135147985281712234) refers to startup.

**Try one seam on [Seventh Avenue near West 43rd](../scene/nyc/README.md#street-tour).** We already have [suspension movement](../deck/camera.js#L223) and [road noise that reacts to speed and weather](../deck/audio.js#L290). Put a visible repair seam across one lane. Use the same line for the artwork and wheel contacts. Each axle crossing should produce a small sound and a damped response through the driver's seat. Keep the horizon readable and respect reduced motion. Compare the same drive with the cues off and on.

**Pass when** crossing straight at 20 km/h gives twice the gap between axle contacts as at 40 km/h, consistent with the car's wheelbase. Stopping astride the seam must delay the second sound until the rear wheels cross. Missing the seam must produce neither cue. Check timing with the HUD hidden and compare 95th-percentile frame times on the same machine.

### The seam in the game

One [description of the ground](../deck/street-surface.js) answers for the shader, the wheels, the loudspeaker and the shoes, so the line that the player sees is the line that the wheels meet. Each wheel [follows the road by itself](../deck/ride.js) and [knocks from its own corner](../deck/wheel-audio.js). The simulation is unchanged.

The [check](../scene/check-seam.mjs) drives with the keyboard and measures the sounds on the clock of the loudspeaker.

| Drive | Seventh Avenue, New York | John Street over the 501, Toronto |
| --- | --- | --- |
| 20 km/h, front to rear knock | 441 ms, 442 ms from the wheelbase | 441 ms, 441 ms from the wheelbase |
| 40 km/h, front to rear knock | 221 ms, 221 ms from the wheelbase | 221 ms, 221 ms from the wheelbase |
| Driver's eye, before and after the edge at 40 km/h | 0.0 and 3.5 mm | 0.6 and 9.3 mm |
| Stopped astride for 2.5 s | silent, then the rear knock | silent, then the rear knock |
| Passing beside a cover or a grate | no knock, 0.00 mm | no knock, 0.00 mm |

## Sorpasso

[Launch clip](https://x.com/aryagm01/status/2135087909267197980) · [Play](https://sorpasso.club/) · [Creator's terrain diagram](https://x.com/aryagm01/status/2135087918150508978) · Reviewed 2026-12-21

By 0:10 the clip has switched from [generated roads](https://x.com/aryagm01/status/2135087914111406152) to a drive from Phoenix to Las Vegas. On these city-to-city trips, a mapped route and elevation samples determine where the road bends and climbs. The game smooths the grade, cuts the road into the hillside and prepares vegetation and rocks ahead of the car. [Climate and density guide the choice of scenery](https://x.com/aryagm01/status/2135126481923702855). A driver can follow a familiar valley even when individual buildings are invented.

**Framing in both games.** At about 12.5 seconds the Porsche spans roughly 26-28% of the frame and its wheels sit near 90% of the frame height. The [camera](../deck/chase.js) keeps that framing on straights. As you turn, the car rotates first and the camera follows its heading with a level horizon. A portrait screen or reduced motion shortens the delay. Test with the Touring on Bremner and the GT3 at Spa. After a quick turn, release the steering and watch a building or grandstand. It should settle without sliding back across the screen. Drive off the marked line to check that steering and camera still follow the car.

**What makes a climb convincing?** A [player driving near Ouray](https://x.com/pa_mckay/status/2135165043784483228) recognized the mountains but said the switchbacks felt flat. After [Arya adjusted the terrain](https://x.com/aryagm01/status/2135193507954294935), [the same player](https://x.com/pa_mckay/status/2135205189581930546) recognized the first switchback by how the town came into view below the road. Test what a driver can see from a moving car as well as the silhouette of the peaks.

**Try the first 10 km beyond Calgary's western edge.** The [Trans-Canada start near Springbank](../scene/calgary/region/README-sources.md) sits about 6.5 km east of the playable boundary. The [mountain scenery](../scene/calgary/region/terrain-sources.md) reaches 180 km west of downtown. Extend Highway 1 toward Canmore using a strip of mapped road and terrain. Keep the bends, crests and crossings tied to the map. Generate roadside detail from stable locations so it stays put on the return trip. Reuse the [regional road renderer](../scene/editions/world/roads.js#L431) to build nearby sections and release distant ones.

**Pass when** a driver can cross the old boundary in both directions without a loading screen, a jump in road height or a shift in the skyline. Pick one crest with a known view beyond it. Check from the cockpit that the road below comes into view at the right point and disappears on the return. Repeat the drive and verify that roadside objects stay put and resident memory levels off.

### The road to Canmore in the game

Highway 1 runs on behind the old edge for 77 km to Canmore, and for 36 km more past both exits of Banff. The [country behind the edge](../scene/calgary/region/README-sources.md#the-highway-to-canmore-and-banff) is cut into [ten strips](../scene/editions/world/strips.js), and a strip loads when a player comes within 14 km. The bends, the crossings, the barriers and the places on the signs are mapped. The road follows the same [survey of heights](../scene/calgary/region/terrain-sources.md) as the mountains in front of it.

One [check](../scene/calgary/check-canmore.mjs) holds the right lane over the old edge in both directions and compares the outline of the land every 10 m. It then stops 18 times on the way to Banff and 18 times on the way back, for two laps. [Another one](../scene/calgary/check-valley.mjs) uses the valley with a flight, a route, the atlas and a time trial, on a desktop and on a phone.

| What was tested | Result |
| --- | --- |
| Loading screen or step in the road at the old edge | none, 0.000 m in both directions |
| Skyline over the 10 m at the edge | moves by up to 0.02 degrees, and by up to 0.04 degrees in the 90 m on each side |
| Crest 12.7 km behind the edge: the road 1 km ahead comes into view | 10 m before the top, 20 m behind it in the survey |
| The same crest on the way back | 90 m behind the top, 40 m in the survey |
| Crest 1.2 km behind the edge, west and east | 840 m and 220 m behind the top, 860 m and 210 m in the survey |
| Scott Lake Hill, west and east | 680 m and 770 m behind the top, 680 m and 840 m in the survey |
| Highway against the survey | 0.4 m lower on average, 95 of 100 points within 3.3 m |
| Things beside the road on the second lap | all 1,896 that a driver sees stand where they stood |
| Memory of the scripts, at most in each lap | 96 MB and 100 MB |
| Longest work for one frame at 110 km/h | 6.4 ms at the edge and 5.3 ms where the next strips arrive, on a phone 7.8 ms and 5.3 ms |
| Far mountains against their finest tiles | up to 0.05 degrees too low on a desktop, up to 0.34 degrees on a phone |
| Route from Lac des Arcs to Calgary Tower | 87 km, found in 0.2 s |

## Dynamic racing line

[F1 dynamic racing line](https://www.ea.com/games/f1/f1-25/accessibility) · [Gran Turismo braking aids](https://www.gran-turismo.com/us/gt7/apex/how_to_get_started/using_driver_assistance/02) · [Interactive braking example](racing-line.html) · Reviewed 2026-12-20

Compare EA's [flat](https://media.contentapi.ea.com/content/dam/eacom/ea-accessibility/f1-25/common/drl-2d.png) and [3D](https://media.contentapi.ea.com/content/dam/eacom/ea-accessibility/f1-25/common/drl-3d.png) views, then look at [this corner from the driver's seat](https://imagenes.hobbyconsolas.com/files/image_1920_1080/uploads/imagenes/2025/05/27/690481eaa87ba.jpeg). You can see the road between the markers. Each one tilts independently. Keep its rear edge on the road and rotate the leading edge up as braking demand increases. Red stands steeply, yellow tilts gently and green lies flat. Leave clear gaps in both cockpit and chase views. Let players choose corners only, the whole course or off. The driver operates both pedals.

The example freezes a fictional turn 30 m ahead and uses [paved braking and traction](../logic/src/physics.rs#L359) with the [four garage tunes](../logic/src/powertrain.rs#L20) at `b4e9754`. Select Overview for a side view of the first six markers. Each one estimates the fraction of full braking needed if the driver holds the selected speed until reaching it. Divide full braking distance by the remaining distance to turn-in. Lowering the speed changes the angle even if the position stays fixed. The 60 km/h target, 0 to 52 degree range and exit cues are illustrative. Solo trials now use the [live guide](../deck/racing-guide.js). Navigation outside the trials retains the existing arrows.

**How to choose the line.** A deterministic solver can minimize elapsed time without a trained model. Use measured track edges, kerbs, elevation and grip where available. A real driver's lap can suggest a path or expose a mismatch in the simulation. Test that path against alternatives in the game with the same car, setup and conditions. A fictional circuit can use the same process with authored geometry and simulated runs alone.

### In-game results

`f438c38` added the [planner](../deck/racing-line.js) and [independent panels for solo trials](screenshots/harbourfront-line.jpg). Press R, select Full or Corners and drive Harbourfront. In Chromium the [keyboard driver](../scene/check-line.mjs) cleared all four gates in 20.25 to 20.33 seconds across repeated runs with no contact in the default GT. The [tests](../scene/racing-line.test.mjs) check car, grip, speed and marker response. A clean replay demonstrates a driveable path. It does not establish a global optimum, a gain over an equally fast centreline driver or mobile frame pacing.

### Validation plan

Use the two turns on the [Harbourfront solo trial](../README.md#solo-events). Start with the 911 GT3 Touring and G 63 in dry conditions and rain. Keep the same car physics across maps. A future open-wheel class can add speed-dependent downforce while a heavier GT class emphasizes weight transfer and traction on exit.

1. **Plan the whole run.** Start with the [rivals' route samples and backward braking pass](../deck/rival-drivers.js#L94). Try paths within the road edges that clear obstacles and pass every gate. Work back from each bend for braking and forward for acceleration. Score complete runs using the player's steering, power, grip and braking limits. A slower first turn can win time all the way down Rees. [TUM's trajectory planner](https://github.com/TUMFTM/global_racetrajectory_optimization) explains why minimizing curvature and minimizing time differ.
2. **Adapt the next corner.** Cache the fastest validated run by course version, car setup, surface and physics version. In the browser, project the driver's current speed and heading along the next section. Update the cue as they brake, run wide or encounter another car. Suppress a blocked path. Use the same plan for the cockpit and chase views.
3. **Check the advice.** Replay steering and pedal inputs in the actual simulation and compare clean times with the existing route. Start with [the browser race check](../scene/check-race.mjs#L64). Record inputs and grip alongside timing because the [current ghost](../deck/sprint.js) only preserves poses and splits.

**Pass when** a test driver following the guide clears both turns and every gate without contact, beats the centreline baseline across repeated clean runs, and gets earlier braking advice at the same approach speed when grip drops. Enter slowly and verify that the red cue disappears. Check the guide with a deliberately wide entry and a blocked apex before trying Garden Circuit with rivals. Compare frame times with the guide on and off on the same phone.
