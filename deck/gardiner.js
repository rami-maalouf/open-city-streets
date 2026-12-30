import * as T from "./three.js";
import { canvasMap } from "./surfaces.js";
import { carriageways } from "./carriageways.js";

// the shortcuts start on lake shore, just before the entrance line. both
// continue to use the regular road controls and the signed physical ramps.
export const approaches = [
  { x: 294.47, z: 217, heading: -0.189, name: "Gardiner E", exit: "Jarvis St" },
  { x: -577.92, z: -1746.16, heading: 2.868, name: "Gardiner W", exit: "Spadina Ave" },
];

export function highwaySigns(scene) {
  const steel = new T.MeshStandardMaterial({ color: 0x969b9c, roughness: 0.62, metalness: 0.35 });
  const posts = [];
  for (const [i, lane] of carriageways.entries()) {
    for (const index of [1, Math.floor(lane.length / 2), lane.length - 62]) {
      const [x, z, y, width] = lane[index];
      const [u, v] = lane[index + 1];
      const group = new T.Group();
      group.position.set(x, y, z);
      group.rotation.y = -Math.atan2(u - x, z - v);
      const exiting = index > lane.length / 2;
      const texture = canvasMap(768, 256, (ctx) => {
        ctx.fillStyle = "#006345";
        ctx.fillRect(0, 0, 768, 256);
        ctx.strokeStyle = ctx.fillStyle = "#f8fff9";
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.roundRect(9, 9, 750, 238, 18);
        ctx.stroke();
        ctx.textAlign = "center";
        ctx.font = "bold 52px Arial";
        ctx.fillText(exiting ? "EXIT   350 m" : i ? "WEST" : "EAST", 384, 72);
        ctx.font = "bold 76px Arial";
        ctx.fillText(exiting ? approaches[i].exit : "Gardiner Expy", 384, 157);
        ctx.beginPath();
        ctx.moveTo(384, 175);
        ctx.lineTo(384, 223);
        ctx.moveTo(359, 200);
        ctx.lineTo(384, 223);
        ctx.lineTo(409, 200);
        ctx.stroke();
      });
      texture.flipY = true;
      const sign = new T.Mesh(new T.PlaneGeometry(6.6, 2.2), new T.MeshBasicMaterial({ map: texture }));
      sign.position.set(0, 6.1, 0.1);
      group.add(sign);
      group.updateMatrix();
      const bar = (w, h, d, a, b, c = 0) =>
        posts.push(new T.BoxGeometry(w, h, d).translate(a, b, c).applyMatrix4(group.matrix));
      bar(6.63, 2.23, 0.14, 0, 6.1);
      bar(width * 2, 0.16, 0.22, 0, 5.34);
      for (const side of [-1, 1]) bar(0.18, 5.4, 0.18, side * (width - 0.1), 2.7);
      // who comes the other way sees the rails that hold the sheet.
      for (const high of [5.35, 6.1, 6.85]) bar(6.5, 0.1, 0.1, 0, high, -0.12);
      for (const side of [-1, 1]) bar(0.14, 2.3, 0.14, side * 1.9, 6.15, -0.22);
      scene.add(group);
    }
  }
  scene.add(new T.Mesh(T.mergeGeometries(posts), steel));
}
