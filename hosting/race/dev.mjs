// run the real login and racing workers against isolated, local storage.
// use a separate host for sign-in to exercise the cross-site form post.
import { cp, mkdir, symlink, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { build, stage } from "./stage.mjs";

const hosting = resolve(import.meta.dir, "..");
const bin = join(hosting, "node_modules/.bin/wrangler");
const identity = join(build, "local/hosting");
const store = resolve(process.env.RACE_STORE || join(build, "store"));
const port = Number(process.env.RACE_PORT || 8795);
const authPort = Number(process.env.RACE_AUTH_PORT || 9194);
const game = "http://127.0.0.1:" + port;
const account = "http://localhost:" + authPort;
const common = { ...process.env, WRANGLER_SEND_METRICS: "false", WRANGLER_HIDE_BANNER: "true" };
if (!process.argv.includes("--staged")) await stage();
await mkdir(join(identity, ".build/assets"), { recursive: true });

// copy only the account frontend into the test worker. never load the live
// secrets file, saved player data or the staged production cities here.
for (const path of ["../controller", "../deck", "../scene", "node_modules", "migrations"]) {
  try {
    await symlink(resolve(hosting, path), resolve(identity, path));
  } catch (e) {
    if (e.code !== "EEXIST") throw e;
  }
}
for (const name of new Bun.Glob("*.js").scanSync({ cwd: hosting }))
  await cp(join(hosting, name), join(identity, name));
await cp(join(hosting, "gate.html"), join(identity, "gate.html"));
const publicFiles = ["entry.css", "entry.js", "streets.css", "streets.js", "parallax.js", "licence.js", "mark.svg", "wordmark.svg",
  "media/driver-ace.webp", "media/driver-river.webp", "fonts/archivo.woff2", "fonts/mr-dafoe.woff2", "privacy.html"];
for (const file of publicFiles)
  await cp(resolve(hosting, "../launch/public", file), join(identity, ".build/assets", file));
await Bun.write(join(identity, ".build/landing.json"), JSON.stringify(publicFiles.map(f => "/" + f)));
for (const name of ["shared", "media"]) await Bun.write(join(identity, ".build", name + ".json"), "{}");
const login = await Bun.file(join(hosting, "wrangler.jsonc")).json();
login.name = "racing-local-accounts";
login.routes = [];
login.vars = { ACCOUNT_ORIGIN: account, LOGIN_MAIL: "cloudflare", RACE_ORIGIN: game };
if (/^http:\/\/127\.0\.0\.1:\d+$/.test(process.env.RACE_TEST_RELAY)) {
  Object.assign(login.vars, { VOICE_RELAY: process.env.RACE_TEST_RELAY + "/relay/v1",
    VOICE_APP_ID: "app", VOICE_APP_SECRET: "secret" });
}
await Bun.write(join(identity, "wrangler.jsonc"), JSON.stringify(login));
try {
  await writeFile(join(identity, ".dev.vars"),
    ["SESSION_KEY", "BETTER_AUTH_SECRET"].map(key => key + "=" + crypto.randomUUID()).join("\n"),
    { mode: 0o600, flag: "wx" });
} catch (e) {
  if (e.code !== "EEXIST") throw e;
}
const worker = await Bun.file(join(import.meta.dir, "wrangler.jsonc")).json();
worker.name += "-local";
worker.main = "../worker.js";
worker.assets.directory = "./assets";
worker.services[0].service = login.name;
worker.routes = [];
worker.vars = { GAME_ORIGIN: account };
const config = join(build, "wrangler.jsonc");
await Bun.write(config, JSON.stringify(worker));

function spawn(cwd, args) {
  return Bun.spawn([bin, ...args], { cwd, env: common, stdout: "inherit", stderr: "inherit", stdin: "ignore" });
}
const options = ["--local", "--persist-to", store];
if (await spawn(identity, ["d1", "migrations", "apply", "PLAYERS", ...options]).exited) throw Error("Local migration failed");
// both runtimes initialize the same sqlite metadata on a cold start. isolate the
// test worker's store while keeping existing local accounts and saves in place.
const raceStore = login.vars.VOICE_RELAY ? join(store, "voice-test") : store;
const dev = ["dev", "--local", "--ip", "127.0.0.1", "--infer-origin-from-routes=false", "--show-interactive-dev-session=false"];
const hosts = [
  spawn(identity, [...dev, "--persist-to", store, "--port", String(authPort), "--inspector-port", String(authPort + 1000)]),
  spawn(build, [...dev, "--persist-to", raceStore, "--port", String(port), "--inspector-port", String(port + 1000), "--config", config]),
];
function stop() {
  for (const host of hosts) if (host.exitCode === null) host.kill();
}
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
console.log("Local racing", game, "with simulated sign-in at", account);
console.log("Local mail is in", join(identity, ".wrangler/tmp/email"));
const code = await Promise.race(hosts.map(h => h.exited));
stop();
await Promise.all(hosts.map(h => h.exited));
process.exitCode = code;
