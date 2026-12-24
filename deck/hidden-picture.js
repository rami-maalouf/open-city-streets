// the world of the game runs in a canvas of exact. exact draws that world too, but nobody sees
// it: three.js draws the city in front of it. its shaders kept the graphics card busy for more
// than a second at a first start, and the city had to wait. so they are replaced by empty ones.
const nothing = `
  @vertex fn vertex() -> @builtin(position) vec4f { return vec4f(); }
  @fragment fn fragment() {}`;

export function hidePicture(device = globalThis.GPUDevice?.prototype) {
  if (!device) return;
  // the first question about this device waits until the card has time. so ask it now, before the
  // card gets the shaders of the city.
  globalThis.navigator?.gpu?.requestAdapter().catch(() => {});
  const { createShaderModule } = device, modules = new WeakMap();
  const empty = (gpu, { vertex, fragment, multisample, ...rest }) => {
    if (!modules.has(gpu)) modules.set(gpu, createShaderModule.call(gpu, { code: nothing }));
    const module = modules.get(gpu);
    return {
      ...rest,
      multisample: { ...multisample, alphaToCoverageEnabled: false },
      vertex: { module, entryPoint: "vertex", buffers: vertex.buffers },
      fragment: fragment && {
        module, entryPoint: "fragment",
        targets: Array.from(fragment.targets, (target) => target && { format: target.format, writeMask: 0 }),
      },
    };
  };
  for (const name of ["createRenderPipeline", "createRenderPipelineAsync"]) {
    const create = device[name];
    device[name] = function (settings) {
      return create.call(this, empty(this, settings));
    };
  }
}
