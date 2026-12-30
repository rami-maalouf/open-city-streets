// a local database with the real tables of the players, for checks that start a worker of their own.
export const playersDatabase = { binding: "PLAYERS", database_name: "players", database_id: "players" };

const read = name => Bun.file(import.meta.dir + "/migrations/" + name + ".sql").text();

// the source of a module for such a worker. d1 takes one statement at a time, and a trigger is one.
export async function playersModule() {
  const files = await Promise.all(["0001_better_auth", "0002_players", "0003_driver_profiles", "0010_voice_reports"].map(read));
  const tables = files.flatMap(sql => sql.replace(/^--.*$/gm, "").split(/;\s*\n(?!END)/)).map(sql => sql.trim()).filter(Boolean);
  return `
    const tables = ${JSON.stringify(tables)};
    export const createPlayers = db => db.batch(tables.map(sql => db.prepare(sql)));
    export const enroll = (db, id, number) => db.batch([
      db.prepare("INSERT OR IGNORE INTO user (id, name, email, emailVerified, createdAt, updatedAt) VALUES (?1, ?1, ?1, 1, 1, 1)").bind(id),
      db.prepare("INSERT OR IGNORE INTO players (id, auth_user_id, name) VALUES (?1, ?1, 'Driver')").bind(id),
      db.prepare("UPDATE driver_profiles SET number = ?2 WHERE player_id = ?1").bind(id, Number(number)),
    ]);
  `;
}
