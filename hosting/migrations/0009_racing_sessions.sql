-- a hub profile can never authorize racing. scope each racing grant to the
-- original sign-in and discard it on account deletion or session revocation.
CREATE TABLE racing_sessions (
  digest TEXT PRIMARY KEY NOT NULL,
  session_id TEXT NOT NULL REFERENCES session(id) ON DELETE CASCADE,
  pending INTEGER NOT NULL CHECK (pending IN (0, 1)),
  expires_at INTEGER NOT NULL
);
CREATE INDEX racing_sessions_expiry ON racing_sessions(expires_at);
CREATE INDEX racing_sessions_origin ON racing_sessions(session_id);
