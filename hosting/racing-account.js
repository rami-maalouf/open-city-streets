import { WorkerEntrypoint } from "cloudflare:workers";
import { claimUsername, publicPlayer } from "./accounts.js";
import { increment } from "./analytics.js";
import { digest, linkForm, value } from "./hub-profile.js";
import { hasVoice, relayCall } from "./voice-relay.js";
import { raceVoicePaused, reportRaceVoice } from "./voice-reports.js";
import { presence } from "./drive-budget.js";

export const racePath = "/race/";
const token = /^[a-f0-9]{64}$/;

// only the account worker can issue a grant. the browser never chooses a return host.
export function raceOrigin(env, url) {
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (local) return /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(env.RACE_ORIGIN) ? env.RACE_ORIGIN : null;
  return url.origin === env.ACCOUNT_ORIGIN ? "https://race.opencitystreets.com" : null;
}

export async function linkRacing(env, url, sessionId) {
  const origin = raceOrigin(env, url);
  if (!origin) return new Response(null, { status: 403 });
  const code = value();
  const db = env.PLAYERS;
  await db.batch([
    db.prepare("DELETE FROM racing_sessions WHERE expires_at <= unixepoch()"),
    db.prepare(`INSERT INTO racing_sessions(digest, session_id, pending, expires_at)
      VALUES (?, ?, 1, unixepoch() + 60)`).bind(await digest(code), sessionId),
  ]);
  return linkForm(origin, code, "Exact Racing");
}

async function driver(env, key) {
  if (!token.test(key)) return null;
  return sessionDriver(env, await digest(key));
}

async function sessionDriver(env, hash) {
  return env.PLAYERS.prepare(`
    SELECT p.id, COALESCE(d.username, p.name) AS name, d.username, d.number
    FROM racing_sessions r JOIN session s ON s.id = r.session_id
      JOIN user u ON u.id = s.userId JOIN players p ON p.auth_user_id = u.id
      JOIN driver_profiles d ON d.player_id = p.id
    WHERE r.digest = ? AND r.pending = 0 AND r.expires_at > unixepoch()
      AND unixepoch(s.expiresAt) > unixepoch() AND u.emailVerified = 1 AND COALESCE(u.banned,0) = 0
  `).bind(hash).first();
}

// named service binding only. no email, internal ids, auth secrets or database
// access are shared with the racing worker. the permanent number owns the saves.
export class RacingAccounts extends WorkerEntrypoint {
  // authenticated service binding only. keep the key and the usage counter in the same
  // worker as city voice. the room builds each request from its own set of drivers.
  raceVoiceAvailable() {
    return hasVoice(this.env);
  }

  raceRelay(method, path, body) {
    const valid = method === "POST" ? /^(new|[\w-]+\/tracks\/new)$/ : /^[\w-]+\/(renegotiate|tracks\/close)$/;
    if (!hasVoice(this.env) || !["POST", "PUT"].includes(method) || !valid.test(path)) throw Error("invalid relay request");
    return relayCall(this.env, method, path, body);
  }

  raceVoicePaused(id) {
    return raceVoicePaused(this.env.PLAYERS, id);
  }

  reportRaceVoice(reporter, id) {
    return reportRaceVoice(this.env.PLAYERS, reporter, id);
  }

  raceVoiceUsage(ms) {
    return presence(this.env).voice(ms);
  }

  // the racing worker sends fixed words only, and the tables refuse anything else.
  countRace(counter, ...words) {
    return increment(this.env.PLAYERS, counter, ...words);
  }

  async redeem(code) {
    if (!token.test(code)) return null;
    const key = value();
    const row = await this.env.PLAYERS.prepare(`
      UPDATE racing_sessions SET digest = ?, pending = 0, expires_at = unixepoch() + 604800
        WHERE digest = ? AND pending = 1 AND expires_at > unixepoch()
        AND EXISTS (SELECT 1 FROM session s JOIN user u ON u.id = s.userId
          WHERE s.id = racing_sessions.session_id AND unixepoch(s.expiresAt) > unixepoch()
          AND u.emailVerified = 1 AND COALESCE(u.banned,0) = 0)
        RETURNING 1 AS ok
    `).bind(await digest(key), await digest(code)).first();
    return row ? key : null;
  }

  async profile(key) {
    const player = await driver(this.env, key);
    return player ? publicPlayer(player) : null;
  }

  // recheck open sockets without leaving a usable login in the room.
  async connected(hash) {
    const player = token.test(hash) && await sessionDriver(this.env, hash);
    return player ? publicPlayer(player) : null;
  }

  async claim(key, username, number) {
    const player = await driver(this.env, key);
    if (!player) return new Response(null, { status: 401 });
    if (number !== player.number) return new Response(null, { status: 409 });
    return claimUsername(this.env, this.ctx, this.env.ACCOUNT_ORIGIN, player, username);
  }

  async revoke(key) {
    if (token.test(key))
      await this.env.PLAYERS.prepare("DELETE FROM racing_sessions WHERE digest = ? AND pending = 0")
        .bind(await digest(key)).run();
  }
}
