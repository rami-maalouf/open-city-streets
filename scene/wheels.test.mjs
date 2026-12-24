import { expect, test } from "bun:test";
import { lampPosition } from "../deck/lenses.js";
import { carLoader } from "../deck/vector.js";
import { trafficFiles } from "../deck/vehicle-options.js";
import { splitWheels } from "../deck/wheels.js";

const loader = carLoader();

for (const dir of ["", "mobile/"]) {
  for (const name of trafficFiles) {
    test(dir + name + " keeps four intact wheels, lights and paint on the traffic copy", async () => {
      const file = Bun.file(new URL("../deck/" + dir + name, import.meta.url));
      const { scene } = await loader.parseAsync(await file.arrayBuffer(), "");
      const mesh = scene.getObjectByName("Mesh");
      const { geometry } = mesh;
      const { parts, front, rear, plate, radius, axles, track } = splitWheels(mesh);
      const { position: points, uv } = geometry.attributes;
      const batches = [...parts, front, rear];
      expect(geometry.index.count / 3).toBeLessThan(3600);
      expect(batches.reduce((n, p) => n + p.index.count, 0)).toBe(geometry.index.count);
      expect(plate[2]).toBeLessThan(axles[0] - radius);
      for (const [lamp, sign] of [[front, 1], [rear, -1]]) {
        const { x, y, z } = lampPosition(lamp, sign);
        expect(x).toBeGreaterThan(0.5);
        expect(sign * z).toBeGreaterThan(2);
        expect([...lamp.index.array].some((i) =>
          points.getX(i) === x && points.getY(i) === y && points.getZ(i) + sign * 0.02 === z
        )).toBeTrue();
      }
      const claimed = new Set();
      for (const [i, part] of batches.entries()) {
        expect(part.attributes.position).toBe(points);
        expect(part.index.count).toBeGreaterThan(36);
        const wheels = new Set();
        for (const id of new Set(part.index.array)) {
          if (claimed.has(id)) throw new Error("a rotating triangle shares a vertex with another part");
          claimed.add(id);
          const slot = uv.getY(id) * 4;
          const kind = uv.getX(id);
          if (i === 0) {
            if (slot !== 0 || (kind !== 0 && kind !== 1)) throw new Error("lamp or tyre in body");
          } else if (i >= 3) {
            if (kind !== 2 - i || slot !== 0) throw new Error("mixed lamp finish");
          } else {
            if (Math.ceil(slot / 2) !== i || kind !== 0) throw new Error("wheel on wrong axle");
            wheels.add(slot);
          }
        }
        if (i === 1 || i === 2) expect(wheels.size).toBe(2);
      }
      for (let wheel = 0; wheel < 4; wheel++) {
        const axle = Math.floor(wheel / 2);
        const x = track[axle] * (wheel % 2 ? 1 : -1);
        const contacts = Array(72).fill(Infinity);
        for (const id of new Set(parts[axle + 1].index.array)) {
          if (uv.getY(id) * 4 !== wheel + 1) continue;
          if (Math.abs(points.getX(id) - x) > 0.15) throw new Error("wheel outside its hub");
          const y = points.getY(id) - radius;
          const z = points.getZ(id) - axles[axle];
          for (let j = 0; j < contacts.length; j++) {
            const angle = (Math.PI * 2 * j) / contacts.length;
            contacts[j] = Math.min(contacts[j], radius + y * Math.cos(angle) - z * Math.sin(angle));
          }
        }
        // a 16-sided silhouette should stay within eight mm throughout a revolution.
        expect(Math.max(...contacts.map(Math.abs))).toBeLessThan(0.008);
      }
    });
  }
}
