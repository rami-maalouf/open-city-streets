// what the wheels say about the road: one short sound for each knock of ride.js, and a
// bed of noise under the ground that hums. a knock starts at the moment its wheel met
// the edge, not at the next frame, so the gap between two axles is right at any speed.
import { dice } from "./street-map.js";
import { grounds, groove } from "./street-surface.js";

// a blow wakes a few tones in the car and in the thing under the tyre, and the rubber
// slaps. each tone has its hertz, its share and the seconds it needs to fade, and the
// slap the highest hertz in it.
const thump = [[57, 1, 0.05], [88, 0.7, 0.04], [139, 0.3, 0.03]];
const voices = {
  road: { tones: thump, slap: [520, 1.1, 0.02] },
  slab: { tones: [[64, 1, 0.035], [117, 0.7, 0.03], [204, 0.25, 0.02]], slap: [1300, 1, 0.013] },
  rail: { tones: [[61, 1, 0.045], [124, 0.7, 0.035], [688, 0.2, 0.04], [1490, 0.1, 0.03]], slap: [1900, 1, 0.011] },
  lid: { tones: [[68, 1, 0.05], [212, 0.4, 0.05], [431, 0.3, 0.06], [1130, 0.12, 0.05]], slap: [1600, 0.9, 0.014] },
  plate: { tones: [[52, 1, 0.12], [109, 0.8, 0.13], [243, 0.5, 0.15], [517, 0.3, 0.13], [968, 0.14, 0.09]], slap: [1500, 0.9, 0.02] },
  water: { tones: [[74, 0.3, 0.05]], slap: [3400, 1, 0.13] },
  grate: { tones: [[71, 0.8, 0.05], [335, 0.4, 0.05], [782, 0.3, 0.045], [1660, 0.14, 0.03]], slap: [2100, 1.1, 0.024] },
};
const voiceOf = { steel: "plate", iron: "lid", grate: "grate", rail: "rail", concrete: "slab", setts: "slab", brick: "slab", grooved: "slab", water: "water" };
// how a rolling tyre sounds on what is not asphalt: how loud, its middle hertz, and the
// metres between two stones or bars, which make it hum.
const beds = { concrete: [0.35, 1050], setts: [1.6, 230, 0.11], brick: [0.9, 380, 0.1], grooved: [1.2, 520, groove], steel: [0.6, 480], grate: [1, 760, 0.05], flags: [0.35, 850], water: [0.7, 2300] };
// seconds between a knock and its sound: about as long as its picture takes to the screen.
const lead = 0.025;

export function strikeSound({ tones, slap: [top, loud, fade] }, rate, seconds = 0.4) {
  const samples = new Float32Array(Math.ceil(seconds * rate)), low = 1 - Math.exp((-2 * Math.PI * top) / rate);
  let soft = 0, peak = 0;
  for (let i = 0; i < samples.length; i++) {
    const t = i / rate;
    soft += ((dice(i, 5) & 0xffff) / 0x8000 - 1 - soft) * low;
    let x = soft * loud * Math.exp(-t / fade);
    for (const [hz, share, seconds] of tones) x += share * Math.exp(-t / seconds) * Math.sin(2 * Math.PI * hz * t);
    samples[i] = x * Math.min(1, t / 0.0015);
    peak = Math.max(peak, Math.abs(samples[i]));
  }
  return samples.map((x) => x / peak);
}

export function wheelAudio(audio, output, noise) {
  const gain = (target, value = 0) => {
    const node = audio.createGain();
    node.gain.value = value;
    node.connect(target);
    return node;
  };
  const filter = (type, hertz, target) => {
    const node = audio.createBiquadFilter();
    node.type = type;
    node.frequency.value = hertz;
    node.connect(target);
    return node;
  };
  // the cabin keeps the high tones out.
  const cabin = filter("lowpass", 7000, output);
  const sides = [-1, 1].map((side) => {
    const node = audio.createStereoPanner();
    node.pan.value = side * 0.2;
    node.connect(cabin);
    return node;
  });
  const bed = gain(cabin), band = filter("bandpass", 400, bed);
  noise.connect(band);
  const hum = gain(cabin), stones = audio.createOscillator();
  stones.type = "triangle";
  stones.connect(hum);
  stones.start();
  const buffers = {};
  function bufferOf(name) {
    if (!buffers[name]) {
      const samples = strikeSound(voices[name], audio.sampleRate);
      buffers[name] = audio.createBuffer(1, samples.length, audio.sampleRate);
      buffers[name].copyToChannel(samples, 0);
    }
    return buffers[name];
  }
  function strike({ at, wheel, front, left, force, ground, from }, inside, time) {
    const name = voiceOf[grounds[ground]] ?? voiceOf[grounds[from]] ?? "road";
    // the driver sits near the front axle, and the camera behind the car near the rear one.
    const near = front === inside ? 1 : 0.7;
    const source = audio.createBufferSource();
    source.buffer = bufferOf(name);
    // no two blows are the same.
    source.playbackRate.value = (front ? 1 : 0.93) * (0.94 + (dice(Math.floor(at), wheel) & 127) / 1000);
    source.connect(gain(sides[left ? 0 : 1], 0.8 * near * (force / 24)));
    source.start(time);
  }

  // the simulation counts ticks and the loudspeaker seconds. frames come unevenly, so
  // the way from one to the other follows them slowly.
  let origin = null, next = 0;
  function roll({ knocks, corners }, { ticks, speed, walking }, inside) {
    const now = audio.currentTime, due = now - ticks / 60;
    origin = origin === null || Math.abs(due - origin) > 0.1 ? due : origin + (due - origin) * 0.05;
    for (const knock of knocks) strike(knock, inside, Math.max(now, origin + knock.at / 60 + lead));
    if (now < next) return;
    next = now + 0.05;
    const pace = walking ? 0 : Math.min(1, Math.abs(speed) / 14);
    let level = 0, hertz = 0, humming = 0, pitch = 0;
    for (const { ground, wading } of corners) {
      const [loud, middle, stone] = wading ? beds.water : (beds[grounds[ground]] ?? [0, 0]);
      level += loud / 4;
      hertz += (loud * middle) / 4;
      if (stone) humming += loud / 4, pitch = Math.abs(speed) / stone;
    }
    cabin.frequency.setTargetAtTime(inside ? 1100 : 7000, now, 0.05);
    sides.forEach(({ pan }, i) => pan.setTargetAtTime((i ? 1 : -1) * (inside ? 0.6 : 0.2), now, 0.05));
    bed.gain.setTargetAtTime(0.3 * level * pace, now, 0.03);
    if (level) band.frequency.setTargetAtTime(hertz / level, now, 0.03);
    hum.gain.setTargetAtTime(0.07 * humming * pace, now, 0.03);
    if (pitch) stones.frequency.setTargetAtTime(Math.min(320, pitch), now, 0.03);
  }
  function rest() {
    origin = null;
    for (const { gain } of [bed, hum]) gain.setTargetAtTime(0, audio.currentTime, 0.06);
  }
  return { roll, rest };
}
