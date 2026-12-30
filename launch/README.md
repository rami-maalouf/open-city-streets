# The 6ix launch page

[Play the 6ix](https://playthe6ix.com/) is Toronto’s landing page. Edit its cover, map, multiplayer preview and trailer player in [`launch/public/`](public/). For the globe and six-city picker on [Open City Streets](https://opencitystreets.com/), follow the [city hub guide](../hosting/ocs/README.md).

## Run locally

You need only [Bun](https://bun.sh/) and a copy of this repository. Start the preview server from the repository root.

```sh
bun launch/serve.mjs
```

Open [the local site](http://127.0.0.1:8790/). Save an edit in `launch/public/` and refresh the browser. The [preview server](serve.mjs) reads the files directly, so you can work without installing game dependencies, building Exact or signing in. Stop it with **Ctrl+C**.

**Play now** redirects to a separate game at `http://127.0.0.1:8765/`. If you want to play, [run the local game](../README.md#run-a-local-game) in a second terminal. Set `LAUNCH_PORT` to change the website port or `GAME_URL` to point at another running game. **More cities** opens the live Open City Streets website.

## Try a first change

In [index.html](public/index.html), find the Union Station button and change `data-action="Ride Line 1"` to `data-action="Board Line 1"`. Keep `data-scene="union"` intact. Open [the local map](http://127.0.0.1:8790/#map), choose **Union Station**, then **Expand preview**. The action on both views should read **Board Line 1** and still link to `/play/?start=union`. Press **Escape** to return to the same selection.

## Where to edit

| Feature | Source |
| --- | --- |
| Copy, buttons, dialogs and page layout | [index.html](public/index.html) and [style.css](public/style.css) |
| Cover movement, sound, trailer playback and keyboard behavior | [page.js](public/page.js) and [parallax.js](public/parallax.js) |
| Map stickers, postcard layout and scene changes | [tour.css](public/tour.css), [index.html](public/index.html) and [page.js](public/page.js) |
| City request form | [cities.js](public/cities.js) handles both websites. [cities.css](public/cities.css) styles Toronto and [city-waitlist.js](../hosting/city-waitlist.js) handles submissions. |
| Hosted sign-in and driver account | [gate.html](../hosting/gate.html), [entry.js](public/entry.js) and [entry.css](public/entry.css) |

The [hub staging script](../hosting/ocs/stage.mjs) copies the shared form code, selected artwork and trailer captions. If you change a shared file, run `bun hosting/ocs/stage.mjs` from the repository root after [setting up the hub](../hosting/ocs/README.md#run-locally), then check both sites.

## Check your changes

Try the page at desktop and phone widths. Check keyboard focus, **Escape**, reduced motion and the placement of the map buttons. For visual changes, include before-and-after screenshots in your [pull request](../CONTRIBUTING.md#share-your-work).

The optional [browser checks](check.mjs) require a running website and game, plus Playwright Chromium from the Exact checkout at `.exact/checkout`. Run `bun launch/check.mjs` from the repository root with the same `LAUNCH_PORT` and `GAME_URL` as the preview server. Set `SHOTS` to a directory to save desktop and phone screenshots. The checks simulate username availability and follow **Play now** to the game. For sign-in and saved requests, use the [local Worker](../hosting/README.md#build-and-deploy).

## Trailer and local review

On the preconfigured Exact SSD, double-click **Open The 6ix.command** to open the page on port 8790 and start or reuse the game on port 8765. Leave the Terminal open during use.

For private review, the loopback server uses `.exact/launch/preview/trailer.mp4` for **Watch trailer** and the download link when the file exists. Use a cut with the same timing as the captions. The standalone static build uses the effects-only `launch/public/media/trailer.mp4`.

The [hosted trailer](https://playthe6ix.com/media/trailer.mp4) plays Drake’s “Know Yourself” (explicit) with game effects on both Play the 6ix and Open City Streets. Both sites use the same 1080p60 picture and music credit. The approved release file lives outside Git at `.exact/launch/release/trailer.mp4`. Keep review cuts separate. See [hosting](../hosting/README.md#gameplay-trailer) for deployment.

## Hosting

The [multiplayer preview](https://playthe6ix.com/#multiplayer) lets you switch between Ace and River to see two illustrated views of the Gardiner. **Watch trailer** opens the gameplay film without requiring sign-in.

Share [the city picker](https://opencitystreets.com/#next) to play any of the six cities. The [city request form](https://playthe6ix.com/#request) is for new destinations. Requests go to the same-origin Worker and its [private database](../hosting/README.md#city-waitlist). The standalone static preview only shows the form.

Share [Claim your username](https://playthe6ix.com/#claim) to open the name checker directly. Availability is public. Claiming or changing a name requires a verified account and confirmation. The standalone preview can validate the name format and links to the hosted site for availability. The [account checks](../hosting/README.md#verification) use simulated accounts.

On the hosted site, **Play now** opens `/play/` with solo and online options. Anyone can play solo. Guests can sign in with Google or an email code before playing or from the pause menu to save progress in this browser. Online play requires sign-in. Both modes need a connection to load the game. See [the hosting guide](../hosting/README.md) for account and phone pairing details.

The static page and the Exact game can be hosted separately. The example below prepares static files locally with absolute social preview and game links. Supply the real HTTPS addresses before publishing. This command does not upload anything.

```sh
SITE_URL=https://example.org/ GAME_URL=https://play.example.org/ bun launch/build.mjs
```

Serve the contents of `dist/launch` on the site origin with byte ranges enabled for MP4 and M4A files. The HTML defaults to a relative `./play/` link. The loopback development server redirects that link to the game. The static build substitutes the actual game address. Use HTTPS for the game to support WebGPU.

## Map and film

The illustrated cover moves the skyline, car and lettering separately as you scroll or move the pointer. Scroll down or choose **Scroll into Toronto** to see Yonge & Dundas fill the screen. The shot pulls back into a postcard at 1.77 seconds, timed to the video. **Skip to map**, the direct link `/#map`, reduced motion and data saver all bypass the opening film. Sound starts off. The full trailer loads on demand.

Pick any sticker to change the scene in place. **Expand preview** opens a larger player at the same point in the clip. Choose **Back to map** or press Escape to return to your selection. The action below either player starts the game at that location via `/play/?start=`. The selection carries through sign-in and mode choice.

| Sticker | Start | In the game |
| --- | --- | --- |
| Yonge & Dundas | `yonge` | Driving on Yonge near the intersection |
| Distillery District | `drift` | Mill Street. Explore the pedestrian lanes on foot. The race in the film is staged. |
| Union Station | `union` | Line 1 platform, with the car on Front Street |
| CN Tower | `flight` | Dash 8 on the Billy Bishop runway |

The cover's **Play now** button still starts at Bremner. To exercise these entry points and the ordinary and unknown defaults, run `bun scene/check-starts.mjs` against the running game.

The starting-point picker uses nine photographs of the playable city. To refresh them after a map update, run `bun launch/render-starts.mjs http://127.0.0.1:8765/` with the current Toronto game running locally. Pass a second argument to preview the shots in a separate directory. The script sets the camera and time of day only in its capture browser. Each car still starts on the street listed under the picture.

The 27.65-second film uses the latest Distillery and Gardiner camera match and a blue-hour flight. The four postcard clips use the same edit. To reproduce the effects-only film and postcards on the Exact SSD, run `bash launch/render-media.sh` with FFmpeg and cwebp installed. Only the picture stream from the private master and the separate `know-fx.wav` effects stem go into those encodes.

The cover, city postcards, multiplayer illustrations and map stickers were made with OpenAI ImageGen. The map was drawn from game data and OpenStreetMap shorelines. The dotted route is illustrative. See the page credits for map data, Toronto data and vehicle sources. The Archivo and Mr Dafoe font licenses are in `public/fonts/`.
