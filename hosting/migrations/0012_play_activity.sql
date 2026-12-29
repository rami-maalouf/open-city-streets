-- hourly totals of play in the cities and in racing. no visitor, driver, address or session goes in here.
-- the workers know the lists of cities, circuits and steps. these checks only take short words and round
-- numbers, so a new city or circuit needs no migration and an identifier never fits.

-- zero minutes is a game that has loaded. the other rows are visits that stayed on screen for that long.
CREATE TABLE play_activity (
  hour INTEGER NOT NULL CHECK (hour % 3600 = 0),
  game TEXT NOT NULL CHECK (length(game) <= 24 AND game GLOB '[a-z]*' AND game NOT GLOB '*[^a-z-]*'),
  player TEXT NOT NULL CHECK (player IN ('guest', 'member')),
  minutes INTEGER NOT NULL CHECK (minutes BETWEEN 0 AND 600),
  country TEXT NOT NULL CHECK (country GLOB '[A-Z][A-Z]'),
  total INTEGER NOT NULL DEFAULT 1 CHECK (total > 0),
  PRIMARY KEY (hour, game, player, minutes, country)
) WITHOUT ROWID;

-- how people came to each city and to racing, as site_activity has it for the two homepages.
CREATE TABLE game_visits (
  hour INTEGER NOT NULL CHECK (hour % 3600 = 0),
  game TEXT NOT NULL CHECK (length(game) <= 24 AND game GLOB '[a-z]*' AND game NOT GLOB '*[^a-z-]*'),
  country TEXT NOT NULL CHECK (country GLOB '[A-Z][A-Z]'),
  source TEXT NOT NULL CHECK (source IN ('direct', 'internal', 'x', 'linkedin', 'google', 'instagram', 'github', 'other')),
  total INTEGER NOT NULL DEFAULT 1 CHECK (total > 0),
  PRIMARY KEY (hour, game, country, source)
) WITHOUT ROWID;

-- a start without a finish, a retirement or a restart is a race that its driver left.
CREATE TABLE race_activity (
  hour INTEGER NOT NULL CHECK (hour % 3600 = 0),
  event TEXT NOT NULL CHECK (event IN ('first', 'start', 'finish', 'retire', 'restart')),
  mode TEXT NOT NULL CHECK (mode IN ('solo', 'trial', 'public', 'private')),
  circuit TEXT NOT NULL CHECK (length(circuit) <= 24 AND circuit GLOB '[a-z]*' AND circuit NOT GLOB '*[^a-z]*'),
  player TEXT NOT NULL CHECK (player IN ('guest', 'member')),
  total INTEGER NOT NULL DEFAULT 1 CHECK (total > 0),
  PRIMARY KEY (hour, event, mode, circuit, player)
) WITHOUT ROWID;
