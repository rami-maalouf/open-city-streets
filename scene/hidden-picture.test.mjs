import { expect, test } from "bun:test";
import { hidePicture } from "../deck/hidden-picture.js";

test("the engine gets pipelines that fit its passes and draw nothing", async () => {
  class Device {
    modules = 0;
    createShaderModule({ code }) {
      this.modules++;
      return { code };
    }
    createRenderPipeline(settings) {
      return settings;
    }
    async createRenderPipelineAsync(settings) {
      return settings;
    }
  }
  hidePicture(Device.prototype);
  const device = new Device(), buffers = [{ arrayStride: 12, attributes: [] }];
  const asked = {
    layout: "auto",
    depthStencil: { format: "depth32float", depthWriteEnabled: true },
    primitive: { topology: "triangle-list" },
    multisample: { count: 4, alphaToCoverageEnabled: true },
    vertex: { module: { code: "long" }, entryPoint: "main", buffers },
    fragment: { module: { code: "long" }, entryPoint: "main", targets: [{ format: "rgba16float", blend: {}, writeMask: 15 }, null] },
  };
  const { vertex, fragment, multisample, ...rest } = device.createRenderPipeline(asked);
  expect(rest).toEqual({ layout: "auto", depthStencil: asked.depthStencil, primitive: asked.primitive });
  expect(multisample).toEqual({ count: 4, alphaToCoverageEnabled: false });
  expect(vertex.buffers).toBe(buffers);
  expect(fragment.targets).toEqual([{ format: "rgba16float", writeMask: 0 }, null]);
  expect(fragment.module.code).not.toContain("long");

  // a pass that only writes depth has no colour at all.
  const { fragment: none, ...shade } = asked;
  expect((await device.createRenderPipelineAsync(shade)).fragment).toBeUndefined();
  expect(device.modules).toBe(1);
  expect(none.targets).toHaveLength(2);
});

test("a browser without webgpu has nothing to hide", () => {
  expect(() => hidePicture(undefined)).not.toThrow();
});
