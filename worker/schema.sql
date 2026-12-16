-- New Team PVP Balanced CN · 群车数据统计（Cloudflare D1 / SQLite）
-- NOTE: Worker 会在首次访问 /api/stats/* 时自动执行建表，无需手动执行；保留此文件便于查阅或通过 wrangler d1 execute 初始化。

CREATE TABLE IF NOT EXISTS groups (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  description TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS matches (
  id TEXT PRIMARY KEY,
  group_id TEXT NOT NULL,
  title TEXT NOT NULL,
  started_at TEXT NOT NULL,
  ended_at TEXT NOT NULL,
  duration_minutes INTEGER NOT NULL DEFAULT 0,
  total_turns INTEGER NOT NULL DEFAULT 1,
  map_script TEXT NOT NULL DEFAULT '',
  game_speed TEXT NOT NULL DEFAULT '',
  winning_team INTEGER,
  victory_type TEXT NOT NULL DEFAULT 'gg',
  mods_json TEXT NOT NULL DEFAULT '[]',
  turns_json TEXT NOT NULL DEFAULT '[]',
  curves_json TEXT NOT NULL DEFAULT '{}',
  uploaded_by TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS match_players (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  match_id TEXT NOT NULL,
  group_id TEXT NOT NULL,
  slot INTEGER NOT NULL DEFAULT 1,
  network_id TEXT NOT NULL,
  player_name TEXT NOT NULL,
  team INTEGER NOT NULL DEFAULT 1,
  is_winner INTEGER NOT NULL DEFAULT 0,
  civ_type TEXT NOT NULL DEFAULT '',
  civ_name TEXT NOT NULL DEFAULT '',
  leader_type TEXT NOT NULL DEFAULT '',
  leader_name TEXT NOT NULL DEFAULT '',
  kills_count INTEGER NOT NULL DEFAULT 0,
  deaths_count INTEGER NOT NULL DEFAULT 0,
  kill_strength INTEGER NOT NULL DEFAULT 0,
  death_strength INTEGER NOT NULL DEFAULT 0,
  kd_ratio REAL NOT NULL DEFAULT 0,
  luxuries_unique INTEGER NOT NULL DEFAULT 0,
  luxuries_total INTEGER NOT NULL DEFAULT 0,
  final_science REAL NOT NULL DEFAULT 0,
  final_culture REAL NOT NULL DEFAULT 0,
  final_food REAL NOT NULL DEFAULT 0,
  final_production REAL NOT NULL DEFAULT 0,
  final_cities INTEGER NOT NULL DEFAULT 0,
  final_population INTEGER NOT NULL DEFAULT 0,
  final_score INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_matches_group_started ON matches (group_id, started_at DESC);
CREATE INDEX IF NOT EXISTS idx_mp_match ON match_players (match_id);
CREATE INDEX IF NOT EXISTS idx_mp_group_net ON match_players (group_id, network_id);
CREATE INDEX IF NOT EXISTS idx_mp_net ON match_players (network_id);
CREATE INDEX IF NOT EXISTS idx_mp_leader ON match_players (group_id, leader_type);
