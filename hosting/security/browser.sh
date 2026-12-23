#!/usr/bin/env bash
# invoked only inside the offline browser container, with a fresh tmpfs.
set -euo pipefail
umask 077
mkdir -p /tmp/game/hosting/ocs/.build/assets /tmp/home
cd /tmp/game
ln -s /app/{.exact,controller,deck,scene} .
cd hosting
cp /app/hosting/{*.js,*.mjs,gate.html,package.json,wrangler.jsonc} .
cp /app/hosting/ocs/{worker.js,wrangler.jsonc} ocs/
ln -s /app/hosting/{migrations,node_modules} .

if [[ ${1:-} == --staged ]]; then
  tar -xf -
else
  # the same account ui and workers with small stand-ins for large private game files.
  mkdir -p .build/assets/{play,deck/city,_shared}
  cp /app/launch/public/{*.js,*.css,*.svg,privacy.html} .build/assets/
  bun -e 'const paths = Array.from(new Bun.Glob("*").scanSync(".build/assets")).map(s => "/" + s); await Bun.write(".build/landing.json",JSON.stringify(paths))'
  printf '<meta charset="utf-8"><title>Local test</title>' > .build/assets/play/index.html
  bun -e 'import { worldPages } from "./worlds.js"; for (const path of worldPages.keys()) await Bun.write(".build/assets" + path + "app.wasm", "{}")'
  for file in app.wasm deck/city/index.json; do
    printf '{}' > ".build/assets/$file"
  done
  printf '{}' > .build/media.json
  bun -e 'const key = new Bun.CryptoHasher("sha256").update("// test").digest("hex"); const path = "/_shared/" + key + ".js"; await Bun.write(".build/assets" + path, "// test"); await Bun.write(".build/shared.json", JSON.stringify({aliases:{"/deck/three.js":path},objects:{[path]:{type:"text/javascript",size:7,etag:JSON.stringify(key)}}}))'
  printf 'local hub' > ocs/.build/assets/index.html
fi

# sign in against a local inbox, with new disposable keys for each container.
for key in SESSION_KEY BETTER_AUTH_SECRET; do
  printf '%s=%s\n' "$key" "$(openssl rand -hex 32)" >> .dev.vars
done
wrangler=node_modules/.bin/wrangler
state=/tmp/game/store
"$wrangler" d1 migrations apply PLAYERS --local --persist-to "$state" >/tmp/migrate.log 2>&1 || { echo "local d1 migrations failed"; exit 1; }
common=(dev --local --ip 127.0.0.1 --persist-to "$state" --infer-origin-from-routes=false)
wait_ready() {
  for _ in {1..45}; do
    if curl -s --max-time 2 "http://127.0.0.1:$1/" -o /dev/null; then return; fi
    kill -0 "$2" 2>/dev/null || break
    sleep 0.5
  done
  echo "local worker on port $1 did not start" >&2
  exit 1
}
"$wrangler" "${common[@]}" --port 9190 --inspector-port 9230 --var LOGIN_MAIL:cloudflare --var HUB_ORIGIN:http://localhost:9192 >/tmp/game.log 2>&1 &
game=$!
trap 'kill "$game" "${hub:-$game}" 2>/dev/null || true' EXIT
wait_ready 9190 "$game"
"$wrangler" "${common[@]}" --port 9192 --inspector-port 9232 --config ocs/wrangler.jsonc --env "" --var GAME_ORIGIN:http://127.0.0.1:9190 >/tmp/hub.log 2>&1 &
hub=$!
wait_ready 9192 "$hub"
bun check-revocation.mjs
