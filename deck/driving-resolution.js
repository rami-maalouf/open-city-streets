// only reduce supersampling. keep one pixel per css pixel and leave small
// buffers alone. the hud and map have their own surfaces.
export function drivingResolution(width, height, maximum) {
  const floor = Math.max(1, Math.sqrt((1280 * 720) / (width * height)));
  if (maximum <= floor + 0.05) return () => maximum;
  let ratio = maximum,
    elapsed = 0,
    frames = 0,
    smooth = 0;
  return (dt, moving) => {
    if (!moving) {
      frames = elapsed = smooth = 0;
      ratio = maximum;
      return ratio;
    }
    // limit the weight of a single shader compile or a tab switching back in.
    if (dt <= 0) return ratio;
    elapsed += Math.min(0.05, dt);
    frames++;
    if (elapsed < 2) return ratio;
    const fps = frames / elapsed;
    elapsed = frames = 0;
    // two seconds of missed frames to step down, six smooth seconds to step up.
    smooth = fps > 58 ? smooth + 1 : 0;
    if (fps < 48) ratio = Math.max(floor, ratio - 0.25);
    if (smooth >= 3 && ratio < maximum) {
      ratio = Math.min(maximum, ratio + 0.25);
      smooth = 0;
    }
    return ratio;
  };
}
