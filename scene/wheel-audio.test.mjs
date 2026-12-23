// the moment a knock sounds, on a loudspeaker that only writes down what it should play.
import { expect, test } from "bun:test";
import { ground } from "../deck/street-surface.js";
import { wheelAudio } from "../deck/wheel-audio.js";

function speaker() {
  const played = [], levels = [];
  const param = () => ({ value: 0, setTargetAtTime(value) { this.value = value; } });
  const node = (more) => ({ connect(to) { this.to = to; return to; }, ...more });
  const audio = {
    currentTime: 0, sampleRate: 8000,
    createGain: () => node({ gain: param() }),
    createBiquadFilter: () => node({ frequency: param() }),
    createStereoPanner: () => node({ pan: param() }),
    createOscillator: () => node({ frequency: param(), start() {} }),
    createBuffer: (_, length) => ({ length, copyToChannel(samples) { this.samples = samples; } }),
    createBufferSource: () => node({ playbackRate: param(), start(time) { played.push({ time, buffer: this.buffer, level: this.to.gain.value, side: this.to.to }); } }),
  };
  return { audio, played, levels };
}
const corners = [0, 1, 2, 3].map(() => ({ ground: ground.asphalt }));
const knock = (at, front, left, over = ground.seal) => ({ at, wheel: (front ? 2 : 0) + left, front, left, force: 9, speed: 8, ground: over, from: ground.asphalt });

test("the gap between two axles survives a picture that stutters", () => {
  const { audio, played } = speaker(), { roll } = wheelAudio(audio, {}, { connect() {} });
  const axles = [knock(200.4, true, true), knock(261.7, false, true)];
  // frames of one, two or three ticks, and a clock that moves in blocks.
  for (let tick = 0, n = 0; tick < 400; n++) {
    const last = tick;
    tick += 1 + (n * n) % 3;
    audio.currentTime = Math.floor((tick / 60 + ((n * 7) % 5) / 1000) * 375) / 375;
    const knocks = axles.filter(({ at }) => at > last && at <= tick);
    roll({ knocks, corners }, { ticks: tick, speed: 8 }, true);
  }
  expect(played).toHaveLength(2);
  expect(played[1].time - played[0].time).toBeCloseTo((261.7 - 200.4) / 60, 2);
  // and the sound comes with the picture, not before it.
  expect(played[0].time - 200.4 / 60).toBeGreaterThan(0);
  expect(played[0].time - 200.4 / 60).toBeLessThan(0.05);
});

test("each wheel has its side, and each ground its voice", () => {
  const { audio, played } = speaker(), { roll } = wheelAudio(audio, {}, { connect() {} });
  const knocks = [knock(1, true, true, ground.steel), knock(1, true, false, ground.steel), knock(1, false, true), knock(1, true, true, ground.rail)];
  roll({ knocks, corners }, { ticks: 1, speed: 8 }, true);
  const [left, right, rear, rail] = played;
  expect(left.side.pan.value).toBeLessThan(-0.3);
  expect(right.side.pan.value).toBeGreaterThan(0.3);
  expect(left.buffer).toBe(right.buffer);
  expect(new Set([left.buffer, rear.buffer, rail.buffer]).size).toBe(3);
  // from the driver's seat the front axle is the near one.
  expect(rear.level).toBeLessThan(left.level);
});
