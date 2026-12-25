// a road may lead far out of the city. the country along it lies in strips across the road. each one brings its
// roads, its houses and its heights when somebody comes near, looks at it or wants to go there. a strip that is
// here stays: all of them together are smaller than the map of the city. join() gets each one with its two edges.
const wait = 4000;

export function createStrips(profile, signal, join) {
  if (!profile) return { over: () => true, ready: async () => {}, count: 0 };
  const { from, long, count } = profile, asked = new Map(), here = new Set();

  async function fetchStrip(n) {
    const response = await fetch(new URL(`valley/${n}.json.gz`, import.meta.url), { signal });
    if (!response.ok) throw Error("Missing strip " + n);
    join(n, await unzip(await response.blob()), [from + n * long, from + (n + 1) * long]);
    here.add(n);
    strips.count = here.size;
  }
  function load(n) {
    if (!asked.has(n))
      asked.set(n, fetchStrip(n).catch((error) => {
        if (signal.aborted) return;
        console.warn("The country beyond the city is not there yet", error);
        // the line may be back in a moment.
        setTimeout(() => asked.delete(n), wait);
        throw error;
      }));
    return asked.get(n);
  }
  const first = (z) => Math.max(0, Math.floor((z - from) / long)), last = (z) => Math.min(count - 1, Math.floor((z - from) / long));
  const strips = {
    // how many are here.
    count: 0,
    // is all the country between two lines here? what is missing is on its way then.
    over(z0, z1) {
      let all = true;
      for (let n = first(z0); n <= last(z1); n++)
        if (!here.has(n)) {
          load(n).catch(() => {});
          all = false;
        }
      return all;
    },
    async ready(z0, z1) {
      const all = [];
      for (let n = first(z0); n <= last(z1); n++) all.push(load(n));
      await Promise.all(all);
    },
  };
  return strips;
}

// a server may send a packed file as it is, or tell the browser to open it.
export async function unzip(blob) {
  const magic = new Uint8Array(await blob.slice(0, 2).arrayBuffer()), packed = magic[0] === 31 && magic[1] === 139;
  return new Response(packed ? blob.stream().pipeThrough(new DecompressionStream("gzip")) : blob).json();
}
