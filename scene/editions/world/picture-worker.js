// take a large picture apart beside the page. the browser would turn it and change its size on the page itself,
// and the game would stand still for three frames.
onmessage = async ({ data: { url, most = Infinity, ...wish } }) => {
  try {
    const response = await fetch(url, { priority: "low" });
    if (!response.ok) throw Error(url + " returned " + response.status);
    let image = await createImageBitmap(await response.blob(), wish);
    const { width, height } = image, ratio = most / Math.max(width, height);
    if (ratio < 1) {
      const whole = image;
      image = await createImageBitmap(whole, { resizeWidth: Math.round(ratio * width), resizeHeight: Math.round(ratio * height) });
      whole.close();
    }
    postMessage({ image }, [image]);
  } catch (error) {
    postMessage({ error: String(error) });
  }
};
