// what other modules add to the shader of a surface: the light of the street lamps, snow, and so on.
//
// a layer has a name, numbers and a change of the code. the layers of a material run one after the
// other, above the code that the material has of its own. a surface whose shader has all layers
// already takes only the numbers, see shader-families.js.
import { MeshStandardMaterial } from "./three.js";

const { onBeforeCompile: nothing, customProgramCacheKey: noName } = new MeshStandardMaterial();
const records = new WeakMap();

export function addLayer(material, name, uniforms, change) {
  let record = records.get(material);
  // somebody else changed the shader since the last layer. that stays below this one.
  if (!record || record.run !== material.onBeforeCompile) {
    const { onBeforeCompile } = material, key = material.customProgramCacheKey(), layers = [];
    record = {
      layers,
      bare: onBeforeCompile === nothing,
      run(shader, renderer) {
        onBeforeCompile.call(material, shader, renderer);
        for (const layer of layers) {
          Object.assign(shader.uniforms, layer.uniforms);
          layer.change(shader);
        }
      },
    };
    records.set(material, record);
    material.onBeforeCompile = record.run;
    material.customProgramCacheKey = () => [key, ...layers.map((layer) => layer.name)].join("-");
  }
  const { layers } = record, layer = { name, uniforms, change };
  // a copy of another surface has the layers of that one.
  if (record.shared && layers.some((known) => known.name === name)) return nothing;
  layers.push(layer);
  material.needsUpdate = true;
  return function remove() {
    layers.splice(layers.indexOf(layer), 1);
    material.needsUpdate = true;
  };
}

// put more code behind everything that a material does, also when it runs a shader of its family. the layers stay
// known, so none of them comes a second time.
export function addCode(material, name, uniforms, change) {
  const { onBeforeCompile } = material, key = material.customProgramCacheKey, record = records.get(material);
  const run = function (shader, renderer) {
    onBeforeCompile.call(this, shader, renderer);
    Object.assign(shader.uniforms, uniforms);
    change(shader);
  };
  if (record?.run === onBeforeCompile) records.set(material, { ...record, bare: false, run });
  material.onBeforeCompile = run;
  material.customProgramCacheKey = () => key.call(material) + "-" + name;
  material.needsUpdate = true;
  return material;
}

// true when a material has no code of its own, and no other layers than these.
export function onlyLayers(material, names) {
  if (material.onBeforeCompile === nothing) return material.customProgramCacheKey === noName;
  const record = records.get(material);
  return !!record?.bare && record.run === material.onBeforeCompile && record.layers.every(({ name }) => names.includes(name));
}

// a copy that comes later runs the shader of the first one, with its numbers. it takes no layer a second time.
export function runLike(copy, first) {
  const { defines, onBeforeCompile, customProgramCacheKey } = first, record = records.get(first);
  if (record) records.set(copy, Object.assign(record, { shared: true }));
  return Object.assign(copy, { defines: { ...defines }, onBeforeCompile, customProgramCacheKey });
}

// from now on this material runs one shader with a name, and each layer brings only its numbers.
export function runOne(material, name, write) {
  const layers = records.get(material)?.layers ?? [];
  const run = (shader) => {
    for (const { uniforms } of layers) Object.assign(shader.uniforms, uniforms);
    write(shader);
  };
  records.set(material, { layers, run });
  material.onBeforeCompile = run;
  material.customProgramCacheKey = () => name;
}
