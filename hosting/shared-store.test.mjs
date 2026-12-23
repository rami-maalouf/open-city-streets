import { afterEach, beforeEach, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { mkdtemp, readdir, rm, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { packMedia } from "./pack-media.mjs";
import { packShared } from "./shared-pack.mjs";
import { serveShared } from "./shared-store.js";
import { bucketAssets, prepareShared } from "./upload-shared.mjs";
import { worldPages } from "./worlds.js";

let root, assets;
const decks = ["/deck/", ...Array.from(worldPages.keys(), page => page + "deck/")];
const put = (path, value) => Bun.write(join(assets, path), value);
const file = path => Bun.file(join(assets, path));
const hash = value => createHash("sha256").update(value).digest("hex");
const origin = "https://playthe6ix.com";

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "shared-assets-"));
  assets = join(root, "assets");
});
afterEach(() => rm(root, { recursive: true, force: true }));

async function stage() {
  const shared = await packShared(assets);
  const media = await packMedia(assets);
  await Bun.write(join(root, "shared.json"), JSON.stringify(shared));
  await Bun.write(join(root, "media.json"), JSON.stringify(media));
  return { shared, media };
}

function serve({ shared, media }, env, path, headers, method = "GET") {
  const request = new Request(origin + path, { headers, method });
  return serveShared(request, env, new URL(request.url), shared, media);
}

test("only identical assets used in multiple cities move to a single private copy", async () => {
  const common = ["car.glb", "materials/mobile/road tile.jpg", "sky.hdr", "tree.webp", "flags.png", "bell.ogg", "three.js"];
  const protectedFiles = ["city/0_0.base.0123456789ab.bin", "city/index.json", "city.js", "assets.json", "page.html", "lib/three.js"];
  for (const deck of decks) {
    for (const name of common) await put(deck + name, name === "three.js" ? "export const x = 1;" : name);
    for (const name of protectedFiles) await put(deck + name, name);
    await put(deck + "world.webp", deck);
  }
  await put("/deck/mobile/coupe.glb", "car.glb");
  await put("/deck/only-here.png", "one city");
  await put("/deck/second-copy.png", "one city");
  await put("/media/poster.png", "flags.png");
  await put("/worlds/unknown/deck/car.glb", "car.glb");
  const { aliases, objects } = await packShared(assets);
  const key = "/_shared/" + hash("car.glb") + ".glb";
  expect(Object.keys(aliases)).toHaveLength(decks.length * common.length + 1);
  expect(await readdir(join(assets, "_shared"))).toHaveLength(common.length);
  expect(await file(key).text()).toBe("car.glb");
  expect(objects[key]).toEqual({ type: "model/gltf-binary", size: 7, etag: '"' + hash("car.glb") + '"' });
  expect(aliases["/deck/mobile/coupe.glb"]).toBe(key);
  for (const deck of decks) {
    expect(aliases[deck + "car.glb"]).toBe(key);
    expect(aliases[deck + "materials/mobile/road%20tile.jpg"]).toEndWith(".jpg");
    for (const name of common) expect(await file(deck + name).exists()).toBe(false);
    for (const name of protectedFiles) expect(await file(deck + name).text()).toBe(name);
    expect(await file(deck + "world.webp").text()).toBe(deck);
  }
  for (const path of ["/deck/only-here.png", "/deck/second-copy.png", "/media/poster.png", "/worlds/unknown/deck/car.glb"]) {
    expect(await file(path).exists()).toBe(true);
  }
});

test("a non-standalone three.js keeps its import base and links cannot escape the deck", async () => {
  for (const deck of decks) await put(deck + "three.js", 'export { x } from "./local.js";');
  expect(await packShared(assets)).toEqual({ aliases: {}, objects: {} });
  await symlink(join(root, "outside"), join(assets, "deck", "invalid.jpg"));
  await expect(packShared(assets)).rejects.toThrow("ordinary deck file");
});

test("a large file of one city stays there and uses the media part limit", async () => {
  const path = "/worlds/beirut/deck/world.json.gz";
  const bytes = new Uint8Array(20 * 1024 * 1024 + 7);
  await put(path, bytes);
  const { shared, media } = await stage();
  expect(shared.aliases[path]).toBeUndefined();
  expect(media[path].type).toBe("application/gzip");
  expect(media[path].parts).toHaveLength(2);
  expect(media[path].etag).toBe('"' + hash(bytes) + '"');
});

test("redirects stay same-origin and ignore alias queries, unknown shared paths never reach storage", async () => {
  for (const deck of decks) await put(deck + "texture.jpg", "asphalt");
  const build = await stage();
  const key = build.shared.aliases["/deck/texture.jpg"];
  for (const deck of decks) {
    const response = await serve(build, {}, deck + "texture.jpg?city=2&next=https://example.org/");
    expect(response.status).toBe(307);
    expect(response.headers.get("Location")).toBe(key);
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
  }
  expect(await serve(build, {}, "/media/texture.jpg")).toBeNull();
  expect((await serve(build, {}, key, {}, "POST")).status).toBe(405);
  for (const path of ["/_shared", "/_shared/fake.glb", "//_shared/fake", key.replace("_", "%5f"), key.replace("/", "/%2f")]) {
    expect((await serve(build, {}, path)).status).toBe(404);
  }
  build.shared.aliases["/deck/broken"] = "//external.invalid";
  build.shared.objects["//external.invalid"] = {};
  expect((await serve(build, {}, "/deck/broken")).status).toBe(404);
});

const audio = new Uint8Array(4 * 1024 * 1024 + 2);
audio.set([1, 2, 3, 4], audio.length - 4);

async function withAudio() {
  for (const deck of decks.slice(0, 2)) {
    await put(deck + "radio/song.mp3", audio);
    await put(deck + "model.glb", "123456");
  }
  return stage();
}

for (const storage of ["assets", "r2"]) {
  test(storage + " serves shared models and cross-part audio ranges, honors validators without reads", async () => {
    const build = await withAudio();
    const model = build.shared.aliases["/deck/model.glb"];
    const song = build.shared.aliases["/deck/radio/song.mp3"];
    const reads = [];
    const env = storage === "assets" ? {
      ASSETS: { fetch(request) {
        const path = new URL(request.url).pathname;
        reads.push(path);
        return new Response(file(path));
      } },
    } : {
      SHARED_ASSETS: { async get(key, { range } = {}) {
        reads.push({ key, range });
        const bytes = key === song.slice(1) ? audio : new TextEncoder().encode("123456");
        const data = range ? bytes.slice(range.offset, range.offset + range.length) : bytes;
        return { size: bytes.length, body: new Response(data).body };
      } },
    };
    const request = (path, headers, method) => serve(build, env, path, headers, method);
    const head = await request(model, {}, "HEAD");
    const etag = '"' + hash("123456") + '"';
    expect(head.headers.get("ETag")).toBe(etag);
    expect(head.headers.get("Content-Type")).toBe("model/gltf-binary");
    expect(head.headers.get("Content-Length")).toBe("6");
    expect(head.body).toBeNull();
    expect((await request(model, { "If-None-Match": "W/" + etag })).status).toBe(304);
    expect((await request(model, { Range: "bytes=9-" })).status).toBe(416);
    expect(reads).toHaveLength(0);
    const part = await request(song, { Range: "bytes=-4" });
    expect(part.status).toBe(206);
    expect(part.headers.get("Content-Type")).toBe("audio/mpeg");
    expect(part.headers.get("Content-Range")).toBe("bytes 4194302-4194305/4194306");
    expect([...await part.bytes()]).toEqual([1, 2, 3, 4]);
    expect(reads).toEqual(storage === "assets" ? build.media[song].parts :
      [{ key: song.slice(1), range: { offset: audio.length - 4, length: 4 } }]);
    const full = await request(model, { "If-Range": '"stale"', Range: "bytes=-2" });
    expect(full.status).toBe(200);
    expect(full.headers.get("Cache-Control")).toBe("private, no-cache, no-transform");
    expect(await full.text()).toBe("123456");
    expect(await (await request(model, { Range: "bytes=2-4" })).text()).toBe("345");
  });
}

test("a bucket release omits duplicate files and preserves parts used outside the bucket", async () => {
  const { media, shared } = await withAudio();
  const song = shared.aliases["/deck/radio/song.mp3"];
  const [omitted, retained] = media[song].parts;
  media["/media/local.mp3"] = { parts: [retained] };
  await Bun.write(join(root, "media.json"), JSON.stringify(media));
  await put("/deck/city/1_0.detail.0123456789ab.bin", "detail");
  await bucketAssets(root);
  const published = path => Bun.file(join(root, "bucket-assets", path));
  expect(await published(omitted).exists()).toBe(false);
  expect(await published(shared.aliases["/deck/model.glb"]).exists()).toBe(false);
  expect(await published("/deck/city/1_0.detail.0123456789ab.bin").text()).toBe("detail");
  expect(await published(retained).bytes()).toEqual(await file(retained).bytes());
  expect(await file(omitted).exists()).toBe(true);
});

test("a missing object in a bound bucket fails closed", async () => {
  const build = await withAudio();
  const env = { SHARED_ASSETS: { async get() { return null; } } };
  const response = await serve(build, env, build.shared.aliases["/deck/model.glb"]);
  expect(response.status).toBe(503);
  expect(response.headers.get("Cache-Control")).toBe("private, no-store");
});

test("preflight reconstructs split files and rejects corrupt bytes before any uploads", async () => {
  const build = await withAudio();
  const song = build.shared.aliases["/deck/radio/song.mp3"];
  const files = await prepareShared(root, root);
  expect(files).toHaveLength(2);
  const uploaded = files.find(entry => entry.path === song);
  expect(hash(await Bun.file(uploaded.file).bytes())).toBe(hash(audio));
  await put(build.media[song].parts[1], "XX");
  await expect(prepareShared(root, root)).rejects.toThrow("corrupt shared object");
});
