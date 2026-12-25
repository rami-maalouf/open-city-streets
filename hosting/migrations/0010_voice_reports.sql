-- who reported whose voice, and when. one row for each pair, so one person counts once.
CREATE TABLE voice_reports (
  player_id TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  reporter_id TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  reported_at INTEGER NOT NULL DEFAULT (unixepoch()),
  PRIMARY KEY (player_id, reporter_id)
) WITHOUT ROWID;
CREATE INDEX voice_reports_age ON voice_reports(reported_at);
