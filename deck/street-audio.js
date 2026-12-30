// fetch just the line being said. a late download must not speak over the next encounter.
export function playReply(context, output, clip, delay) {
  const start = context.currentTime + delay;
  const request = new AbortController();
  let source;
  async function play() {
    try {
      const response = await fetch(new URL("greetings/" + clip + ".mp3", import.meta.url), { signal: request.signal });
      if (!response.ok) return;
      const buffer = await context.decodeAudioData(await response.arrayBuffer());
      if (request.signal.aborted || context.state === "closed" || context.currentTime > start + 0.5) return;
      source = context.createBufferSource();
      source.buffer = buffer;
      source.connect(output);
      source.start(Math.max(context.currentTime, start));
    } catch {
      // the caption still works offline and when the player walks away during loading.
    }
  }
  void play();
  return () => {
    request.abort();
    source?.stop();
  };
}

// short local recordings share the effects bus. decode at their native rate
// to keep the three buffers together below 12 mb on a 48 khz phone.
export function streetAudio(context, output, signal) {
  const filter = context.createBiquadFilter();
  filter.type = "lowpass";
  filter.Q.value = -3;
  filter.connect(output);
  const pan = context.createStereoPanner();
  pan.connect(filter);
  const decoder = globalThis.OfflineAudioContext ? new OfflineAudioContext(2, 1, 24000) : context;

  function layer(name, destination, loop = true) {
    const level = context.createGain();
    level.gain.value = 0;
    level.connect(destination);
    let buffer,
      playing = false,
      loading = false,
      next = 0,
      target = 0;
    async function load() {
      loading = true;
      try {
        const response = await fetch(new URL("ambience/" + name + ".mp3", import.meta.url), { signal });
        if (!response.ok) throw Error("street recording unavailable");
        buffer = await decoder.decodeAudioData(await response.arrayBuffer());
      } catch {
        // keep the live vehicle mix if a recording is offline.
        next = context.currentTime + 60;
      } finally {
        loading = false;
      }
      if (buffer && !signal.aborted) mix(target, 0.35);
    }
    function mix(volume, fade) {
      const now = context.currentTime;
      target = volume;
      if (!buffer) {
        if (volume >= 0.002 && !loading && now >= next) void load();
        return;
      }
      level.gain.setTargetAtTime(volume, now, fade);
      if (volume < 0.002 || playing || now < next) return;
      const source = context.createBufferSource();
      source.buffer = buffer;
      source.loop = loop;
      if (loop) {
        source.connect(level);
        source.start(now, Math.random() * buffer.duration);
      } else {
        // let groups pass with gaps so the same footsteps don't keep repeating.
        const envelope = context.createGain();
        source.connect(envelope).connect(level);
        envelope.gain.setValueAtTime(0, now);
        envelope.gain.linearRampToValueAtTime(1, now + 1);
        envelope.gain.setValueAtTime(1, now + buffer.duration - 2);
        envelope.gain.linearRampToValueAtTime(0, now + buffer.duration);
        source.onended = () => {
          playing = false;
          next = context.currentTime + 7 + Math.random() * 15;
        };
        source.start(now);
      }
      playing = true;
    }
    return mix;
  }

  const day = layer("day", filter);
  const night = layer("night", filter);
  const sidewalk = layer("sidewalk", pan, false);
  return {
    update(eye, people, axis, hour, inside, traffic, snow) {
      let crowd = 0,
        balance = 0;
      for (const person of people) {
        const dx = person.x - eye.x,
          dz = person.z - eye.z;
        const distance = Math.hypot(dx, dz, (eye.roadY ?? 0) - (person.y ?? 0));
        if (distance > 24) continue;
        const weight = (1 - distance / 24) ** 2;
        crowd += weight;
        balance += (weight * (dx * axis[0] + dz * axis[2])) / Math.max(1, distance);
      }
      const daylight = Math.max(0, Math.min(1, (hour - 5) / 2, (21 - hour) / 2));
      const exposure = (inside ? 0.45 : 1) * (snow ? 0.72 : 1);
      const activity = Math.min(1, traffic + crowd / 3);
      const busy = exposure * (0.6 + 0.4 * activity);
      filter.frequency.setTargetAtTime(inside ? 1050 : snow ? 3300 : 8500, context.currentTime, 0.15);
      pan.pan.setTargetAtTime((0.8 * balance) / (crowd + 0.01), context.currentTime, 0.3);
      day(0.15 * busy * daylight, 0.5);
      night(0.063 * busy * (1 - daylight), 0.5);
      sidewalk(0.085 * exposure * Math.min(1, crowd / 2.5), 0.27);
    },
    leave() {
      day(0, 0.06);
      night(0, 0.06);
      sidewalk(0, 0.06);
    },
  };
}
