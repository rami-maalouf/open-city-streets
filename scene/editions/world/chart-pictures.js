// the pictures from space under the chart of a region, each with the land that it shows.

// a chart is never sharper than the screen. the browser makes a picture small without stopping the page.
async function small(source) {
  const whole = await createImageBitmap(source), ratio = Math.min(1, 2560 / Math.max(whole.width, whole.height));
  if (ratio === 1) return whole;
  const image = await createImageBitmap(whole, { resizeWidth: Math.round(whole.width * ratio), resizeHeight: Math.round(whole.height * ratio) });
  whole.close();
  return image;
}

// a city without land of its own has the picture on its ground already.
export function groundPicture(image, bounds) {
  const here = [{ image, bounds }];
  small(image).then((less) => (here[0].image = less), () => {});
  return () => here;
}

// these are the largest files of a city, so each one comes when a chart first shows the land between two lines
// that it belongs to. changed() tells that it is there.
export function chartPictures(files, signal, changed) {
  const here = [], waiting = new Set(files);
  async function load([name, bounds]) {
    const response = await fetch(new URL(name, import.meta.url), { signal });
    if (!response.ok) throw Error("Missing picture " + name);
    here.push({ image: await small(await response.blob()), bounds });
    changed();
  }
  return (from, to) => {
    for (const file of waiting) {
      const [, [, east, , west]] = file;
      if (west < from || east > to) continue;
      waiting.delete(file);
      load(file).catch((error) => {
        if (signal.aborted) return;
        console.warn("The picture of the chart is not there yet", error);
        setTimeout(() => waiting.add(file), 4000);
      });
    }
    return here;
  };
}
