# Production cars

The [garage](../../docs/screenshots/garage.jpg) uses four persistent choices and three car files. The engine, saved garages and room messages still use the original IDs. The track choice renders the GT chassis with its fixed wing and mounts visible. Each choice keeps its own paint.

| Garage ID | Car | Geometry | Reference |
| --- | --- | --- | --- |
| `gt` | [Porsche 911 GT3 Touring](../../docs/screenshots/garage.jpg) (992.1) | [gt3.py](gt3.py) | [Porsche photographs](https://newsroom.porsche.com/en/2021/products/porsche-911-gt3-touring-package-premiere-24794.html) |
| `track` | [Porsche 911 GT3](../../docs/screenshots/911-gt3.jpg) (992.1) | [gt3.py](gt3.py) | [Porsche dimensions](https://newsroom.porsche.com/dam/jcr%3A15fa49de-7fc3-4770-a09d-1b8bf451ddbd/PAG-992-911GT3-PDK-EN.pdf) |
| `sedan` | [BMW M3](../../docs/screenshots/bmw-m3.jpg) (G80) | [m3.py](m3.py) | [BMW dimensions, p. 6](https://www.press.bmwgroup.com/italy/article/attachment/T0317567IT/461216#page=6) |
| `trail` | [Mercedes-AMG G 63](../../docs/screenshots/amg-g63.jpg) (2019) | [g63.py](g63.py) | [G-Class brochure, p. 53](https://www.mercedesonlease.co.uk/wp-content/uploads/2019/07/g-class-suv.pdf#page=53) |

Manufacturer specifications and photographs guide the proportions and detailing. All geometry, including the small badges, is built from sections and curves in metres. The game uses a common driver cockpit, simplified wheel and tyre sizes and its own handling for each slot. Traffic and parked cars reuse lighter versions of the M3 and G 63. Their wheels and lamps share one vertex buffer with the body.

## Rebuild

The six GLBs are checked in. Playing and packaging need no Blender installation. To change the models, use Blender 5.3 with the glTF exporter and the Exact Racing checkout containing `tools/motors` beside this repository. Set `BLENDER` to the executable or `EXACT_RACING` to the other checkout when they live elsewhere.

From the game root, preview one model in a separate folder or export the entire fleet with vertex shading.

```sh
uv run scene/production/build.py --only gt3 --draft --out /tmp/gt3-preview
uv run scene/production/build.py
bun test scene/{vehicle-model,vehicle-light,lenses,wheels,tyre-effects,cockpit}.test.mjs
```

Run `uv run scene/production/build.py --studio` for four editable Blender files under `artifacts/motors/`. The two 911 scenes share a chassis and show the Touring and fixed-wing versions. The front and chase cameras, floor and lighting are for inspection in Blender. Traffic geometry stays hidden. This command leaves the game files alone. Use `--only m3` to build just the sedan or `--out` to choose a different folder. Save a separate copy before editing a scene because the next export replaces it.

The checked-in models were built with Blender 5.3.1 and Exact Racing at `bd934a4`. The builder shares the Blender material, wheel, mesh compression and ambient occlusion helpers with Exact Racing. The loader in `deck/vector.js` also comes from that project. [vehicle-options.js](../../deck/vehicle-options.js) names the city files for loading, packaging and tests. After exporting, rebuild Toronto and run the other city launchers with `--refresh --build-only` to pick up both resolutions.

In the garage, orbit both ends of each car. Check the 911's central exhaust, the four M3 pipes and the G 63 side outlets. The rear lamps, plate and wheels should stay attached when driving over a ramp. Check the mirror, the instrument label, the steering wheel and the view past the spare tyre in portrait. Buy the track car in a test profile and reload to confirm ownership, paint and wing visibility.

## Crew cars

The Characters page of the garage holds four original cars from Exact Racing: Pepper, Marlow, Biscuit and Nightjar. Their bodies come from `tools/motors` in that project and their handling from its `deck/models.js`. [crew.js](../../deck/crew.js) draws the livery, the badges and the roof gear. The crew is on the `feat/crew-skins` branch of Exact Racing, so set `EXACT_RACING` to a checkout of that branch.

Each car is one compressed GLB and a WebP portrait for both desktop and mobile. Only an explicit selection downloads a model. A saved selection or another driver can use an existing local copy. Somebody without the download sees the regular car that [vehicle-options.js](../../deck/vehicle-options.js) names for that character, in the same paint. A saved character that leaves the roster falls back to the regular car and its saved paint.

To add a car, put its ID in CHARACTERS in [build.py](build.py), in the roster, in [powertrain.rs](../../logic/src/powertrain.rs) and in [crew.js](../../deck/crew.js), and its exhaust position in [tyre-effects.js](../../deck/tyre-effects.js). Then regenerate the files from the game root before rebuilding every city.

```sh
export EXACT_RACING=../exact-racing-skins
uv run scene/production/build.py --characters
bun scene/production/crew.mjs
bun scene/production/portraits.mjs
bun test scene/{character-packs,vehicle-model}.test.mjs
```

With the Toronto game running, `bun scene/check-characters.mjs` selects, drives, reloads and removes the crew on desktop and touch.
