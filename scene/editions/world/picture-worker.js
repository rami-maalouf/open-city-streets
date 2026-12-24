// take a large picture apart beside the page. the browser does that anyway, but it would turn the picture and
// change its size on the page, and the game would stand still for three frames.
onmessage = async ({ data: { url, wishes } }) => {
  try {
    const response = await fetch(url, { priority: "low" });
    if (!response.ok) throw Error("Unable to load " + url);
    const blob = await response.blob();
    await Promise.all(wishes.map(async (wish, n) => {
      const image = await createImageBitmap(blob, wish);
      postMessage({ n, image }, [image]);
    }));
  } catch (error) {
    postMessage({ error: String(error) });
  }
};
