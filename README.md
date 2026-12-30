<a name="gta-the-6ix"></a>
<p align="center">
  <a href="https://opencitystreets.com/"><img src="hosting/ocs/public/media/planet.webp" width="120" alt="Open City Streets globe"></a>
</p>
<h1 align="center">Open City Streets</h1>
<p align="center">An open-source browser game where you can drive, race and fly through real cities.</p>
<p align="center">
  <strong><a href="https://opencitystreets.com/">Play&nbsp;now</a></strong> ·
  <a href="https://playthe6ix.com/media/trailer.mp4">Watch&nbsp;the&nbsp;28-second&nbsp;trailer</a> ·
  <a href="#race-a-grand-prix-circuit">Race&nbsp;a&nbsp;circuit</a> ·
  <a href="#improve-the-websites">Improve&nbsp;the&nbsp;websites</a> ·
  <a href="CONTRIBUTING.md#build-your-own-city">Build&nbsp;your&nbsp;own&nbsp;city</a> ·
  <a href="#run-a-local-game">Run&nbsp;the&nbsp;game&nbsp;locally</a>
</p>

## Pick a city

Play solo in any of the six cities without an account. Sign in to save progress in this browser or meet friends online in [The 6ix](https://playthe6ix.com/), the Toronto edition. Select a screenshot to open that city.

<table>
  <tr>
    <td valign="top" width="50%"><a href="https://opencitystreets.com/toronto"><img src="launch/public/media/flight.webp" alt="A jet banking past the CN Tower at dusk in the Toronto trailer"><br><strong>Toronto</strong></a> · Fly past the CN Tower</td>
    <td valign="top" width="50%"><a href="https://opencitystreets.com/calgary"><img src="docs/screenshots/calgary.webp" alt="A red coupe on the Trans-Canada Highway with the Rockies in the distance"><br><strong>Calgary</strong></a> · Head west toward the Rockies</td>
  </tr>
  <tr>
    <td valign="top"><a href="https://opencitystreets.com/new-york"><img src="docs/screenshots/new-york.jpg" alt="The neon billboards of Times Square from the driver's seat"><br><strong>New York</strong></a> · Cruise Times Square at night</td>
    <td valign="top"><a href="https://opencitystreets.com/beirut"><img src="docs/screenshots/beirut.jpg" alt="A passenger jet over the Mediterranean on approach to Beirut"><br><strong>Beirut</strong></a> · Fly along the Corniche</td>
  </tr>
  <tr>
    <td valign="top"><a href="https://opencitystreets.com/san-francisco"><img src="docs/screenshots/san-francisco.jpg" alt="The Golden Gate Bridge seen through the windshield"><br><strong>San Francisco</strong></a> · Cross the Golden Gate Bridge</td>
    <td valign="top"><a href="https://opencitystreets.com/dubai"><img src="docs/screenshots/dubai.jpg" alt="Street view of the Burj Khalifa between downtown towers"><br><strong>Dubai</strong></a> · Drive toward the Burj Khalifa</td>
  </tr>
</table>

## Race a Grand Prix circuit

[![The Formula car at the foot of Eau Rouge in Exact Racing, with three rivals ahead](docs/screenshots/racing.webp)](https://race.opencitystreets.com/?track=spa)

[Exact Racing](https://race.opencitystreets.com/) is the racing game next to these cities. Drive the same Porsche 911 GT3, BMW M3 and Mercedes-AMG G 63, or an open-wheel Formula car, against three rivals. There are twelve circuits: [Spa](https://race.opencitystreets.com/?track=spa), [Monaco](https://race.opencitystreets.com/?track=monaco), [Las Vegas](https://race.opencitystreets.com/?track=vegas) at night, [Silverstone](https://race.opencitystreets.com/?track=silverstone), [Suzuka](https://race.opencitystreets.com/?track=suzuka), [Interlagos](https://race.opencitystreets.com/?track=interlagos), [Austin](https://race.opencitystreets.com/?track=austin), [Montreal](https://race.opencitystreets.com/?track=montreal), [Monza](https://race.opencitystreets.com/?track=monza), [Miami](https://race.opencitystreets.com/?track=miami), the [Red Bull Ring](https://race.opencitystreets.com/?track=spielberg) and [Costa Aurelia](https://race.opencitystreets.com/?track=aurelia).

You can race as a guest, or with your driver account from the cities. A private room takes up to four drivers. The game is open source too: see [its repository](https://github.com/rami-maalouf/exact-racing) for the controls, the circuits and the code.

## Improve the websites

Both websites live in this repository. You can work on the design, copy or 3D globe without building the game or signing in to Cloudflare. Both previews use [Bun](https://bun.sh/). The city hub also needs [Node.js](https://nodejs.org/) 22.19 or newer for Wrangler.

| Website | Source | Local preview |
| --- | --- | --- |
| [Open City Streets](https://opencitystreets.com/) | [Homepage and city picker](hosting/ocs/public/), [globe and landmarks](hosting/ocs/world/) | [Run the hub](hosting/ocs/README.md#run-locally) |
| [Play the 6ix](https://playthe6ix.com/) | [Toronto cover, map and trailer player](launch/public/) | [Run Toronto’s site](launch/README.md#run-locally) |

Try [editing the city picker heading](hosting/ocs/README.md#try-a-first-change) or [changing the Union Station button](launch/README.md#try-a-first-change). The [website contribution guide](CONTRIBUTING.md#improve-the-websites) explains how to check your work and share it.

## Build your own city

See the [design reference log](docs/design-references.md) for clips, lessons and proposed experiments for Open City Streets.

What’s the first drive you’d take a friend on in your hometown? Start with one intersection, a route to a landmark and a detail only a local would notice. The [city contribution guide](CONTRIBUTING.md#build-your-own-city) shows how to propose a city, find the right map files and make your first change to the Calgary skyline.

[Request a city](https://opencitystreets.com/#request) · [Support the project](https://github.com/sponsors/rami-maalouf?frequency=one-time) · [MIT license](LICENSE) · [Data and asset credits](NOTICES.md)

## Run a local game

Start with Toronto, then try the [other five cities](#new-york-beirut-dubai-san-francisco-and-calgary). Local solo play runs without a sign-in, a Cloudflare account or a map API key. Use a browser with WebGPU, WebGL 2 and hardware acceleration enabled.

Install Git, [Bun](https://bun.sh/) and Rust via [rustup](https://rustup.rs/). Follow the [Exact prerequisites](https://github.com/expo/exact/tree/e1d19108811792027266e7184f8c1d5321cf5aea#quick-start) for your platform. Use the revision below or a compatible newer checkout that includes the [fix for hiding a browser tab](https://github.com/expo/exact/commit/9379790956720025b4fce978691a28177a3ed494). Older builds can stop advancing the game when you switch tabs.

```sh
git clone https://github.com/rami-maalouf/open-city-streets.git
git clone https://github.com/expo/exact.git expo-exact
cd expo-exact
git checkout --detach e1d19108811792027266e7184f8c1d5321cf5aea
bun scripts/exact.mjs setup
cd ../open-city-streets
export EXACT="$PWD/../expo-exact"
bun install --cwd scene --frozen-lockfile
bun exact.mjs web --port 8765
```

Open [the local game](http://127.0.0.1:8765/). To try Toronto’s **Play now** button with this game, run `bun launch/serve.mjs` from the repository root in a second terminal and open [the Toronto homepage](http://127.0.0.1:8790/). See the [hosting guide](hosting/README.md) for sign-in, multiplayer and local phone pairing.

For a separate deployment, configure your own domain, database, email and credentials in [the hosting project](hosting/). Replace the Observe project ID in [app.json](app.json) with your own or remove the Observe launch and module settings. Keep secrets out of Git.

## License

The [MIT License](LICENSE) covers the original software and documentation, including commercial reuse. Include the copyright and license notice with copies or substantial portions. [Notices and credits](NOTICES.md) describe the separate terms for third-party code, maps, models, fonts, media and branding.

## Explore Toronto

Start beside Rogers Centre on Bremner Boulevard. Follow the teal route along Bremner, Lower Simcoe, Front and Yonge to the Eaton Centre entrance by Dundas. Look up at the pedestrian bridge where it crosses Queen, or get out at the mall and walk around the square. For the waterfront, turn right on Rees Street and right again under the Gardiner onto Queens Quay West.

For a first flight, press **F** or click **Fly** for a Porter Dash 8-400 at Billy Bishop. Press **P** or select **YYZ** for an Air Canada A220-300 at Pearson. Hold **W** through liftoff, then release it. Press **C** for the cockpit or **T** for a terminal panorama while stopped. Starting the takeoff roll brings the camera back to the plane.

The playable web district covers 39.7 km² of central Toronto, from the waterfront north to Eglinton Avenue. Drive up Yonge Street through Yorkville, Rosedale and Davisville, or take Spadina Road past Casa Loma to Forest Hill. Press **M** and choose a gold landmark label for directions to Kensington, U of T, Queen’s Park, the ROM, St. Lawrence Market or the Distillery District. The map contains 32,510 mapped building shapes, 265 parks and 808 street names across 461 km of roads, counting each side of a divided road separately. The roads and footprints come from local map extracts. The skyline, glass atrium, storefronts, props and road widths are artistic reconstructions. Four Queen Street blocks marked for construction use their open alignment in the game. You can drive above Lake Shore on the Gardiner, park under Bremner and take a lift to the roof.

### Existing SSD launcher

On SSK SSD, open the exact folder and double-click **Play Toronto Drive.command**. This mounts the workspace and opens the game in your browser. Use a browser with WebGPU, WebGL 2 and hardware acceleration enabled. Press Control-C in the server Terminal before ejecting Exact, then eject SSK SSD.

For development, mount the workspace with **Open Exact.command** and use the SSD environment in each new shell. Stop the play server before starting the development server on the same port.

```sh
source /Volumes/Exact/env.sh
cd /Volumes/Exact/projects/toronto-drive
export EXACT="$EXACT2" UV_CACHE_DIR="$EXACT_ROOT/cache/uv"
bun exact.mjs web --port 8765
```

Run `bun exact.mjs web-build` from the same environment after making changes to refresh the packaged game used by the Finder launcher. The game source, Rust targets and local web builds live on the SSD. The original Mac project path is a link to this folder.

### New York, Beirut, Dubai, San Francisco and Calgary

Run `./play-new-york` for [Midtown Drive](http://127.0.0.1:8775/). The first launch builds a separate Exact web app on the SSD. Subsequent launches use that build. Toronto can stay open on port 8765. See the [Midtown map and build notes](scene/nyc/README.md).

You start on Seventh Avenue facing Times Square. Hold **W** to drive through the plaza district or follow the teal route to the Empire State Building. Press **M** to choose a race, a job or a landmark and **E** to get out and walk. Click the clock for time and weather. Press **O** for the regional atlas. Try routing to Brooklyn, starting a time trial or flying over the Hudson. **B** opens nearby train departures. For a flight from JFK, LaGuardia or Newark, select the airport in the atlas.

Run `./play-city beirut` for [Beirut Drive](http://127.0.0.1:8785/), `./play-city dubai` for [Dubai Drive](http://127.0.0.1:8795/) or `./play-city sf` for [San Francisco Drive](http://127.0.0.1:8805/).

Run `./play-city calgary` for [Calgary Drive](http://127.0.0.1:8815/). Start on Centre Street facing Calgary Tower. To see the mountains, press **O**, select **Rockies · Trans-Canada Highway** and choose **Drive here** or **Fly over**. Both face west. Stay on the highway and it takes you over Scott Lake Hill and through the Bow valley to Canmore and Banff. **Banff** starts on Banff Avenue below Cascade Mountain. Press **F** for a WestJet departure on runway 29 at Calgary International.

The five [regional editions](scene/editions/README.md) share the atlas, transit and airport controls. The controls below describe Toronto.

All six games use the same map controls. Use the crosshair to find your position and the four corners to fit the map. The pin marks the proposed arrival on a road, which can be a few metres from your click. You can dismiss it without moving. Zoom in before picking a lane, especially where the Gardiner crosses local streets. For a wider view, fit the region to the map and tap a place name to zoom in.

### Greater Toronto, Hamilton and Waterloo

Press **M** or tap the minimap anywhere you drive. Zoom out from your street to see the whole GTA, Hamilton and Waterloo. Press **Shift+M** or use the four corners to fit the entire region in one step. Choose **McMaster** for Sterling Street in Hamilton, **Waterloo** for Ring Road at the University of Waterloo or **Toronto** to return to the CN Tower. **Route** draws directions from your current street. **Drive here** starts you in a lane at the destination. Get out with **E** to walk through University Hall or visit Dana Porter Library. The destination list also includes the two city centres, Ron Joyce Stadium and the Student Life Centre.

You can keep driving beyond downtown. The [regional streets](scene/gta/README.md) load in the background when you first open the map or approach the edge of the district. Roads connect the GTA from Oshawa through Toronto to Burlington, Hamilton and Kitchener-Waterloo. The campuses have their own paths and building outlines. Surrounding towns use simplified buildings.

## Controls

In every city, tap the mint grid at the top left or press `/` while driving or walking. The menu pauses local play and shows your current street. Use the arrow keys to move between actions, Enter to select and Escape to return to the road. Other online drivers keep playing.

On small screens, open Menu for actions such as getting out, changing the camera or connecting a controller. To start over, open Pause, choose Restart drive or Reset flight, then confirm.

| Control | What it does |
| --- | --- |
| Esc / Shift+P / pause button | Pause or resume. Esc first closes an active panel or recenters a free camera. Shift+P pauses directly. Online, you disappear from the road while other players continue. Exit to main menu returns to the game's website. |
| W / S or up / down | Accelerate or brake. Keep holding the opposite direction to reverse. |
| A / D or left / right | Steer. You control the car through curves and intersections. |
| Space | Hold the handbrake. Steer while braking to slide. |
| E | Get out below about 5 km/h. Get back in within 3.5 m of your car. |
| F or Fly | Switch from driving or walking to Billy Bishop. F or Street brings you back. |
| U / Shift+U | Launch a jet ski / take the helm of the Island ferry. Press U on the water to return to the street. |
| W / S and A / D on foot | Walk forward or backward and turn. The gold dot marks the parked car. |
| Shift or Space on foot | Hold while moving forward to run. Release to walk. |
| Q on foot | Say hello to the pedestrian marked by the prompt. |
| V or Garage | When stopped in free drive, choose a car, change its paint or repair damage. |
| I | Switch between the driver's seat and chase view. |
| O or the radio dial | Open the tuner, see who is playing, skip the song, switch the radio off or adjust music and effects separately. |
| [ / ] | Previous or next station while driving. These keys still control simulation speed in flight. |
| Z or Horn in the tuner | Sound the car horn. |
| Microphone button, then . | Online, talk to players within 90 m where nearby voice is available. The button turns voice on. After that, tap the key to open or close your microphone, or hold it while you speak. |
| G / Shift+G | In street mode, jump to the eastbound or westbound Gardiner approach. |
| J | Enter the place shown nearby, ride the lift, take the ferry or go up the CN Tower. Escape returns to the street, and on the tower J does. |
| L or the mark on the plane | See where the plane over the harbour is going. Press L again to watch it land, C for another view and L or Esc to return to the street. |
| C | Cycle through driving cameras. On foot, switch between following your character and looking through their eyes. |
| Hold Q | Look behind the car in a driving camera. Release to return. |
| T | Look at the CN Tower or return to your driving camera. |
| Drag | Look horizontally and vertically. Escape or double-click to recenter. |
| B or Transit | Watch streetcars or ride Line 1. C changes the camera or boards a train. Esc or Street returns to the street. |
| N or the clock | N jumps to the next of dawn, day, sunset and night. The clock lets you set any minute, cycle through a day or follow Toronto time. Open the clock for weather and live aircraft. |
| M or tap the minimap | Drag to pan. Use the wheel, pinch or + / - to zoom. Pick a numbered event or a road. Choose **Route** for directions or **Teleport** to put your car at the pin. Escape clears the pin, then closes the map. |
| Shift+M or fit map | Zoom out to the entire region on the same map. Choose a destination or drop a road pin, then route, start a time trial or drive there. |
| Races | Open City events, choose a solo time trial, play Street scramble or return to free drive. R opens this menu outside races and time trials. |
| R during a race or time trial | Return to the last gate you passed, facing forward. Before the first gate you return to the start. The clock keeps running. |
| Shift+R | Restart the same race or time trial from the beginning with the same difficulty. |
| Restart | Reset the car, parked vehicles and street furniture, then return to Bremner in chase view. |

On a touchscreen, drag the drive stick up or down for speed and sideways for steering. Hold **Brake** to slow down on all four wheels and stay stopped, even if your other thumb is still pushing forward. Hold **Slide** to lock the rear wheels with the handbrake. After getting out, the stick controls walking. Tap the radio dial between those controls to change the music.

### Exploring on foot

Stop the car and press **E**, or tap **Menu** and **Get out**. The camera follows your character. Drag to look around or press **C** for a first-person view. On touchscreens, drag the **Walk** stick forward and hold **Run** with your other thumb.

Walk up to someone on the sidewalk and face them. Tap **Say hello** above their head or press **Q**. They'll turn, wave and reply before continuing on their way. In Toronto, keep **Effects** on to hear them speak. The captions stay on when you mute the game. You can move away at any time. On a gamepad, hold **A** to run and use **X** when the greeting appears.

To get back in, follow the gold dot on the map to your car and press **E** or choose **Get in**. Taking a flight or watercraft trip while on foot also preserves your parked car.

### The 6ix FM

Start driving or tap the speaker to enable sound. The speaker mutes everything. The power button inside the tuner turns off just the music. The browser remembers your mix, station and song. Music pauses when you leave your car, fly or ride transit, then resumes when you return. Pausing the game or leaving the tab silences both music and effects.

| Station | Style | Songs |
| --- | --- | --- |
| 88.6 Ravine | Ambient | Water Fountain and Big Tree Blue Light by Natural Empath |
| 94.8 Night Bus | Pop and R&B | Watch and Learn and The Struggle by Mise Darling |
| 102.6 Queen West | Alternative rock | Keep It Down and Washout Dreamer by Untimely Dosage |

These are recordings by Toronto artists who released them under Creative Commons licenses. The tuner names the song and artist, and links to the song's page and its license. New York, Beirut, Dubai, San Francisco and Calgary each have a radio of their own. Where a city had few openly licensed songs, artists from the wider region fill the dial, and the tuner shows where each artist is from. The [music credits](NOTICES.md#car-radio) list every song.

The game streams one song at a time. [The catalog](deck/radio-dial.js) holds the stations of all cities, and each build ships only its own songs. Toronto's files are in `deck/radio/` and the others in `scene/<city>/radio/`. To change a song, edit the catalog and run `bun scene/music/songs.mjs` with FFmpeg and yt-dlp installed, then update the credits.

**Hits** plays well-known songs by artists from the city or its region. Toronto opens with Drake's "Know Yourself" and Kardinal Offishall's "The Anthem". Some tracks have explicit lyrics. The game holds no copy of them. They play as official videos in YouTube's own player, on a screen beside the road. The game contacts YouTube only after you choose this station. The video stops when you leave the car, pause, switch tabs or cover the screen. On a phone it also waits while the tuner is open. If YouTube is blocked or offline, the radio returns to your last station.

**My music** plays audio files from your own device. They are not uploaded, and you choose them again on each visit.

For a quieter ride, switch off the radio and leave **Effects** on. You'll hear Toronto street recordings underneath the simulated traffic. Step outside for the full sound of the sidewalk, then press **N** to hear the city settle down at night. Nearby pedestrians influence where you hear voices and footsteps. The driver's seat muffles the street through the windows.

### Gamepad and phone

Pair a standard gamepad with your Mac, focus the game and press a button. The controller icon lights up. Open **Controllers** or press **K** for the button guide. The left stick steers, walks or banks. Pull back to climb. The right stick looks around. RT and LT (R2 and L2) operate the pedals or change engine power. Press B (Circle) to fly, Y (Triangle) to return to the street, and RB (R1) to cycle cameras. In menus the D-pad moves, A selects and B goes back.

Start Toronto with **Play Toronto Drive.command** or `./play`. The New York, Beirut and Dubai launchers also start the same phone service. On the Mac, press **K** and choose **Connect phone**. Leave that panel open until the phone connects. On the same trusted Wi-Fi network, scan the QR code or open the address shown on the Mac and enter the six digits. Use the displayed Wi-Fi address on the phone. Typing `localhost` on a phone points back to the phone itself.

You can bookmark the phone page and open it before pressing **K**. The invitation expires in two minutes. If it expires, choose **New code** on the Mac and enter the fresh digits on the same phone page. Opening another pairing window moves an unused invitation to that window and invalidates the old code. A connected phone stays with its game until disconnected. If the Mac cannot reach the service, reopen the city launcher and choose **Try again**. Keep the launcher's terminal open while playing.

Leave the game focused on the Mac. Rotate the phone sideways for two-thumb controls. Drag the centre gauge to look around, or tap **Map** to replace it with live navigation. The sliders button opens airport selection, events and other controls. Press **H** or click the right stick to hide or restore the Mac HUD. Escape also restores it.

The launcher runs the pairing service separately from the game. During development, run `bun install --cwd scene --frozen-lockfile` once, then `bun scene/phone-relay.mjs` alongside the web game on port 8765. The Mac endpoint stays on loopback port 8768. The service hosts the controller page on one private network interface on port 8767 while running. Anyone who can reach that address can load the page. Pairing requires a live invitation and its QR token or six-digit code. Closing an unused invitation, disconnecting or closing the game ends that session. If the Mac changes networks, open **Connect phone** again and use the updated address. If the wrong adapter is selected, set `PHONE_IP` to the Mac's Wi-Fi IPv4 address before launch.

Choose **Touch** or **Tilt** at the top left of the phone controller. With Touch, drag the wheel left or right to steer. For motion controls, hold the phone steady at a comfortable angle, tap **Tilt** and allow motion access when asked. That angle becomes your centre. Tap **Touch** or drag the wheel or flight stick to switch back.

Touch works over local HTTP. Use a trusted network because HTTP traffic is unencrypted. For tilt controls, use HTTPS with a certificate the phone trusts. Provide `PHONE_TLS_CERT` and `PHONE_TLS_KEY` file paths in the launch environment and set `PHONE_HOST` if the certificate uses a local DNS name.

## Exploring Toronto

Select **Change** beside **Start at** to preview nine starting points. Choose a location, then **Play solo** or **Play online**. The default starts behind the car on Bremner Boulevard by the CN Tower. To see the tower, press **T** or use **Menu**. The [skyline opening](http://127.0.0.1:8765/?view=skyline) switches to the chase view when you move. The other street starts are Yonge & Dundas, Nathan Phillips Square, Harbourfront, the Distillery District, Union Station, Kensington Market, U of T and TMU. Shared links to a flight, subway or walking spot keep that start unless you choose another.

Press **M** or tap the minimap, then choose **Places**. Use **Set GPS** to drive the route or **Drive here** to start nearby. **On foot** puts you at a viewpoint and leaves the car on the nearest selected street. Choose **Drive here** at the same place to get back in the car.

For the Financial District skyline, choose **Brookfield Place** to see both towers from Bay Street. Try **Royal Bank Plaza** at sunset, or look up from Yonge Street at the V in **Scotia Plaza**. **First Canadian Place**, **Toronto-Dominion Centre** and **Commerce Court West** each have a street view too. Zoom in to tap a tower on the map. Its pin marks the building and the route ends on a nearby street with a view of it. Start driving to return to the chase camera.

Visit [Front Campus](https://playthe6ix.com/play/?start=uoft), [TMU’s Student Learning Centre](https://playthe6ix.com/play/?start=tmu), [Lake Devo and Kerr Hall](https://playthe6ix.com/play/?start=lake-devo), [Queen’s Park](https://playthe6ix.com/play/?start=queens-park), [Allan Gardens](https://playthe6ix.com/play/?start=allan-gardens), [Berczy Park](https://playthe6ix.com/play/?start=berczy), [Harbourfront Centre](https://playthe6ix.com/play/?start=harbourfront) and [HTO Park](https://playthe6ix.com/play/?start=hto). These are modelled exteriors. Campus paths and gardens are approximations.

From the Bremner start, press **J** to drive into P1. Stop near the lifts, use **E** to get out, then press **J** for the lobby and **J** again for the sky terrace. You can also enter the lobby on foot from Bremner. Go back down and choose **P1** to find your car where you parked it. These are original interiors with separate entrances and level transitions.

At Bay and Queens Quay, get out by the ferry terminal and press **J** for Centre Island. Walk to skip the crossing, or stay aboard for the skyline view. The walkable section covers the landing and a 130 by 76 metre stretch of promenade. **Return ferry** takes you back to the quay.

### Steering across Toronto Harbour

Open **Menu** in free drive or on foot. **Jet ski** starts off Centre Island facing the skyline. **Island ferry** puts you in command of the William Inglis at Jack Layton Ferry Terminal. Follow the green arrow to the orange dot on the chart, or explore the Inner Harbour between the yellow buoys.

Use **W/S** for power and reverse, **A/D** to steer and **Space** to stop. On touchscreens, drag **Steer** up or down for power and sideways to turn. Turn on **Cruise** with **R** to hold power while you steer. Reverse or stop to cancel it. The ferry takes more room to turn and slows on approach. **C** cycles through chase, helm and side views. **X** resets at the departure dock.

At the dock, choose **Sail back** for the return leg. At Centre Island you can also **Step ashore** to walk the promenade if you launched from street level. **Street** or **U** brings you back to your original car or walking position anytime on the water. On a gamepad, use Menu for cruise, X to sail back, Y to disembark and B to return to the street.

### Walking around the CN Tower

Open **Menu** and choose **Tower walk**, or stop near the foot of the tower and press **J**. A link with `?view=tower` goes straight up. The ride takes about three seconds, and the next visits skip most of it. You stand on a steel grate on the outside of the pod, 356 metres above the street, on a rope that hangs from a rail. The city below is the one you drive through, with its traffic, its weather and its clock.

A link can also open a landmark of Sidon or Zahlé without a login: [opencitystreets.com/beirut/kassir-sweets](https://opencitystreets.com/beirut/kassir-sweets) begins a solo drive in Sidon. Write the name from the atlas in small letters with hyphens.

**A/D** walk around the tower and **Shift** is faster. Hold **Space** to lean out over the edge. Drag to look, and use the wheel, two fingers or **+/-** to zoom. The place in the middle of your view shows its name and how far away it is. **L** hides the names. **C** changes to a camera in the air beside you: drag to fly around, zoom to come closer. **P** takes a photo without the controls. **N** or the clock changes the hour. **Street** or **J** brings you back to your car or to where you walked.

On touchscreens, hold an arrow to walk and tap **Lean out**. With reduced motion set on your device, the walk starts on the ledge without the ride up, and nothing sways.

`deck/tower-walk.js` runs the walk, `deck/tower-walk-path.js` moves it, and `deck/tower-sights.js` lists the names. The game loads them, with the regional map, when you choose the walk.

### Driving the Gardiner

Press **M** and choose **Gardiner E** or **Gardiner W** to start near an on-ramp. Hold **W** to climb from Lake Shore. The playable section runs about 2.1 km eastbound toward Jarvis and 2 km westbound toward Spadina. Each direction has one on-ramp and one off-ramp. Follow the green signs into the slip lane to climb. Stay on Lake Shore to pass beside the ramp and under the elevated lanes. The elevated roadway is for driving only. Traffic travels in both directions on the elevated Gardiner. Drivers make room when you overtake them, but contact with these cars does not push either vehicle.

## Time and street life

The default day starts at 15:00 and lasts 24 real minutes. Select a preset or drag the slider to hold the time. Cycle resumes from the selected hour. Select **Toronto** to follow the local clock. This mode uses the current day of the year and UTC offset, including daylight saving, to estimate the sun’s path from [NOAA’s solar equations](https://gml.noaa.gov/grad/solcalc/solareqns.PDF). Fixed and Cycle repeat June 21. Your browser remembers the mode and selected start time. Weather can change independently of the clock.

As daylight fades, watch for the CN Tower’s blue and white lights and red beacon, lit windows, headlights, brake lights and pools of light under the streetlamps. Knocking down a lamp removes its light. Try looking back at the city during a flight at sunset.

Toronto's traffic lights also break away on a hard hit. The arm, street sign and signal heads fall with the pole. Traffic ignores the dark heads while the other lights keep cycling. Restart restores the intersection.

For a night flight, set the clock to 23:00. Distant lights follow mapped streets and settlements, and fade into the detailed lamps and windows as you descend. Lamp spacing, color, and which rooms are occupied are simulated. Toronto loads a compact street survey on the first night flight. The regional games reuse their own road networks and terrain heights. The lights have no dependency on a live service.

Pedestrians walk along 6,549 sidewalk routes and 5,723 crossing paths. They walk alone or in pairs, pause at curbs and react to nearby cars. Crowd density changes by time of day and location. The game uses historical pedestrian counts at 908 intersections, weighted by survey age and proximity. Walkers run locally near the player. Crossings use individual timing, independent of signal phases.

If a walker cannot get out of the way, the speed and direction of your car determine how far they tumble and slide. They can roll off the hood, bounce off a building, get back up and walk to their route. The web game simulates each impacted body at 120 Hz and animates its limbs around the hips. This response applies to local street pedestrians. Other players and transit passengers are separate.

Look for two raccoons on the right sidewalk as you pull away from the Bremner start. Others forage alone or in pairs on sidewalks and in parks throughout Toronto. They look up when you approach on foot and scamper away from traffic. Visit at dusk or night to see more of them. Each browser simulates nearby wildlife locally, with a maximum of 32 animals on screen.

Traffic density follows historical vehicle counts at the same 908 locations. Nearby cars follow lanes, signal turns, wait at intersections and leave room when a streetcar opens its doors. Signal timings and overnight volumes are simulated. Moving traffic yields to the player. A centred rear impact slows you down and pushes the other driver forward. Clipping a corner can turn both cars. The outcome depends on the two masses, the relative speed at the point of contact and how far that point is from each centre. Traffic and computer opponents steer back toward their lanes as they recover.

### Road conditions

Click the clock and choose **Clear**, **Overcast**, **Rain**, **Snow** or **Live**. Rain makes the asphalt wet. Snow covers the streets, leaves tire tracks and reduces acceleration, braking and cornering grip. Your rivals adapt to the same conditions. You can change the weather mid-drive without resetting the car.

**Live** asks [Open-Meteo](https://open-meteo.com/en/docs) for current weather at a fixed downtown Toronto location. It refreshes every 15 minutes while the tab is visible. Snowfall or a snow code selects the snow preset. The game estimates surface conditions from the weather and has no measurement of local snow depth. If the data is missing or older than 45 minutes, the game keeps the last preset and reports the interruption. Manual settings work offline. The public weather API is for non-commercial use under [Open-Meteo's terms](https://open-meteo.com/en/terms).

## Transit

Press **B** or select **Transit** from the street to see the 501 Queen at John Street. Select the destination on the ticket to change direction or try the 504 King, 505 Dundas, 506 Carlton, 509 Harbourfront, 510 Spadina or 511 Bathurst. Try the 509 at sunset for a view along the water. **C** cycles through Trackside, Follow and Front. Drag to look around, scroll to zoom in the exterior views, and press **N** to change the light.

The five-section Flexity model follows the rails through curves. Watch for the pantograph under the contact wire, boarding passengers, four opening doors and the double bell at departure. The 229 stop calls count each route and direction separately. The destination display names the full service, while the simulation covers the tracks inside the district, from the waterfront to St. Clair Avenue West. At the edge of the district the camera picks up the return service. This is a passenger view. It does not let you drive the streetcar.

Select **Subway** for Union or walk near a red subway entrance sign and press **B**. Use **Board train** to ride a six-car Toronto Rocket. **Platform** puts you on the current or approaching platform. The 11.7 km Line 1 segment connects 20 stations between Dupont and Eglinton via Union. Street signs mark 70 entrances at 19 stations. Museum is available through the station picker. The stations share an interior design with local signs and colours.

These are local tours. Starting one ends an active race. **Street** or **Esc** returns to your car or walking position. Transit uses a simulated timetable, with no live vehicle locations or arrival predictions.

### A blocked streetcar

Now and then a car breaks down on the rails of Queen Street while you drive freely in Toronto, and the 501 has to wait behind it. A line at the top of the screen and an amber pin on the map show the way. Park off the tracks, get out with **E** and press **Q** to talk to the driver, who will ask you to call a tow. The truck drives around the queue, backs up to the car and pulls it away. The same streetcar rings its bell and goes on.

There is no clock and no score. The cross leaves the call to a city crew, and the crew also comes by itself after four minutes. Your own car keeps the tow away for as long as it stands on the tracks. The next call comes some minutes later at another of six stops between Augusta Avenue and Sherbourne Street. Races, flights, transit tours and online rooms have clear rails.

### Watching a landing

Every five minutes the scheduled service from Montréal comes in over the lake to Billy Bishop while you drive or walk. The first one appears half a minute after you start. A mark on the plane shows its flight number, and the map shows where it is. Try [HTO Park](https://playthe6ix.com/play/?start=hto) or Queens Quay for a clear view. Select the mark or press **L** to see where it is going and when it lands.

Choose **Watch** to stand on the grass beside runway 08 with a long lens. Listen for the tires a moment after you see their smoke, because the sound needs time to reach you. **C** moves you closer to the runway or behind the plane. The simulation waits, so **Street** brings you back to the place you left.

The flight is simulated and labelled that way. You see the last minute and a half over the lake, because Montréal is outside the map. Races, flights and transit tours have no marks. Live aircraft report their position and never a destination, so they have no route in the game.

## Flying

Toronto loads the separate flight scenery and airports when you choose a flight or take the ferry to Centre Island. The game pauses while the scenery loads. Choose **Back to street** to cancel or **Try again** if the connection fails. After 15 seconds back on the street the game releases the terrain textures and flight chart. A quick return to the runway reuses them.

Choose **Overcast**, **Rain** or **Snow** in the clock menu and climb through the clouds into sunlight. Rain and snow thin out on the climb and return on descent. The game skips 3D clouds while driving and in clear weather. Phones use a smaller cloud image. Even when the game turns off 3D clouds to save memory or keep the frame rate steady, the weather still follows your altitude.

The game recreates the Toronto end of four scheduled Montréal services. It uses example aircraft assignments, which can vary by date. Departures begin on the runway. Choose **Land** to join an inbound service on final approach. The other planes are simulated locally by default. Montréal is outside the playable area.

**Live aircraft** in the clock menu shows up to four nearby commercial aircraft during flight. In Toronto they also fly over the street while you drive or walk, as small shapes far up in the sky. The SSD launcher starts a local relay on port 8766. For development on port 8765, run `bun scene/air-feed.mjs` in a second terminal. The relay fetches [adsb.lol data](https://www.adsb.lol/docs/open-data/free-adsb-api) on demand at most once every 45 seconds and backs off on rate limits. Positions are up to about a minute old and are estimated between observations, and the two models represent aircraft types. The game uses simulated movements if the feed is unavailable, too old or has no eligible flights nearby. Aircraft data is provided under the [Open Database License](https://opendatacommons.org/licenses/odbl/1-0/). Both live settings start off and are remembered by this browser.

| Start | Aircraft | Departure to YUL | Arrival from YUL | Liftoff in game |
| --- | --- | --- | --- | --- |
| Y or YTZ, Billy Bishop 08 | Porter Dash 8-400 | [PD2457](https://info.flightmapper.net/flight/Porter_Airlines_PD_2457) | [PD2458](https://info.flightmapper.net/flight/Porter_Airlines_PD_2458) | 209 km/h |
| P or YYZ, Pearson 05 | Air Canada A220-300 | [AC402](https://info.flightmapper.net/flight/Air_Canada_AC_402) | [AC403](https://info.flightmapper.net/flight/Air_Canada_AC_403) | 256 km/h |

With power on, the Dash climbs toward 420 m and the A220 toward 610 m until you take over pitch. The flight area spans 34.5 by 23 km with a 1,600 m ceiling and an automatic turn near the boundary. You can fly the Dash between airports. It can land on Billy Bishop 08/26 or any of Pearson's five runways in either direction. The jet uses Pearson only. Billy Bishop's shorter 06/24 is scenery for these aircraft.

| Flight control | What it does |
| --- | --- |
| W / S or = / - | Increase or decrease throttle. Releasing the key holds the current setting. Add power to recover from a stall. |
| A / D or left / right | Steer on the ground or bank in the air. Taps make gentle corrections; holding ramps to full roll authority. |
| Up / down | Pitch up to climb or down to descend. |
| , / . | Rudder pedals left or right for aerodynamic yaw slip and ground steering. |
| V | Smoothly level wings and pitch. Use **Flight handling** in the Pause menu to switch **Response** (Gentle / Standard / Quick) or toggle **Auto-level** (release to level vs. attitude hold). |
| Scroll wheel | Zoom in or out in exterior and passenger window views. |
| [ / ] | Slow down or fast-forward flight time one step. You can keep holding the throttle or banking while you click the multiplier beside the compass and choose a speed. |
| 1 through 6 / 0 | Pick one of the six speeds in order. Press 0 to return to 1× immediately. |
| L or Land | Start on final approach to the selected runway. Hold Space through touchdown until stopped. |
| B or the flag beside the compass | Start a crosswind landing at Billy Bishop 08. The wind comes from the left or the right. |
| G or A (Cross) | Toggle landing gear above 15 m. The gear follows altitude automatically until overridden and returns to automatic below 15 m. |
| Space | Set a gentle glide and approach speed in the air. Brake on the runway. |
| X or Reset | Return to the start of the runway, including after a crash. |
| C | Cycle through Chase, Cockpit, Cinema and Window. Drag to look around and press Escape to recenter. |
| Q / T | Hold Q to look behind. Press T for the terminal while stopped or to frame the plane against a local landmark in flight. |
| M | Pan and zoom the flight chart. Select **Toronto streets** and pick a road to return to the car. The small map shows the bearing and distance to the runway. |

For the seat behind the wing, press **C** three times from Chase. The cabin softens the engine and wind. Listen for the runway rumble to fade at liftoff, the pump and the locks of the gear, the wheels on the runway and the spoilers behind them.

After a landing, stop and press **J** or choose **Watch the landing**. You see the same approach again from the window seat, with the sounds of the gear and the touchdown at their moments. Drag to look around, press **C** for another camera and **Space** to pause. The simulation waits, so **Back to the aircraft** returns you to the place where you stopped. Press **H** to hide the instruments for a photo.

When you approach a suitable runway, the instruments show the runway end ahead of you. If you drift, make a short correction in the direction shown. When the prompt returns to **Final approach**, hold **Space** through touchdown and braking. If you see **Go around**, release the brake, add power and climb. The prompts estimate where you will touch down and leave you in control.

For a landing with a crosswind, press **B** on a flight in Toronto. A buoy in front of runway 08 sends up orange smoke. Read which way it drifts, because the same wind pushes your aircraft that way. The question at the top gives you time to decide before the hint appears. The windsock, the grass, the trees and the rain follow the same wind. An arrow on the map display of the cockpit gives its direction and its speed in knots.

Choose 1×, 2× or 4× on the runway, even before moving. The setting carries through the assisted climb. At 65 m, 8×, 10× and 20× unlock. At 20×, ten minutes of flying takes 30 seconds. The airspeed gauge still shows the aircraft's actual speed. Brake, Land, Reset and leaving flight restore 1×. The game also returns to 1× on a low approach below 65 m, in a stall or during an automatic turn at the map edge.

On a gamepad, press **Menu / Options** to step up and click the **left stick** to return to 1×. On a paired phone, use **−** and **+** to change speed and tap the multiplier to return to 1×.

On touchscreens, move the stick up or down for throttle and sideways to bank. Use Climb, Descend and Brake on the left. Hold Brake through touchdown until stopped. Switching to the plane ends any unfinished event and pauses the street simulation. Returning to the street resumes the car or walker where you left them.

## Driving and events

Open [Garage](docs/screenshots/garage.jpg) while stopped. Drag the scene to turn the camera around the car. New drivers start in a graphite Porsche 911 GT3 Touring. The BMW M3 Competition and Mercedes-AMG G 63 are also available from the start. The winged 911 GT3 uses the same seven-speed gearbox as the Touring and adds high-speed grip. Each star in your best city event ratings earns 1,000 credits. Buy the winged GT3 for 3,000 credits without losing any stars. The browser saves your purchase, car and choice of eight paint finishes per car. A hard hit can reduce engine power by up to 28%, but it never changes how the car looks. Repairs are free. Changing vehicles also clears damage.

The **Cars movie characters** tab adds 16 optional film character models: Lightning McQueen, Tow Mater, Sally Carrera, Doc Hudson, Sarge, Fillmore, Guido, Cruz Ramirez, Jackson Storm, Snot Rod, DJ, Shu Todoroki, Bobby Swift, Larry RV, Claude Scruggs and Winford Rutherford. Each has its own body and fixed livery rather than a recoloured city car. A character downloads only when selected, then stays available offline. These unofficial fan models borrow the regular cars' handling profiles; their creators and source references are listed in [the research notes](docs/cars-character-references.md).

Press **I** to drive from inside. The cars share an original 3D cockpit with a moving steering wheel, gauges, gear indicator, GPS and automatic rain and snow wipers. Drag to look around, hold **Q** to check behind you and press **H** to hide the HUD. The three mirrors show different crops of one live rear-facing camera, rendered at 576 by 160 up to 18 times per second. Use the **Map** button when the dash screen is out of view.

Try a brisk turn under power on Bremner at about 45 to 55 km/h. As the car rotates, ease off the steering and throttle to catch the rear. Both Porsches and the eight-speed M3 drive the rear wheels. The nine-speed G 63 drives all four. On a slope or under braking the weight on each tyre changes. A wheel on park grass loses grip and adds rolling resistance even if the others are on the pavement. A small steering correction stays composed, while a committed corner lets the rear slide. Space locks the rear for a much bigger slide. The gear readout and rev bar share their inputs with the engine sound.

Steer briefly into a slide to help the rear regain grip. On dry pavement the rear tyres leave darker marks and thicker smoke as slip increases. Select **Rain** or **Snow** in the weather menu to see spray or powder instead. In snow or live weather at 6 °C and below, watch for exhaust vapour at idle. Live wind moves the plumes with an estimate of shelter at street level. These effects are local to your car. The renderer shares a 16-puff budget across both tyres and the exhaust.

### City events

Press **M** to open the map. Select a numbered pin or a name under **Races** or **Jobs**. Choose **Set GPS** to drive there, or start from the event card. Slow down near a start and press **Enter** or tap the prompt to see its details. Hold **W** during the three-second countdown to launch on green.

Select **01 Bremner Breakaway** and choose **Race now**. This 2.7 km sprint is open from the start and takes you and three rivals around Rogers Centre and up Yonge to the Eaton Centre. The eleven street races also include Queen East Dash, the two-lap Garden Circuit and the 6.9 km City Final. Maya brakes late, Jules launches fast and Noah has the highest top speed. They change lanes and brake to avoid you. A collision changes the speed and direction of both cars. The opponents regain their route after a hit. City events close the course to ordinary traffic, streetcars and pedestrians. Parked cars and breakable street furniture remain in play.

In street races, follow the pale arrows on the road. The cue under the timer shows which way to turn and the distance to the junction. Look for the yellow chevrons above that junction. If you miss a gate, press **R** to recover or **Shift+R** to start over. Both actions are also in **Menu** during races and solo time trials.

Choose **08 Tower Loop** to race [Smit Patel’s Toronto street circuit](https://smitpatel.xyz/toronto-f1) at 11 pm in the rain. Each lap follows 4.57 km of the game's roads. Start on Front Street, duck under the tracks on York, then follow Lake Shore to the hairpin at Dan Leckie Way. Turn up Rees toward the CN Tower and come back over the Blue Jays Way bridge. The finish screen shows both lap times. Choose **Drive** to remove the temporary barriers and return to your previous time and weather.

Three more two-lap races follow [Patel’s earlier layouts](https://smitpatel.xyz/toronto-f1) on the GTA street map. **09 Lake Shore Endurance** runs 8.29 km per lap, from Exhibition Place to Union Station and back along the waterfront. **10 CityPlace Shortcut** turns onto Bremner and York for a 7.36 km lap. **11 Exhibition Place** stays west of downtown. Its 4.95 km lap takes the British Columbia Road hairpin and follows the bend on Ontario Drive between the two sections of Princes’ Boulevard.

For **Bitondo’s Pizza Run**, open [11 Clinton Street](https://playthe6ix.com/play/?start=bitondos) or find the gold **Bitondo’s** label on the west side of the map. Choose **Teleport** to pull up outside the shop. Press **Enter** or tap the courier prompt and choose **Start job**. Stop in the first gate for the pizza, follow College, Manning and Dundas, then stop at the Eaton Centre before the 3½ minutes run out.

Drive **Campus Shuttle** from U of T via two TMU pickups to Allan Gardens. **Beach to Berczy** starts at HTO Park, picks up dog walkers at Harbourfront Centre and finishes at Berczy Park. Stop at the final gate of each shuttle to drop everyone off.

The other six jobs include a last-ferry run, two fragile deliveries, a speed run, a drift challenge and a pickup route. Go through each gate in order. Stop at both pickups on The Night Shift. In Garden of Slides, only moving slides close to the course and clear of impacts count. For the top Dundas Speed Run medal, switch to clear weather for a shot at 175 km/h.

**Back to 1903** turns speed into time: one kilometre per hour is one year. A standing car is in the present, and at 123 km/h Bay Street is the one of 1903. Towers sink in the year before they were built, brick houses rise, and the picture fades from colour to a glass plate. Two photographs of the City of Toronto Archives wait on the street. Each one shows only when you pass the place of the photographer at the speed of its year, so too fast is as wrong as too slow. Stop at Old City Hall to finish. One photograph earns a star, both earn two, and both without a crash earn three.

To explore without a timer, open the **Menu** and choose **Time travel**. The old streets load the first time, and nothing of them is loaded before that. One small bar at the foot of the picture shows the year. Stop anywhere and it opens to a slider: drag it, or press play, and the street around you changes from 1850 to today. A chosen year stays while you drive or walk away, and the end of the slider lets it go. While you drive without a chosen year, it follows your speed on every street within about 2.3 km of King and Bay, and the present returns at the edge of that area. Press the pin or **X** to hold the year that you drive in. The cross leaves at once, and so does **Back to today** in the menu. An event or a ride pauses it, and it comes back afterwards.

In a flight the slider is always open, and the speed changes nothing. Drag it, turn the wheel over it or anywhere with **Shift**, hold **;** and **'**, or press play and watch the skyline from 1850 to today. A tower that is not there yet cannot stop the plane, and one that comes back can. The year stays when you return to the street.

The old city is an approximation. 6,208 of the 40,888 buildings on [its map](scene/past.mjs) have a recorded year, and the others have a guess from their look or their height. The brick houses and their shops are stand-ins, because the map does not know the houses that were torn down. A car hits the old houses and poles in their own years. The walls of today stay solid in every year, so a car never stops inside a tower that comes back.

Finishing a race earns at least one star, second earns two and first earns three. Jobs award stars for their objectives. The best star rating for each event counts toward 63 possible stars. Earn eight to unlock The City Final. On the hosted game, guests can pause and choose **Sign in to save progress** before leaving or reloading. This saves results and garage choices in this browser for that driver and restarts the drive. The current position and unfinished attempts aren’t saved. Select **Races** then **Free drive** to abandon an attempt.

Choose **Watch replay** after a city event. Drag the timeline or press left or right to jump five seconds. **Space** pauses or resumes playback. Use **C** to change camera, the speed button to cycle from ½× through 8× and **Escape** to return to results. The game keeps up to ten minutes in memory, or twenty minutes for the three Exhibition Place routes. It samples up to 12 times a second and interpolates in 3D. The recording follows the player, rivals, daylight, weather and displaced cars. Debris, tire marks and particles are visual approximations. The simulation stays at the finish. Leaving the event or reloading discards the recording.

### Solo events

The four solo events restart the car on Bremner and wait for motion before starting the clock. Restart, free drive, setting a new destination and getting out all end an unfinished attempt. Signed-in records are local to this browser and origin. Guest records last for the current game.

| Event | Route or scoring |
| --- | --- |
| Eaton Centre | 2.445 km, 26 gates. Sprint to the Yonge entrance near Dundas. |
| Harbourfront | 388 m, 4 gates. Turn onto Rees and then Queens Quay West. |
| Downtown circuit | 5.539 km, 58 gates. Continue past Eaton Centre on Dundas, then take University, King, Blue Jays Way and Navy Wharf back to Bremner. |
| Street scramble | Score for 90 seconds anywhere in the district. A sustained drift earns 75 points, a post 100 and a displaced car 200. Chain within three seconds for up to 4×. |

Pass each gate in sequence in a time trial. The first ghost on each course is a recorded keyboard run. After your first finish you race your own best run. Negative checkpoint splits mean you are ahead. Ghosts do not collide with the city or your car. The starter runs in [pace.json](deck/pace.json) are recorded by driving the three courses with keyboard input in the browser.

For a first run, open **Races** with **R**, choose **Full** and select **Harbourfront**. Lift and brake as the arrows turn red and tilt up. Release the brake as they settle through yellow and feed in power when they return to pale mint. The recommended speed changes with your car and the weather. Choose **Corners** for less guidance or **Off** for a clear road.

At the finish, each row compares that section of your run with your previous fastest time through it. The theoretical best combines the fastest sections you have driven in this car and weather. Only a completed, faster run replaces the ghost. Choose **Retry** to take another run or **Free drive** to leave the event.

In Street scramble, posts and cars score only once each. Drive fast enough to break a lamp away from its base or move a parked car at least 45 cm. A drift needs 0.3 seconds of sustained sideways motion and continues scoring every half second. A collision interrupts the drift.

## How it works

Exact runs the Rust simulation at 60 ticks per second. The driver in `logic/src/physics.rs` keeps position, velocity, heading and grip independent of the nearest street. The [drivetrain](logic/src/drive.rs) and [four tyre contacts](logic/src/dynamics.rs) advance four times per tick. Five overlapping discs approximate each vehicle body for fixed street and parked car collisions. Moving traffic and race opponents use oriented boxes with a lever arm for off-centre hits. All 24 parked cars can slide, rotate, hit solid obstacles and push one another. Hard impacts release 10,745 streetlights, 1,206 traffic signal poles, 33 bollards and eight parking signs. Buildings and trees stay fixed. On foot you can return to the car where you left it.

The web renderer uses the impact velocity and angle to throw each broken object into the air. The base, shaft and lamp head can strike building edges and fixed obstacles. If a falling pole comes to rest on your car, it drops when you pull away. Poles that land on the ground stay there until restart. They no longer block driving, and debris can pass through other vehicles. A wheel can briefly intersect a curb because the car follows the surface height at its centre. The native fallback is the earlier simplified environment.

`logic/src/flight.rs` simulates the plane, including lift-off assistance, banking, stalls, landing and collisions. The web aircraft, cockpits, terminal façades and airfield lighting are built locally in `deck/`. The aircraft samples heights at the nose and across the wings against squares of 4 m that hold [the highest point of the city](scene/pack/roofs.mjs), plus building footprints and tower volumes at both airports. Runways share the same mapped endpoints in the simulation, on the ground and on the chart. The two airports use a common flat datum. Outlying buildings, traffic and parked planes are visual scenery. Each square records its highest surface, so there is no flying under overhangs.

The simulation publishes speed and pose through `app.contract`. The web renderer in `deck/city.js` uses this pose to update the camera, vehicle, sound, moving minimap and street name. Street geometry, collision locations and the map use one coordinate system. Local X points south and Z points west, with the origin at 43.6407061, -79.3915229. Nearby trees use the full crown mesh. More distant blocks use fewer leaves or are culled. Static shadows refresh as the player crosses the district.

Each mapped building keeps its street outline and takes its roof levels from [measured heights](scene/massing.json). The [finish](deck/building-finish.js) picks brick, stone or glass tones per building. A sharp shadow map covers about two blocks around the player. Beyond it, [the light field](deck/daylight.js) draws each cell of the city once from above into a height map. When the sun moves, a few full-screen passes sweep that map along the sun's direction. One small texture then tells every surface whether the sun reaches it and how much sky it sees. [Glass](deck/glass.js) reflects the same [sky](deck/air.js) that the dome draws. The [ground](deck/ground.js) between buildings shows lawns, paving, tree cover and rail gravel. Devices that cannot draw to float textures keep the plain lighting.

The city comes in square cells of 512 m. [The packer](scene/pack/scenery.mjs) splits it into three files per cell. The base has streets, shells, landmarks and street lamps. The detail has storefronts and railings. The life file has tables of everything that stands, grows or moves there. [The renderer](deck/scenery.js) asks for what the player can see and [a worker](deck/stream-worker.js) unpacks it. The cells share [one block of graphics memory](deck/arena.js) that never grows, so a material stays one draw however many cells are here. A cell that the player leaves stays until something nearer needs its place. A jump across town drops requests that no longer matter and keeps the last picture until the new streets arrive. Each cell also brings the [height of its pavement](deck/pavement.js), the [roof edges](deck/rooflines.js) for the reflections on a car, and the [pieces of road and track](deck/ways.js) that the [street shader](deck/street-finish.js) and the wheels read. The start fetches only the cells around the player, and a larger map needs no more graphics memory and no more draws.

A plane sees further than that memory holds. From the air every house of the city also exists as [a box of 32 bytes](deck/far-city.js) with its place, height, roof and colours. [A small table](deck/held-cells.js) with one point for each cell tells the graphics card which cells are here in full. It leaves out the boxes, the plain land and the distant lamps there, so nothing shows twice and no house has to be moved when a cell comes or goes. The trees and the gravel on the ground come with each cell too, and lie in [one picture of a fixed size](deck/ground-cover.js) that wraps around the player.

[The life of a cell](deck/life.js) has its trees, parked cars, lamp posts, signals, streets, sidewalks and building outlines. Every system that needs them registers once with `life.use({ add, remove })` and hears about each cell that comes or goes. `add` may be a generator, so a frame only does as much of the work as it has time for. A system that asks what stands near a place calls `life.near` or `life.over` instead of keeping a list of its own. [The lamps](deck/lamps.js) draw their pools of light into four windows around the player, each wider and coarser than the one before.

Nothing that the game fetches at the start grows with the city, except the list of the cells. What no cell can hold is baked once by the packer. [The courses](scene/pack/courses.mjs) of the trials and events come with their way and the free road beside parked cars. [Directions](deck/directions.js) load the streets of the whole city when somebody first asks, and search them in a worker. [The open map](deck/town-map.js) shows [pictures](scene/pack/map.mjs) in levels like any web map, and the streets themselves close up. A place to arrive [loads its own streets](deck/survey.js) before the car goes there. Keep it that way: a new system takes its data from the cells, or bakes a small answer in the packer.

The simulation keeps a map of its own, in the same cells and in small files beside the others. [The ground](scene/pack/ground.mjs) of a cell has its walls, parks, poles, parked cars and streets, about 8 KB, and the roofs are for planes. The simulation knows only the streets around the start when it opens. It says which cells it needs next, 320 m ahead of a car, and [the page](deck/map-supply.js) passes the files on. The world stands still when the ground within 24 m has not arrived, so nobody drives through a wall that a slow connection still owes. A program without a page carries [the downtown survey](logic/src/ground.rs). In the web game the [GTA extension](deck/gta/ground.js) builds additional cells from the regional survey, with the same walls and streets format plus a 5 by 5 elevation grid. Neighbouring grids share their edge samples.

A cell file holds positions in steps of 1/512 m, texture coordinates in 1/4096 of a tile, and [meshopt compression](https://github.com/zeux/meshoptimizer) under gzip. Its name contains a hash of its contents, so an unchanged block keeps its place in every cache. Inside a cell the triangles are sorted into 256 m blocks. [Ordinary walls, roofs and streets](scene/pack/levels.mjs) get up to three coarser copies of each block. A copy records how far its surface may stray from the original, and [the renderer](deck/blocks.js) uses it only where that distance is smaller than a pixel. [Every ordinary wall faces the street](scene/pack/sides.mjs), so the GPU can skip the inner sides once the parapets are too small to see. Landmarks, collisions, kerb heights and shadows always use the original triangles.

On a first visit the graphics card has to build every shader, one after the other, about 50 ms for each kind of surface. So the city does not wait for the engine. [The opening](deck/opening.js) begins with the page: it asks for the files of the first street and gives the card its shaders while the engine still wakes up. The view takes over when there is a world. The [warm-up](deck/warmup.js) hands the shaders over while the files are still on their way, and the loading screen stays until all are ready. Later the last picture stays for a moment when something new comes into the scene, for example the first plane. Exact draws its own view of the world behind the city, so [empty shaders](deck/hidden-picture.js) stand in for that. What costs the time is new fragment code: 45 to 70 ms for a surface that takes light. A shader whose fragment code exists already costs almost nothing, even with other vertices. Five rules keep the start short, and [a check](scene/check-loading.mjs) counts the shaders:

- Put the differences between surfaces into uniforms. All plain surfaces share [one shader](deck/shader-families.js), which switches off what a surface does not have, such as a picture or a relief. Surfaces with code of their own share it too: all glazed walls do, and so do the named office towers.
- Put more code on a surface with [`addLayer`](deck/layers.js), not with one more wrapper around `onBeforeCompile`. A layer on a plain surface then brings only its numbers.
- Create a thing with everything that it will ever have, for example a first colour for each instance. Whatever comes later needs another shader.
- Ask the card for nothing while it builds. An answer comes only after everything before it is done, and the first draw with a shader is such a question. The warm-up asks once, when the shaders are there. A large picture is a question too, because the page waits until the card has room for it, so send it with `warmup.send`. The pictures of a material and the shaders of its shade go ahead by themselves. Something that stops the page anyway, for example opening the sound, belongs into `warmup.aside`: it runs while the card is busy. Keep a canvas that is read again in normal memory, and let `createImageBitmap` unpack pictures.
- Give each picture that is drawn aside the format of the main one, as the [mirrors](deck/mirrors.js) do.

On a slow line the order of the files decides, so everything waits for its turn. The engine, the code and the models whose shaders wait for them go first. Then come [the streets that the first picture shows](deck/scenery.js), from near to far, ten files at a time. [The photographs](deck/photographs.js) of walls and roads arrive at half their size, and the full ones replace them after the start without a new shader. A new photograph needs its half: `uv run scene/photographs.py --half`. The hosted page [names every file of the start](hosting/preload.mjs), so that no file has to be read before the next one is asked for. At 10 Mbit/s this opens the city after 8 seconds instead of 16.

A soft picture of the first view stands behind the word Loading from the first paint, and dissolves into the scene. Take it again when the start of a city looks different. The command needs the running game and writes one picture for a wide screen and one for an upright phone:

```sh
bun scene/stills.mjs http://127.0.0.1:8765/ deck
```

## Rebuilding

For the wider driving region, follow the [GTA rebuild](scene/gta/README.md#rebuild). To expand the detailed downtown district, move a side of `BOUNDS` in [`scene/area.py`](scene/area.py) and run every command below. Leave `FIRST` alone, because the races and the saved drives know its trees and lights. [The limits](scene/pack/budget.test.mjs) for the start, for a place and for a fast kilometre stay the same, however large the city is. Shared drives need the new bounds in [`hosting/neighborhood.js`](hosting/neighborhood.js) and a deploy of the rooms. After a district boundary change, rebuild the wider driving region against the new district so its roads meet the new edges.

`scene/collect.py` combines four waterfront map exports with downtown data in `scene/toronto.json`. The downtown query is in `scene/downtown.ql`. The expanded district uses the December 5, 2026 [BBBike Toronto extract](https://download.bbbike.org/osm/bbbike/Toronto/). To refresh it, run `uv run scene/collect.py /path/to/Toronto.osm.pbf`. Refresh the separate city survey with `uv run scene/activity.py` or supply a local CSV path. The included local extract works offline. Blender and Shapely produce the scene and map. Regenerate the Rust collision data from the map before building the web app.

`scene/massing.py` measures the roofs in `scene/massing.json` and the ground cover in `scene/cover.webp`, which the packer cuts into the cells. Run it again only when the building outlines or the surveys change, or with `--cover` for the ground cover alone. `scene/build.py` stops if the outlines no longer match. Download and unpack the [multipatch geodatabase](https://open.toronto.ca/dataset/3d-massing/) first. The script fetches the part of the lidar mosaic that it needs and keeps it in the cache folder.

```sh
bun install --cwd scene --frozen-lockfile
bun run --cwd scene build
uv run scene/massing.py /path/to/3DMassingMultipatch_2026_WGS84.gdb /path/to/cache
uv run scene/facts.py toronto /path/to/surveys
uv run scene/build.py
uv run scene/footways.py
uv run scene/activity.py
uv run scene/traffic.py
uv run scene/trees.py /path/to/current-street-tree-data.csv /path/to/tree_wgs84.zip
bun scene/pack/scenery.mjs toronto target/city.glb deck/city
uv run scene/streetcars.py /path/to/opendata_ttc_schedules.zip
uv run scene/subway.py /path/to/opendata_ttc_schedules.zip /path/to/Toronto.osm.pbf
bun scene/collisions.mjs
uv run scene/airports.py /path/to/Toronto.osm.pbf
uv run scene/region.py /path/to/Toronto.osm.pbf
uv run scene/flight-lamps.py /path/to/Toronto.osm.pbf
bun scene/airports.mjs
bun exact.mjs web-build
```

Blender writes its model to `target/city.glb`, which stays out of the repository. The packer also reads `district.json`, `footways.json`, `activity.json` and `traffic.json` in `deck/`, so run it again when one of them, a trial or an event changes. In the other five cities it runs after `scene/editions/stage.mjs <city> app`, which finds [where the ground has to be open](scene/editions/openings.mjs) above a road of the region. If only the trials or events changed, run `bun scene/pack/scenery.mjs toronto --courses deck/city` to reuse the existing pavement and parking. No furniture may stand where a race runs wide, see `scene/run-offs.mjs`. When `bun test scene/run-offs.test.mjs` finds some beside a new way, start again with `scene/build.py`. The game and the scripts after it read the files in `deck/city/`. The game never fetches the four maps themselves. The city build uses `scene/gardiner.py` to produce `deck/carriageways.js` and `logic/src/carriageways.rs` from the same routes. Ramp transitions and road heights are adjusted to meet the playable streets.

The [vehicle rig](deck/vector.js) shares its loader and materials with Exact Racing. The [car models](scene/production/README.md) and their mobile and traffic versions ship in `deck/`. To regenerate them, run `uv run scene/production/build.py` with [Exact Racing](https://github.com/rami-maalouf/exact-racing) beside this checkout and Blender 5.3 on your path. Use `--refresh --build-only` with the city launchers after a change.

The [flight deck](deck/airliner-cockpit.js) is one model with its own light. To rebuild `deck/cockpit.glb` and `deck/cockpit-light.webp`, run `uv run scene/cockpit/build.py` with Blender 5.3. It takes about six minutes, or half a minute with `--draft`.

Exact Racing shares the same road cars. Its `tools/motors/garage.mjs` copies the three full meshes from this project. Run `bun tools/motors/specs.mjs --city` in Exact Racing to update this project's [chassis](logic/src/road_data.rs), tyre forces, gearbox, [speed planning data](deck/vehicle-data.js) and [chase view](deck/chase.js). Append `--check` to compare the shared files. The city [guide](deck/racing-line.js) estimates a clear route using the selected car's acceleration, grip, weather, damage and changes in elevation. It has no connection to the driver's steering controls.

A parked car is one mesh. Traffic reuses its indices for the two rolling axles and lights. The first UV component distinguishes paint, trim and lamps, and the second marks the wheels. The player and nearby peers use the detailed rig. Glass, body geometry and brake hardware can be shared while each driver owns paint, lights and number plate.

## Verification

```sh
bun scene/collisions.mjs --check
bun scene/airports.mjs --check
bun test scene/
bun exact.mjs test-rust
bun exact.mjs contract build app.contract --json
bun exact.mjs test web
# run against the local game with the checkout's playwright chromium installed
bun scene/check.mjs
bun scene/gta/check.mjs 8765
# the number of shaders that a start may build
bun scene/check-loading.mjs
bun scene/check-radio.mjs
bun scene/check-dashboard.mjs
# hold q in the car, the plane and the boat, from every camera and after a drag
bun scene/check-rear-view.mjs
bun scene/check-quiet-buttons.mjs
bun scene/check-speedometer.mjs
bun scene/check-walking.mjs
bun scene/check-pause.mjs
bun scene/check-world.mjs
bun scene/check-transit.mjs
# call a tow for a car on the rails of the 501, and leave another one to the city
bun scene/check-callout.mjs
bun scene/check-plane.mjs
bun scene/check-aerial-scenery.mjs
bun scene/check-flight-speed.mjs
TOUCH=1 bun scene/check-flight-speed.mjs http://127.0.0.1:8785/
bun scene/check-handling.mjs
# the two knocks of a seam, against the toronto game and against the new york game
bun scene/check-seam.mjs
bun scene/check-seam.mjs http://127.0.0.1:8785/
bun scene/check-rival-contact.mjs
bun scene/check-garage.mjs
bun scene/check-gardiner.mjs
bun scene/check-places.mjs
bun scene/check-tower-walk.mjs
bun scene/check-watercraft.mjs
# include a real-time ferry crossing, a walk ashore and the return to driving
CROSSING=1 bun scene/check-watercraft.mjs
bun controller/check.mjs
# requires the toronto game and phone relay running through ./play
bun scene/check-controllers.mjs
bun scene/check-events.mjs
bun scene/check-series.mjs
bun scene/check-race.mjs quay
bun scene/check-race.mjs eaton
bun scene/check-race.mjs circuit
```

Set `SHOTS` to an existing directory to capture rendered states. The tests use keyboard and touch input. The general browser check also measures actual WebGL frames over five seconds. The handling check compares a slow turn, a brisk powered corner and a handbrake turn. The event check lets the full 90-second timer expire.

To refresh the starter ghosts, export `RECORDS` pointing to a scratch directory on the SSD, run the three race checks and run `bun scene/pace.mjs` in the same shell. It verifies the recorded gates before writing the bundled ghosts. Rebuild the web package after a change.

## Data and assets

The [Financial District model](scene/skyline.py) combines the mapped footprints with 49 OpenStreetMap building parts. The [window patterns and roof signs](deck/skyline.js) are drawn in the game. Visual references include [First Canadian Place](https://www.skyscrapercenter.com/building/wd/543), [Scotia Plaza](https://torontosocietyofarchitects.ca/buildings/scotia-plaza/), [TD Bank Tower](https://assets.cadillacfairview.com/m/200ef1bdeb02696c/original/Technical-Specifications-TD-Bank-Tower.pdf), [Commerce Court](https://commercecourt.ca/building/history), [Royal Bank Plaza](https://royalbankplaza.com/wp-content/uploads/2026/05/RBP_TenantManual_R8.pdf) and [Brookfield Place](https://axiistenantapp.com/wp-content/uploads/2025/11/Brookfield-Place-Tenant-Design-and-Construction-Manual71514.11.pdf). The windows, rooftop equipment and lighting are approximations. No reference photographs are bundled.

Contains information licensed under the [Open Government Licence - Toronto](https://open.toronto.ca/open-data-licence/). [Traffic volumes at intersections for all modes](https://open.toronto.ca/dataset/traffic-volumes-at-intersections-for-all-modes/) provides the historical pedestrian counts in `deck/activity.json` and vehicle counts in `deck/traffic.json`. The game uses a local snapshot.

Roof levels in `scene/massing.json` combine two public surveys. The City of Toronto's [3D Massing](https://open.toronto.ca/dataset/3d-massing/), refreshed on December 9, 2026, supplies drawn edges under the same licence. The 2023 [High Resolution Digital Elevation Model](https://open.canada.ca/data/en/dataset/957782bf-847c-4644-a757-e383c0057995) of Natural Resources Canada, project TRCA-GTA_2023, supplies one metre lidar heights. It contains information licensed under the [Open Government Licence - Canada](https://open.canada.ca/en/open-government-licence-canada). The same lidar gives the tree cover in `scene/cover.webp`. The outlines and the rail lines come from OpenStreetMap. Pitched roofs, party walls and small roof steps are simplified. The colour and material of an ordinary building are invented.

The trees in `scene/trees.json` come from two lists of the City of Toronto under the same licence. [Street Tree Data](https://open.toronto.ca/dataset/street-tree-data/) gives the species and the trunk of each tree that the city cares for. [Topographic Mapping - Physical Location of Trees](https://open.toronto.ca/dataset/topographic-mapping-physical-location-of-trees/) gives the place and the height of the trees on all ground, public or private. [The importer](scene/trees.py) joins the two. A tree without a species takes one from the streets around it.

The [TTC schedule feed](https://open.toronto.ca/dataset/ttc-routes-and-schedules/) from December 20, 2026 to January 2, 2027 supplies the streetcar routes, service destinations, stop positions and subway distances. The streetcar importer follows the most frequent rail pattern in each direction and skips replacement buses. It matches these patterns to local tracks. The streetcars and trains are original models. References include the [TTC floor plan](https://cdn.ttc.ca/-/media/Project/TTC/DevProto/Images/Home/Safety-and-Security/StreetCarCameras_v4.jpg) and [Flexity fleet photos](https://www.barraclou.com/bus/toronto/flexity.html).

The [GTA driving map](scene/gta/README.md#sources-and-licences) combines the Ontario OpenStreetMap extract with modified Copernicus WorldDEM-30 heights. Its regional database, sources and notices are documented separately from the flight chart.

Airport layouts, regional scenery, roads, building footprints, height data and tree locations are derived from © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright). The extracted data in `scene/toronto.json`, `scene/neighbourhood.json`, `deck/city/`, `deck/district.json`, `deck/carriageways.js`, `logic/src/carriageways.rs`, `deck/footways.json`, `deck/streetcars.json`, `deck/subway.json`, `logic/src/district.rs`, `logic/src/route.rs`, `logic/src/airspace.rs`, `logic/src/airports.rs`, `deck/airports.json`, `deck/region.json`, `deck/region-0.webp`, `deck/region-1.webp`, their mobile variants, `deck/toronto-lamps.bin`, `scene/massing.json`, `scene/facts.json`, `scene/cover.webp`, `logic/src/skyline.bin`, `logic/src/ground.bin` and `logic/src/start.bin` are available under the [Open Database License 1.0](https://opendatacommons.org/licenses/odbl/1-0/). Some building heights use storey estimates. The landmark profiles, façade patterns, widths, parking pockets and other details are artistic reconstructions.

[Poly Haven](https://polyhaven.com/license) provides the CC0 photographs and HDR environments. The assets are [Asphalt 04](https://polyhaven.com/a/asphalt_04), [Granular Concrete](https://polyhaven.com/a/granular_concrete), [Concrete Pavement 02](https://polyhaven.com/a/concrete_pavement_02), [Concrete Wall 004](https://polyhaven.com/a/concrete_wall_004), [Red Brick 03](https://polyhaven.com/a/red_brick_03), [Grass Path 2](https://polyhaven.com/a/grass_path_2), [Tree Small 02](https://polyhaven.com/a/tree_small_02) and [Urban Street 01](https://polyhaven.com/a/urban_street_01), which lights the portraits of the garage. The rooms behind the windows are cut from its panoramas and the goods in the shops are drawn from its models. [`rooms.py`](scene/modules/rooms.py) and [`goods.py`](scene/modules/goods.py) name each one. The game computes its own sky and clouds. [ambientCG](https://ambientcg.com/) provides three more scans of asphalt under CC0: [026 A](https://ambientcg.com/a/Asphalt026A), [031](https://ambientcg.com/a/Asphalt031) and [032](https://ambientcg.com/a/Asphalt032).

The years of the buildings in `scene/past/years.json` come from the [heritage register](https://open.toronto.ca/dataset/heritage-register/) of the City of Toronto, OpenStreetMap, [Wikidata](https://www.wikidata.org/) and [Wikipedia](https://en.wikipedia.org/wiki/List_of_tallest_buildings_in_Toronto), with its articles on the [Eaton Centre](https://en.wikipedia.org/wiki/Toronto_Eaton_Centre), [33 Dundas Street East](https://en.wikipedia.org/wiki/33_Dundas_Street_East), [Sankofa Square](https://en.wikipedia.org/wiki/Sankofa_Square) and [Sam the Record Man](https://en.wikipedia.org/wiki/Sam_the_Record_Man) for the corner of Yonge and Dundas. The two photographs in `deck/past/` are from the City of Toronto Archives and in the public domain: Alexander W. Galbraith, about 1903, Series 409, Item 61, and William James, April 1904, Fonds 1244, Item 2.

The [current fleet](deck/vehicle-credits.txt) uses original Blender geometry, with separate mobile and traffic versions. The local Three.js bundle includes the GLTF and HDR loaders under the [MIT license](deck/three-license.txt) and a [meshoptimizer decoder](deck/meshopt-license.txt) for the vehicle meshes. The cells of the city use the same decoder from `deck/meshopt.js`.
