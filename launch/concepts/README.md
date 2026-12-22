# The 6ix landing page concepts

These are design experiments. To change a live page, start with the [Toronto website](../README.md#where-to-edit) or the [Open City Streets globe and city picker](../../hosting/ocs/README.md#where-to-edit). Both have local previews that work without a game build.

Double-click **Open concepts.command** on the Mac or run `bun launch/concepts/build.mjs` from the game root and open `.exact/launch/choices/index.html`. Only **Play now** needs a running game. Its default is `http://127.0.0.1:8765/`. Set `GAME_URL` when building to point it elsewhere.

To open the same build through the browser panel, run `bun launch/serve.mjs --concepts` after building. The loopback gallery at [localhost:8791](http://localhost:8791/) accepts `#cover`, `#map` and `#garage`. The normal launch server continues to serve `launch/public` on port 8790. These prototypes stay out of the beta build.

## Try it

- **Cover** opens with an illustration tailored for a wide screen, tablet or phone. Scroll through the handbrake pass at Rogers Centre, change the weather on Yonge and fly over the harbour. The weather buttons and scene markers jump to the same scroll positions. Sound is opt-in. At the end, open the city map.
- **City map** follows four stops and ends with a Billy Bishop boarding pass. Click the stickers for previews, scroll to move the map or use the next stop button. The dotted route illustrates the tour. The game still opens on Bremner and the postcards show the relevant keys.
- **Garage** rotates the Vector GT into a race poster. Drag or use the arrow keys to adjust the angle and Home to reset. Paint changes apply only to the preview. Scroll into the race, then choose Driver view to see the Gardiner. Without WebGL the car is a still.

Scroll normally in either direction. Reduced motion disables the camera sweeps and automatic video playback. The three pages share the trailer, captions, credits and key guide from the current launch site. The comparison builds its own local copies and embeds the car model for file access.

## Sources and checks

The additional clips and effects in `scenes/` come from the existing trailer session on the SSD. The first three seconds of `city/clips/stately.mp4` supply the 30 fps Yonge Street sequence with a keyframe every six frames for seeking. The driver view uses `highway/clips/sign.mp4`. The optional sounds are from `mix/skid.wav`, `mix/rain.wav` and `mix/jet.wav`. Source captures are in `.exact/launch/breakaway/`.

The cover illustrations and stickers were generated with OpenAI ImageGen. The map uses the game’s roads, buildings, parks and airport data, plus [OpenStreetMap](https://www.openstreetmap.org/copyright) shorelines. Contains information licensed under the [Open Government Licence - Toronto](https://open.toronto.ca/open-data-licence/). The credits on each page link to the vehicle, code and font licenses.

The gallery keeps its original [Vector GT](vector-gt.glb) alongside the showroom script. When that model or the studio lights change, run `bun launch/concepts/build.mjs --poster` to capture the actual showroom canvas as the fallback for browsers without WebGL. This also refreshes the still that appears while the model loads. It uses the Exact SDK’s Chromium install.

Run `bun launch/concepts/check.mjs` after building. Set `CHECK_GAME=1` to follow the Play link, or `CONCEPTS_URL=http://localhost:8791/` to check the served version. The checks cover the trailer, captions, scroll direction, weather frames, map stops, boarding pass, paint, camera rotation, cockpit playback and WebGL fallback.
