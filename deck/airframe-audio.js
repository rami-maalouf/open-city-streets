// what an aircraft tells its passengers: the doors, the pump and the locks of the gear, the
// motor of the flaps, the wheels that meet the runway and the spoilers. each sound belongs to
// the frame that moves its part, so a replay sounds like the landing itself.
import { strikeSound } from "./wheel-audio.js";

// each blow wakes a few tones in the structure, and something slaps, see wheel-audio.js.
const voices = {
  // the doors open and the legs leave their hooks.
  release: { tones: [[73, 1, 0.05], [148, 0.6, 0.045], [421, 0.18, 0.03]], slap: [900, 1, 0.022] },
  lock: { tones: [[59, 1, 0.08], [123, 0.8, 0.06], [327, 0.3, 0.05], [748, 0.1, 0.03]], slap: [1400, 1, 0.016] },
  mains: { tones: [[33, 1, 0.17], [48, 0.9, 0.13], [86, 0.5, 0.08]], slap: [250, 1.3, 0.1] },
  nose: { tones: [[45, 1, 0.09], [72, 0.7, 0.07], [137, 0.25, 0.05]], slap: [320, 1.1, 0.05] },
  // the covers of the cabin and what lies behind them.
  rattle: { tones: [[963, 0.35, 0.018], [1840, 0.3, 0.012], [2470, 0.2, 0.01]], slap: [4800, 0.9, 0.008] },
  spoilers: { tones: [[52, 1, 0.1], [97, 0.7, 0.08], [214, 0.3, 0.05]], slap: [700, 1, 0.03] },
};
// a seat beside the wing hears the parts through the wall, the captain sits far in front of
// them, and outside the air carries less of the blows.
const places = { window: [1, 1300], driver: [0.42, 800], outside: [0.6, 5200] };
const nose = 0.006;

// compare the parts with the frame before. nothing sounds while nothing moves.
export function partsMix(now, before) {
  const quiet = { pump: 0, motor: 0, release: false, lock: false, contact: 0, nose: false, spoilers: false };
  if (!before || now.jumped) return quiet;
  const moves = (key) => Math.abs(now[key] - before[key]) > 1e-5, ends = (gear) => gear < 1e-3 || gear > 0.999;
  return {
    pump: Number(moves("gear")),
    motor: Number(moves("flap")),
    release: moves("gear") && ends(before.gear) && !ends(now.gear),
    lock: moves("gear") && ends(now.gear) && !ends(before.gear),
    contact: now.contact,
    nose: before.nose >= nose && now.nose < nose,
    spoilers: before.spoiler < 0.08 && now.spoiler >= 0.08,
  };
}

export function airframeAudio(audio, output, noise) {
  const buffers = {};
  let wall, bed, before, idle = 0;
  const gain = (target, value = 0) => {
    const node = audio.createGain();
    node.gain.value = value;
    node.connect(target);
    return node;
  };
  const filter = (type, hertz, q, target) => {
    const node = audio.createBiquadFilter();
    node.type = type;
    node.frequency.value = hertz;
    node.Q.value = q;
    node.connect(target);
    return node;
  };
  // the sounds that last exist only while something moves or the air pulls at it.
  function wake() {
    const out = gain(wall, 1), pump = gain(out), motor = gain(out), air = gain(out), growl = gain(out);
    const pumpTone = filter("lowpass", 760, 1.2, pump), motorTone = filter("lowpass", 1100, 0.7, motor), growlTone = filter("lowpass", 330, 0.8, growl);
    const turn = (type, hertz, target) => {
      const source = audio.createOscillator();
      source.type = type;
      source.frequency.value = hertz;
      source.connect(target);
      source.start();
      return source;
    };
    const turning = [turn("sawtooth", 188, pumpTone), turn("triangle", 379, pumpTone), turn("sawtooth", 263, motorTone), turn("sawtooth", 84, growlTone), turn("sawtooth", 85.7, growlTone)];
    const airTone = filter("bandpass", 205, 0.55, air), hiss = filter("bandpass", 1150, 1.6, gain(pump, 0.5));
    noise.connect(airTone);
    noise.connect(hiss);
    bed = {
      pump: pump.gain, motor: motor.gain, air: air.gain, growl: growl.gain, pitch: turning[0].frequency, over: turning[1].frequency,
      end() {
        for (const source of turning) source.stop();
        noise.disconnect(airTone);
        noise.disconnect(hiss);
        out.disconnect();
        bed = null;
      },
    };
  }
  function blow(name, loud, wait = 0, speed = 1) {
    if (!buffers[name]) {
      const samples = strikeSound(voices[name], audio.sampleRate, 0.9);
      buffers[name] = audio.createBuffer(1, samples.length, audio.sampleRate);
      buffers[name].copyToChannel(samples, 0);
    }
    const source = audio.createBufferSource();
    source.buffer = buffers[name];
    source.playbackRate.value = speed * (0.96 + 0.08 * Math.random());
    source.connect(gain(wall, loud));
    source.start(audio.currentTime + wait);
  }
  function rattle(loud) {
    for (let i = 0; i < 6; i++) blow("rattle", loud * (1 - i * 0.14) * (0.5 + 0.5 * Math.random()), 0.03 + 0.07 * i + 0.04 * Math.random(), 0.8 + 0.5 * Math.random());
  }
  function update(parts, { speed, jet, state }, view) {
    const now = audio.currentTime, mix = partsMix(parts, before), [near, top] = places[view] ?? places.outside;
    before = { ...parts };
    wall ??= filter("lowpass", top, 0.5, output);
    wall.frequency.setTargetAtTime(top, now, 0.05);
    if (mix.release) blow("release", 0.3 * near);
    if (mix.lock) {
      // the left leg and the right one never lock together.
      blow("lock", 0.42 * near);
      blow("lock", 0.3 * near, 0.17, 1.07);
    }
    if (mix.contact) {
      const hard = Math.min(1, 0.4 + mix.contact / 4);
      blow("mains", 1.5 * hard * near);
      blow("mains", 1.1 * hard * near, 0.085, 1.08);
      if (view) rattle(0.16 * hard * near);
    }
    if (mix.nose) blow("nose", 0.7 * near);
    if (mix.spoilers) blow("spoilers", 0.4 * near, 0.05);
    // the legs and the spoilers stand in the wind, and it pulls at them with the square of the speed.
    const wind = state === 5 ? 0 : Math.min(1.4, (speed / 62) ** 2), open = parts.gear * 0.5 + mix.pump * 0.35 + parts.spoiler * 0.9;
    const air = 0.2 * near * wind * open, growl = jet ? 0 : 0.05 * near * parts.spoiler * Math.min(1, speed / 45);
    if (air > 0.002 || mix.pump || mix.motor) idle = now + 1.5;
    if (now > idle) return void bed?.end();
    if (!bed) wake();
    bed.pump.setTargetAtTime(0.022 * near * mix.pump, now, mix.pump ? 0.12 : 0.05);
    bed.motor.setTargetAtTime(0.012 * near * mix.motor, now, 0.06);
    bed.air.setTargetAtTime(air, now, 0.12);
    bed.growl.setTargetAtTime(growl, now, 0.15);
    // the pump works harder the farther the legs hang in the wind.
    bed.pitch.setTargetAtTime(188 + 26 * parts.gear, now, 0.1);
    bed.over.setTargetAtTime(379 + 53 * parts.gear, now, 0.1);
  }
  function rest() {
    before = undefined;
    bed?.end();
  }
  return { update, rest };
}
