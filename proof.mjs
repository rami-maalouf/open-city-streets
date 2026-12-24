#!/usr/bin/env bun
// engine and driver checks for the city. the garage and browser rendering
// have their own tests in scene/check-garage.mjs and scene/vehicle-model.test.mjs.
import { resolve } from "node:path";
import { readFileSync } from "node:fs";

const { proof, completedWorldFrame, worldPixels } = process.env.EXACT
  ? await import(resolve(process.env.EXACT, "game/proof.mjs"))
  : await import("./.exact/checkout/game/proof.mjs");

const play = (session) => session.world("world");

async function dashboard(session) {
  const { nodes } = await session.tree();
  const text = (id) => nodes.find((n) => n.props?.testId === id).props.text;
  const [x, z, , carX, carZ, , walking, speed] = text("city-pose").split(",").map(Number);
  return { x, z, carX, carZ, walking, speed, kmh: Number(text("speed")), damage: Number(text("damage")) };
}

if (import.meta.main)
  await proof(import.meta, async ({ open, check, out, host, pin, pinSave, say }) => {
    if (process.argv.includes("--screenshot-only")) {
      check("screenshot uses web", host === "web");
      const shot = await open();
      await play(shot);
      await shot.screenshot(resolve(out, "game.png"));
      await shot.close();
      return;
    }

    // retain the sdk's render and save checks for every host.
    const first = await open();
    const world = await play(first);
    pin(0, await world.snapshot());
    await world.run(500);
    // the headless linux host draws no world. every other renderer must report
    // itself ready and its canvas, outside the hud, must not be one cleared colour.
    let shown;
    if (host !== "linux") {
      const shot = await first.screenshot(resolve(out, "game.png"));
      shown = worldPixels(
        readFileSync(resolve(out, "game.png")),
        shot,
        await first.layout(),
        await first.tree(),
      );
      const frame = completedWorldFrame(shown, (await first.state()).world?.[0]);
      if (frame.fallback)
        say("NOTE the HUD covers the whole canvas: the frame fact rests on ready and the first-draw report");
      check("the GPU host presents a completed frame of the world", frame.ok, frame);
    }
    await world.save(resolve(out, "checkpoint.world"));
    const checkpoint = await world.snapshot();
    await world.run(500);
    const continued = await world.snapshot();
    await world.save(resolve(out, "continued.world"));
    pinSave("continuation", resolve(out, "continued.world"));
    await first.close();
    const restored = await open({ fresh: true, world: resolve(out, "checkpoint.world") });
    const loaded = await play(restored);
    check(
      "a fresh process restores the save",
      JSON.stringify(await loaded.snapshot()) === JSON.stringify(checkpoint),
    );
    await loaded.run(500);
    check(
      "a fresh process continues identically",
      JSON.stringify(await loaded.snapshot()) === JSON.stringify(continued),
    );
    await loaded.save(resolve(out, "restored.world"));
    check(
      "continuation saves are byte-identical",
      readFileSync(resolve(out, "continued.world")).equals(readFileSync(resolve(out, "restored.world"))),
    );
    await restored.close();

    const session = await open({ fresh: true });
    const driver = play(session);
    const start = await dashboard(session);
    check(
      "a fresh drive starts in the undamaged car",
      start.walking === 0 &&
        start.kmh === 0 &&
        start.damage === 0 &&
        start.x === start.carX &&
        start.z === start.carZ,
      start,
    );
    await driver.hold("KeyE", 100);
    const outside = await dashboard(session);
    check(
      "the car stays parked when the driver gets out",
      outside.walking === 1 && outside.carX === start.carX && outside.carZ === start.carZ,
      outside,
    );
    await driver.run(100);
    await driver.hold("KeyE", 100);
    await driver.hold("KeyW", 1200);
    const moving = await dashboard(session);
    check(
      "driver and car move together after getting back in",
      moving.walking === 0 &&
        moving.carX === moving.x &&
        moving.carZ === moving.z &&
        Math.hypot(moving.x - start.x, moving.z - start.z) > 1 &&
        moving.speed > 1,
      moving,
    );
    check(
      "the dashboard converts metres per second to kilometres per hour",
      Math.abs(moving.kmh - moving.speed * 3.6) <= 0.51,
      moving,
    );
    await driver.hold("Space", 800);
    const stopped = await dashboard(session);
    check(
      "braking reduces road speed without damaging the car",
      stopped.kmh < moving.kmh && stopped.damage === 0,
      stopped,
    );
    await session.close();
  });
