// the reports count whole utc hours back from now. they read production unless they are told to stay local.
export function period(command, args) {
  const values = args.filter(arg => arg !== "--local");
  const local = args.length - values.length;
  const [input = "24"] = values;
  const hours = Number(input);
  if (values.length > 1 || local > 1 ||
      !/^[1-9]\d*$/.test(input) || hours > Math.floor(Date.now() / 3600000) + 1) {
    throw Error(`Usage: bun run ${command} [positive integer hours] [--local]`);
  }
  return { mode: local ? "--local" : "--remote", hours };
}

// the rows of each statement.
export function read(mode, ...statements) {
  const child = Bun.spawnSync([
    process.execPath, "run", "wrangler", "d1", "execute", "PLAYERS", mode, "--json", "--command", statements.join(";\n"),
  ], { cwd: import.meta.dir, stderr: "inherit" });
  if (!child.success) throw Error("Unable to read the counters from D1.");
  const results = JSON.parse(child.stdout.toString());
  if (results.length !== statements.length || results.some(result => !result.success)) throw Error("Incomplete report from D1.");
  return results.map(result => result.results);
}
