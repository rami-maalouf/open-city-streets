import { DurableObject } from "cloudflare:workers";

// one object per immutable driver number. keep the catalog small and fetch
// recordings on demand. long four-car runs can exceed a single sqlite row.
const chunkSize = 512 * 1024;
const allowance = 512 * 1024 * 1024;

export class DriverSaves extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec(`CREATE TABLE IF NOT EXISTS results(
      id TEXT PRIMARY KEY, summary TEXT NOT NULL, bytes INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS recordings(
      id TEXT NOT NULL REFERENCES results(id) ON DELETE CASCADE,
      part INTEGER NOT NULL, data BLOB NOT NULL, PRIMARY KEY(id, part))`);
  }

  list() {
    const runs = [];
    for (const row of this.sql.exec("SELECT summary FROM results ORDER BY rowid DESC"))
      runs.push(JSON.parse(row.summary));
    return runs;
  }

  save(run, buffer) {
    const { id } = run;
    const prior = this.sql.exec("SELECT summary FROM results WHERE id = ?", id).toArray()[0];
    const summary = JSON.stringify(run);
    if (prior) return prior.summary === summary ? 204 : 409;
    const used = this.sql.exec("SELECT count(*) AS count, COALESCE(sum(bytes),0) AS bytes FROM results").one();
    if (used.bytes + buffer.byteLength > allowance || used.count >= 5000) return 507;
    this.ctx.storage.transactionSync(() => {
      this.sql.exec("INSERT INTO results VALUES (?, ?, ?)", id, summary, buffer.byteLength);
      for (let i = 0; i < buffer.byteLength; i += chunkSize) {
        this.sql.exec("INSERT INTO recordings VALUES (?, ?, ?)", id, i / chunkSize, buffer.slice(i, i + chunkSize));
      }
    });
    return 201;
  }

  read(id) {
    const result = this.sql.exec("SELECT bytes FROM results WHERE id = ?", id).toArray()[0];
    if (!result) return null;
    const data = new Uint8Array(result.bytes);
    for (const row of this.sql.exec("SELECT part, data FROM recordings WHERE id = ? ORDER BY part", id))
      data.set(new Uint8Array(row.data), row.part * chunkSize);
    return data.buffer;
  }
}
