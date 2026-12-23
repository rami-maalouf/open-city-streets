// the call for help of the 501, as the player sees it: a line of text, a pin on the map and the gear
// of the truck.
import * as T from "./three.js";
import { chassis } from "./vehicle-data.js";
import { canvasMap } from "./surfaces.js";
import { towService } from "./tow-service.js";

const arrow = '<path d="M12 20V5m-6 6 6-6 6 6"/>';
const triangle = '<path d="M12 4 21 19.5H3Z"/><path d="M12 10v4.5m0 2.4v.1"/>';
const tick = '<path d="m5 12.5 4.5 4.5L19 7.5"/>';
const cross = '<path d="m5 5 14 14M19 5 5 19"/>';
const icon = (path) => `<svg viewBox="0 0 24 24" aria-hidden="true">${path}</svg>`;

// stripes at the back of the truck, its trade on the doors, a bar for the lamps and the frame that
// holds a towed car.
function truckGear(roof) {
  const map = canvasMap(512, 128, (ctx) => {
    ctx.fillStyle = "#1d2024";
    ctx.fillRect(0, 0, 512, 128);
    ctx.fillStyle = "#f7b51d";
    ctx.fillRect(0, 0, 480, 128);
    ctx.fillStyle = "#1d2024";
    ctx.textAlign = "center";
    ctx.font = "900 104px Arial";
    ctx.fillText("TOW", 370, 101, 196);
    ctx.beginPath();
    ctx.rect(0, 0, 256, 128);
    ctx.clip();
    ctx.strokeStyle = "#a51d1a";
    ctx.lineWidth = 22;
    for (const side of [-1, 1])
      for (let x = 22; x < 260; x += 60) {
        ctx.beginPath();
        ctx.moveTo(128 + side * (x - 80), 140);
        ctx.lineTo(128 + side * (x + 48), -12);
        ctx.stroke();
      }
  });
  map.flipY = true;
  const { halfLength, halfWidth } = chassis.trail;
  const box = (w, h, d) => {
    const shape = new T.BoxGeometry(w, h, d);
    for (let i = 0; i < shape.attributes.uv.count; i++) shape.attributes.uv.setXY(i, 0.97, 0.5);
    return shape;
  };
  const sign = (w, h, from, to) => {
    const shape = new T.PlaneGeometry(w, h),
      { uv } = shape.attributes;
    for (let i = 0; i < uv.count; i++) uv.setX(i, from + uv.getX(i) * (to - from));
    return shape;
  };
  const material = new T.MeshStandardMaterial({ map, roughness: 0.55 });
  const fixed = [
    sign(1.36, 0.24, 0, 0.5).rotateY(Math.PI).translate(0, 0.62, -halfLength - 0.03),
    ...[-1, 1].map((side) => sign(0.86, 0.4, 0.52, 0.93).rotateY((side * Math.PI) / 2).translate(side * (halfWidth - 0.015), 1.02, 0.3)),
    box(1.2, 0.07, 0.3).translate(0, roof + 0.05, -0.1),
  ];
  const frame = [-1, 1].map((side) =>
    box(0.07, 0.07, 1.05).rotateY(side * 0.42).translate(side * 0.21, 0.44, -halfLength - 0.45),
  );
  const gear = new T.Group();
  for (const parts of [fixed, frame]) gear.add(new T.Mesh(T.mergeGeometries(parts), material));
  for (const mesh of gear.children) mesh.castShadow = true;
  return gear;
}

function words(call, player) {
  const { state, name, away } = call;
  if (state === "clear")
    return [
      call.tram ? `The ${call.tram.line.route} is moving again` : "The tracks are clear again",
      !call.called ? "A city crew towed the car" : call.blocked ? "Your tow cleared the tracks" : "You kept the tracks clear for the tow",
    ];
  if (call.inTheWay && call.sent) return ["Your car is on the tracks", "Move it so the tow can get through"];
  if (call.sent)
    return [
      { stalled: "Tow truck on its way", coming: "Tow truck on its way", passing: "Tow truck arriving", backing: "Backing up to the car", hooking: "Hooking up the car" }[state] ?? "Clearing the tracks",
      "501 blocked at " + name,
    ];
  const far = away > 950 ? (away / 1000).toFixed(1) + " km" : Math.round(away / 10) * 10 + " m";
  const near = player.walking ? "Talk to the driver on the sidewalk" : "Park off the tracks and talk to the driver";
  return ["501 blocked at " + name, away > 60 ? "A car broke down on the tracks · " + far : near];
}

export function createCallout({ view, scene, cars, transit, walkers, sound, focus }) {
  const service = towService(transit.rail, transit.streets, walkers.guests);
  const css = document.createElement("link");
  css.rel = "stylesheet";
  css.href = new URL("callout.css", import.meta.url).href;
  view.append(css);
  const chip = document.createElement("div");
  chip.className = "call-out";
  chip.hidden = true;
  chip.setAttribute("role", "status");
  chip.innerHTML = `<span class="sign">${icon(arrow)}</span><span><strong></strong><small></small></span>
    <button type="button" aria-label="Leave it to the city" title="Leave it to the city">${icon(cross)}</button>`;
  view.append(chip);
  const [sign, text, button] = chip.children;
  button.onclick = () => {
    service.decline();
    focus();
  };
  let gear,
    beep = 0,
    drawn;

  function show(call, player) {
    const tag = call ? [call.state, call.spot.x.toFixed(2), call.spot.z.toFixed(2)].join() : "";
    if (view.dataset.call !== tag) view.dataset.call = tag;
    // the driver speaks for the call. whoever leaves it to the city hears no more of it, unless the
    // truck passes by.
    const wanted = call && walkers.greeting !== call.driver && (call.state === "clear" ? call.driver.busy && call.away < 200 : call.called || (!call.declined && (!call.sent || call.away < 120)));
    if (chip.hidden !== !wanted) chip.hidden = !wanted;
    if (!wanted) return;
    const lines = words(call, player);
    for (const [i, line] of lines.entries()) if (text.children[i].textContent !== line) text.children[i].textContent = line;
    if (button.hidden !== !!call.sent) button.hidden = !!call.sent;
    const figure = call.state === "clear" ? tick : !call.sent && call.away > 60 ? arrow : triangle;
    if (drawn !== figure) sign.innerHTML = icon((drawn = figure));
    if (figure === arrow) {
      const turn = Math.atan2(call.spot.x - player.x, player.z - call.spot.z) - player.heading;
      sign.firstChild.style.transform = `rotate(${Math.round((turn * 180) / Math.PI)}deg)`;
    }
  }

  return {
    get call() {
      return service.call;
    },
    // the bonnet of the car steams until the truck has it.
    get steam() {
      const { call } = service;
      if (!call || call.away > 200 || call.truck?.load || call.state === "hooking") return null;
      const { x, z, dx, dz } = call.car;
      return { x: x + 1.55 * dx, z: z + 1.55 * dz };
    },
    get pin() {
      return chip.hidden || service.call.state === "clear" ? null : service.call.spot;
    },
    update(player, dt, free) {
      service.update(dt, player, free);
      const { call } = service,
        truck = call?.truck;
      show(call, player);
      if (truck && !gear) scene.add((gear = truckGear(new T.Box3().setFromBufferAttribute(cars[1].geometry.attributes.position).max.y)));
      if (gear) gear.visible = !!truck;
      if (!truck) return;
      gear.position.set(truck.x, 0.018, truck.z);
      gear.rotation.y = Math.atan2(truck.dx, truck.dz) - (truck.recovery?.angle ?? 0);
      gear.children[1].visible = !!truck.load || call.state === "hooking";
      beep = call.state === "backing" ? beep - dt : 0;
      if (call.state === "backing" && beep <= 0) {
        beep = 0.85;
        sound.reversing(Math.hypot(truck.x - player.x, truck.z - player.z));
      }
    },
    dispose() {
      css.remove();
      chip.remove();
      if (!gear) return;
      gear.removeFromParent();
      gear.children[0].material.map.dispose();
      gear.children[0].material.dispose();
      for (const mesh of gear.children) mesh.geometry.dispose();
    },
  };
}
