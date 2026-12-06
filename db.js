import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';
import { config } from './config.js';

const dbPath = config.databasePath;
if (dbPath !== ':memory:') fs.mkdirSync(path.dirname(path.resolve(dbPath)), { recursive: true });

export const db = new Database(dbPath);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');
db.exec(`
  CREATE TABLE IF NOT EXISTS games (
    thread_id TEXT PRIMARY KEY,
    guild_id TEXT NOT NULL,
    creator_id TEXT NOT NULL,
    source_url TEXT NOT NULL,
    title TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    created_at INTEGER NOT NULL,
    featured INTEGER NOT NULL DEFAULT 0,
    UNIQUE(guild_id, source_url)
  );
  CREATE INDEX IF NOT EXISTS idx_games_creator ON games(guild_id, creator_id, created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_games_created ON games(guild_id, created_at DESC);
  CREATE TABLE IF NOT EXISTS votes (
    thread_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    guild_id TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    PRIMARY KEY(thread_id, user_id),
    FOREIGN KEY(thread_id) REFERENCES games(thread_id) ON DELETE CASCADE
  );
  CREATE INDEX IF NOT EXISTS idx_votes_week ON votes(guild_id, created_at);
  CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );
`);

export const statements = {
  insertGame: db.prepare(`INSERT INTO games (thread_id,guild_id,creator_id,source_url,title,description,created_at)
    VALUES (@thread_id,@guild_id,@creator_id,@source_url,@title,@description,@created_at)`),
  getGame: db.prepare('SELECT * FROM games WHERE thread_id = ? AND guild_id = ?'),
  getGameByUrl: db.prepare('SELECT * FROM games WHERE guild_id = ? AND source_url = ?'),
  latestGames: db.prepare('SELECT * FROM games WHERE guild_id = ? ORDER BY created_at DESC LIMIT 10'),
  myGames: db.prepare('SELECT * FROM games WHERE guild_id = ? AND creator_id = ? ORDER BY created_at DESC LIMIT 25'),
  allGames: db.prepare('SELECT * FROM games WHERE guild_id = ? ORDER BY created_at DESC LIMIT 100'),
  addVote: db.prepare('INSERT INTO votes (thread_id,user_id,guild_id,created_at) VALUES (?,?,?,?)'),
  getVote: db.prepare('SELECT 1 FROM votes WHERE thread_id = ? AND user_id = ?'),
  removeVote: db.prepare('DELETE FROM votes WHERE thread_id = ? AND user_id = ?'),
  countVotes: db.prepare('SELECT COUNT(*) AS count FROM votes WHERE thread_id = ? AND guild_id = ?'),
  weeklyLeaderboard: db.prepare(`SELECT g.thread_id,g.title,g.source_url,g.creator_id,COUNT(v.user_id) AS votes
    FROM votes v JOIN games g ON g.thread_id = v.thread_id
    WHERE v.guild_id = ? AND v.created_at >= ?
    GROUP BY g.thread_id ORDER BY votes DESC, g.created_at ASC LIMIT 10`),
  weeklyWinner: db.prepare(`SELECT g.thread_id,g.title,g.source_url,g.creator_id,COUNT(v.user_id) AS votes
    FROM votes v JOIN games g ON g.thread_id = v.thread_id
    WHERE v.guild_id = ? AND v.created_at >= ?
    GROUP BY g.thread_id ORDER BY votes DESC, g.created_at ASC LIMIT 1`),
  featureGame: db.prepare('UPDATE games SET featured = 1 WHERE guild_id = ? AND source_url = ?'),
  getSetting: db.prepare('SELECT value FROM settings WHERE key = ?'),
  setSetting: db.prepare('INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value')
};

export function getSetting(key, fallback = '') {
  return statements.getSetting.get(key)?.value ?? fallback;
}
export function setSetting(key, value) {
  statements.setSetting.run(key, String(value));
}

export function mondayUtcStart(now = new Date()) {
  const date = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const day = date.getUTCDay();
  date.setUTCDate(date.getUTCDate() - ((day + 6) % 7));
  return date.getTime();
}
