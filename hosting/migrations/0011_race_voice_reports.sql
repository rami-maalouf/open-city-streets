-- racing includes guests. both ids are specific to race voice and independent of city accounts.
CREATE TABLE race_voice_reports (
  player_id TEXT NOT NULL,
  reporter_id TEXT NOT NULL,
  reported_at INTEGER NOT NULL DEFAULT (unixepoch()),
  PRIMARY KEY (player_id, reporter_id)
) WITHOUT ROWID;
CREATE INDEX race_voice_reports_age ON race_voice_reports(reported_at);
