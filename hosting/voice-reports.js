// a player can report a voice. a report holds two players and a time, and nothing that was said. nobody
// can watch the list all day, so a voice pauses by itself after several people reported it.
const day = 86400;
const enough = 3;
const recent = table => `SELECT COUNT(*) AS people FROM ${table} WHERE player_id = ? AND reported_at > unixepoch() - ${7 * day}`;

// each voice that starts also deletes the reports that are older than the privacy page promises.
async function paused(db, table, player) {
  const [, { results }] = await db.batch([
    db.prepare(`DELETE FROM ${table} WHERE reported_at < unixepoch() - ${90 * day}`),
    db.prepare(recent(table)).bind(player),
  ]);
  return results[0].people >= enough;
}

export const voicePaused = (db, player) => paused(db, "voice_reports", player);
export const raceVoicePaused = (db, player) => paused(db, "race_voice_reports", player);
export const reportRaceVoice = (db, reporter, player) => report(db, "race_voice_reports", reporter, player);

// the plate number finds the player. one person counts once, however often they report.
export async function reportVoice(db, reporter, number) {
  const profile = await db.prepare("SELECT player_id FROM driver_profiles WHERE number = ?").bind(number).first();
  return report(db, "voice_reports", reporter, profile?.player_id);
}

async function report(db, table, reporter, player) {
  if (!player || player === reporter) return;
  const [, { results }] = await db.batch([
    db.prepare(`INSERT INTO ${table} (player_id, reporter_id) VALUES (?, ?)
      ON CONFLICT(player_id, reporter_id) DO UPDATE SET reported_at = excluded.reported_at`).bind(player, reporter),
    db.prepare(recent(table)).bind(player),
  ]);
  return { player, paused: results[0].people >= enough };
}
