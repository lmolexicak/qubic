CREATE TABLE IF NOT EXISTS games (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting', 'playing', 'finished')),
  turn TEXT NOT NULL DEFAULT 'X' CHECK (turn IN ('X', 'O')),
  starting_player TEXT NOT NULL DEFAULT 'X' CHECK (starting_player IN ('X', 'O')),
  x_token TEXT,
  o_token TEXT,
  moves_json TEXT NOT NULL DEFAULT '[]',
  winner TEXT CHECK (winner IN ('X', 'O', 'draw') OR winner IS NULL),
  winning_line_json TEXT,
  end_reason TEXT CHECK (end_reason IN ('line', 'draw', 'resign') OR end_reason IS NULL),
  undo_requested_by TEXT CHECK (undo_requested_by IN ('X', 'O') OR undo_requested_by IS NULL),
  rematch_x INTEGER NOT NULL DEFAULT 0,
  rematch_o INTEGER NOT NULL DEFAULT 0,
  series_x_wins INTEGER NOT NULL DEFAULT 0,
  series_o_wins INTEGER NOT NULL DEFAULT 0,
  series_draws INTEGER NOT NULL DEFAULT 0,
  round_number INTEGER NOT NULL DEFAULT 1,
  move_count INTEGER NOT NULL DEFAULT 0,
  version INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_games_updated_at ON games(updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_games_status ON games(status);

CREATE TABLE IF NOT EXISTS visits_daily (
  day TEXT PRIMARY KEY,
  unique_visits INTEGER NOT NULL DEFAULT 0,
  page_views INTEGER NOT NULL DEFAULT 0
);
