// count racing by the hour. this worker has no database. fixed words go to the account worker over the service
// binding, never a driver, see ../analytics.js.
import { arrival, country, skip, steps } from "../analytics.js";
import { courses } from "./.build/assets/deck/grid.js";
import { empty, role } from "./drivers.js";

const message = new RegExp(`^(?:(${steps.join("|")})|(first|start|finish|retire|restart) (solo|trial|public|private) (${courses.join("|")}))$`);

// a race never waits for a counter, also when the account worker is older and does not know them.
async function count(env, ...words) {
  try {
    await env.ACCOUNTS.countRace(...words);
  } catch {
    console.warn("aggregate racing counter unavailable");
  }
}

export function visit(request, env, ctx) {
  const load = arrival(request);
  if (load) ctx.waitUntil(count(env, "visit", "racing", load.country, load.source));
}

// the page sends the minutes that it was on screen, or what happened to a race.
export async function activity(request, env, ctx, url) {
  const h = request.headers;
  if (request.method !== "POST") return empty(405);
  if (h.get("Content-Type") !== "text/plain" || !/^[1-9]\d?$/.test(h.get("Content-Length"))) return empty(400);
  const player = role(request, url);
  if (!player) return empty(401);
  const words = (await request.text()).match(message);
  if (!words) return empty(400);
  if (!(await env.ACTIVITY.limit({ key: h.get("CF-Connecting-IP") || "local" })).success) return empty(429);
  const [, minutes, ...race] = words;
  if (!skip(request)) ctx.waitUntil(minutes
    ? count(env, "play", "racing", player, Number(minutes), country(request))
    : count(env, "race", ...race, player));
  return empty(204);
}
