import { emiratesCalligraphy } from "./airliner-middle-east.js";

// the wing of the a380: metal slats, spoiler panels and three hinged trailing sections. x runs
// to the tip in metres, y over the chord.
export function a380Wing(c, w, h, profile, spec) {
  const tip = spec.wing.at(-1)[0], hinge = spec.flaps[0][2];
  c.scale(w / tip, h);
  const surface = c.createLinearGradient(0, 0, 0, 1);
  for (const [t, color] of [
    [0, "#e4e9ec"],
    [0.148, "#dfe6ea"],
    [0.16, "#c6ced5"],
    [0.38, "#b8c3cb"],
    [0.605, "#c5cdd3"],
    [0.61, "#e7ebee"],
    [0.77, "#d4dbe2"],
    [0.78, "#fafcfd"],
    [1, "#bcc6cf"],
  ])
    surface.addColorStop(t, color);
  c.fillStyle = surface;
  c.fillRect(0, 0, tip, 1);
  c.fillStyle = "#445263b0";
  for (const t of [0.157, 0.607, 0.957]) c.fillRect(3, t, tip - 3, 0.005);
  for (const x of [5.3, 8.1, 11.5, 14.15, 17.65, 20.2, 23.1, 26.3, 30.5, 34.5, 38.3]) {
    c.fillRect(x, 0.018, 0.039, 0.141);
    c.fillRect(x, 0.61, 0.06, 0.158);
    c.fillRect(x + 0.16, 0.617, 0.38, 0.014);
  }
  for (const x of [4.45, 11.5, 17.65, 26.3, 30.5, 34.5, 38.3]) c.fillRect(x, hinge, 0.063, 1 - hinge);
  c.fillStyle = "#35414c";
  for (const t of [0.193, 0.57]) c.fillRect(3, t, 24.4, 0.004);
  c.fillRect(27.4, 0.193, 0.04, 0.381);
}

// the outside of each fence carries white calligraphy. the flag faces the cabin.
export function a380Fence(c) {
  c.fillStyle = "#da1026";
  c.fillRect(0, 0, 512, 256);
  emiratesCalligraphy(c, 123, 70, 126, 90, "#ffffff");
  for (const [index, color] of ["#008549", "#ffffff", "#12161c"].entries()) {
    c.fillStyle = color;
    c.beginPath();
    c.moveTo(300, 5 + index * 49);
    c.quadraticCurveTo(378, 56 + index * 53, 520, 35 + index * 60);
    c.lineTo(520, 96 + index * 60);
    c.quadraticCurveTo(378, 110 + index * 53, 300, 55 + index * 49);
    c.closePath();
    c.fill();
  }
}
