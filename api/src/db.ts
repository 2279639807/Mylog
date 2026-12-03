import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';

const DB_PATH = process.env.DB_PATH || path.join(process.cwd(), 'data', 'welog.db');

fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });

/**
 * 用的是 Node 22.5+ 内置的 node:sqlite，不需要编译原生模块，
 * Windows 本地开发也不用装 VS Build Tools。
 */
export const db = new DatabaseSync(DB_PATH);

db.exec('PRAGMA journal_mode = WAL');
db.exec('PRAGMA foreign_keys = ON');
db.exec('PRAGMA busy_timeout = 5000');

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  username      TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  display_name  TEXT,
  bio           TEXT,
  avatar        TEXT,
  email         TEXT,
  email_verified_at TEXT,
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS posts (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title      TEXT NOT NULL,
  content    TEXT NOT NULL DEFAULT '',
  status     TEXT NOT NULL DEFAULT 'published',
  slug       TEXT,
  excerpt    TEXT,
  cover      TEXT,
  tags       TEXT,
  category   TEXT DEFAULT '未分类',
  published_at TEXT,
  hidden     INTEGER NOT NULL DEFAULT 0,
  attachments TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS likes (
  post_id    INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (post_id, user_id)
);

CREATE TABLE IF NOT EXISTS friendships (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  friend_id  INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status     TEXT NOT NULL DEFAULT 'pending',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (user_id, friend_id)
);

CREATE TABLE IF NOT EXISTS messages (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  sender_id   INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  receiver_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  content     TEXT NOT NULL,
  read_at     TEXT,
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS photos (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  url        TEXT NOT NULL,
  caption    TEXT,
  x          REAL,
  y          REAL,
  rotate     REAL,
  note       TEXT,
  note_at    TEXT,
  z          INTEGER,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_posts_created ON posts (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_messages_pair ON messages (sender_id, receiver_id, id);
CREATE INDEX IF NOT EXISTS idx_messages_recv ON messages (receiver_id, read_at);

CREATE TABLE IF NOT EXISTS songs (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title      TEXT NOT NULL,
  url        TEXT NOT NULL,
  size       INTEGER,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_songs_user ON songs (user_id, id);

/* 每日签到：一人一天一条，10 积分 */
CREATE TABLE IF NOT EXISTS checkins (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  date       TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (user_id, date)
);

/* 积分商店的兑换记录 */
CREATE TABLE IF NOT EXISTS redemptions (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  item       TEXT NOT NULL,
  cost       INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

/* 邮箱验证 / 重置密码的一次性令牌：只存 sha256，原文只出现在邮件链接里 */
CREATE TABLE IF NOT EXISTS auth_tokens (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind       TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  email      TEXT,
  expires_at TEXT NOT NULL,
  used_at    TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_auth_tokens_user ON auth_tokens (user_id, kind);

/* 注册邮箱验证码：只存哈希，10 分钟过期，最多试 5 次 */
CREATE TABLE IF NOT EXISTS email_codes (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  email      TEXT NOT NULL,
  code_hash  TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  attempts   INTEGER NOT NULL DEFAULT 0,
  used_at    TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_email_codes_email ON email_codes (email, id);
`);

/* ---------------- 轻量迁移：给老库补字段 ---------------- */
{
  const existing = new Set(
    (db.prepare('PRAGMA table_info(posts)').all() as { name: string }[]).map((c) => c.name)
  );
  const addColumn = (name: string, ddl: string) => {
    if (!existing.has(name)) db.exec(`ALTER TABLE posts ADD COLUMN ${ddl}`);
  };
  addColumn('slug', 'slug TEXT');
  addColumn('excerpt', 'excerpt TEXT');
  addColumn('cover', 'cover TEXT');
  addColumn('tags', 'tags TEXT');
  addColumn('category', "category TEXT DEFAULT '未分类'");
  addColumn('published_at', 'published_at TEXT');
  addColumn('hidden', 'hidden INTEGER NOT NULL DEFAULT 0');
  addColumn('attachments', 'attachments TEXT');
  db.exec(
    'CREATE UNIQUE INDEX IF NOT EXISTS idx_posts_slug ON posts (slug) WHERE slug IS NOT NULL'
  );
}

/* 老库补字段：照片墙的拖动位置 / 旋转 / 备注 / 叠放层级 */
{
  const cols = new Set(
    (db.prepare('PRAGMA table_info(photos)').all() as { name: string }[]).map((c) => c.name)
  );
  const add = (name: string, ddl: string) => {
    if (!cols.has(name)) db.exec(`ALTER TABLE photos ADD COLUMN ${ddl}`);
  };
  add('x', 'x REAL');
  add('y', 'y REAL');
  add('rotate', 'rotate REAL');
  add('note', 'note TEXT');
  add('note_at', 'note_at TEXT');
  add('z', 'z INTEGER');
}

/* ---------------- 站点信息（单行表） ---------------- */
db.exec(`
CREATE TABLE IF NOT EXISTS site (
  id          INTEGER PRIMARY KEY CHECK (id = 1),
  name        TEXT NOT NULL DEFAULT 'welog',
  description TEXT NOT NULL DEFAULT '把想法写下来，和同好聊一聊',
  icp         TEXT,
  footer      TEXT,
  about       TEXT,
  socials     TEXT,
  background  TEXT,
  favicon     TEXT,
  owner_id    INTEGER,
  updated_at  TEXT NOT NULL DEFAULT (datetime('now'))
);
INSERT OR IGNORE INTO site (id) VALUES (1);
`);

/* 老库补字段：site / posts 的新列 */
{
  const siteCols = new Set(
    (db.prepare('PRAGMA table_info(site)').all() as { name: string }[]).map((c) => c.name)
  );
  if (!siteCols.has('socials')) db.exec('ALTER TABLE site ADD COLUMN socials TEXT');
  if (!siteCols.has('background')) db.exec('ALTER TABLE site ADD COLUMN background TEXT');
  if (!siteCols.has('owner_id')) db.exec('ALTER TABLE site ADD COLUMN owner_id INTEGER');
  if (!siteCols.has('favicon')) db.exec('ALTER TABLE site ADD COLUMN favicon TEXT');
  if (!siteCols.has('about')) db.exec('ALTER TABLE site ADD COLUMN about TEXT');

  const userCols = new Set(
    (db.prepare('PRAGMA table_info(users)').all() as { name: string }[]).map((c) => c.name)
  );
  if (!userCols.has('socials')) db.exec('ALTER TABLE users ADD COLUMN socials TEXT');
  if (!userCols.has('session_id')) db.exec('ALTER TABLE users ADD COLUMN session_id TEXT');
  if (!userCols.has('photo_bonus'))
    db.exec('ALTER TABLE users ADD COLUMN photo_bonus INTEGER NOT NULL DEFAULT 0');
  if (!userCols.has('avatar_ring'))
    db.exec('ALTER TABLE users ADD COLUMN avatar_ring INTEGER NOT NULL DEFAULT 0');
  if (!userCols.has('title')) db.exec('ALTER TABLE users ADD COLUMN title TEXT');
  if (!userCols.has('email')) db.exec('ALTER TABLE users ADD COLUMN email TEXT');
  if (!userCols.has('email_verified_at'))
    db.exec('ALTER TABLE users ADD COLUMN email_verified_at TEXT');

  // 一个邮箱只能绑一个账号（NULL 不参与唯一约束）
  db.exec(
    'CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email ON users (email) WHERE email IS NOT NULL'
  );

  const postCols = new Set(
    (db.prepare('PRAGMA table_info(posts)').all() as { name: string }[]).map((c) => c.name)
  );
  if (!postCols.has('cover_thumb')) db.exec('ALTER TABLE posts ADD COLUMN cover_thumb TEXT');
}

/* 社交按钮曾经是站点级的：如果站长自己还没设置，就把旧的搬到他名下 */
{
  const row = db
    .prepare(
      `SELECT s.owner_id AS ownerId, s.socials AS siteSocials, u.socials AS userSocials
       FROM site s LEFT JOIN users u ON u.id = s.owner_id WHERE s.id = 1`
    )
    .get() as any;
  if (row?.ownerId && row.siteSocials) {
    if (!row.userSocials) {
      try {
        const list = JSON.parse(String(row.siteSocials));
        if (Array.isArray(list) && list.length) {
          db.prepare('UPDATE users SET socials = ? WHERE id = ?').run(
            JSON.stringify(list),
            row.ownerId
          );
        }
      } catch {
        /* 旧数据坏了就跳过 */
      }
    }
    // 站点级别的社交按钮已经废弃，清掉，避免再被当成「通用按钮」
    db.prepare('UPDATE site SET socials = NULL WHERE id = 1').run();
  }
}

/* 站长账号被注销 / 不存在时，释放站点所有权，避免站点没人能管 */
db
  .prepare(
    `UPDATE site SET owner_id = NULL
     WHERE owner_id IS NOT NULL AND owner_id NOT IN (SELECT id FROM users)`
  )
  .run();

/* ---------------- 行类型 ---------------- */
export interface UserRow {
  id: number;
  username: string;
  password_hash: string;
  display_name: string | null;
  bio: string | null;
  avatar: string | null;
  socials: string | null;
  created_at: string;
}

export interface PostRow {
  id: number;
  user_id: number;
  title: string;
  content: string;
  status: string;
  created_at: string;
  updated_at: string;
}

/* ---------------- 统一的对外字段 ---------------- */
export const userSelect = `
  u.id, u.username, u.display_name AS displayName, u.bio, u.avatar, u.created_at AS createdAt
`;

export const postSelect = `
  p.id, p.title, p.content, p.status, p.slug, p.excerpt, p.cover, p.cover_thumb AS coverThumb,
  p.tags, p.category, p.published_at AS publishedAt, p.hidden, p.attachments,
  p.created_at AS createdAt, p.updated_at AS updatedAt,
  u.id AS authorId, u.username AS authorName, u.display_name AS authorDisplayName, u.avatar AS authorAvatar,
  u.socials AS authorSocials, u.title AS authorTitle, u.avatar_ring AS authorAvatarRing,
  (SELECT COUNT(*) FROM likes l WHERE l.post_id = p.id) AS likes
`;

export function excerptOf(md: string, len = 120): string {
  const plain = md
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[#>*_`~-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return plain.length > len ? plain.slice(0, len) + '…' : plain;
}

export function isFriend(a: number, b: number): boolean {
  const row = db
    .prepare(
      `SELECT 1 FROM friendships
       WHERE status = 'accepted' AND ((user_id = ? AND friend_id = ?) OR (user_id = ? AND friend_id = ?))`
    )
    .get(a, b, b, a);
  return !!row;
}

export function userIdsOfFriends(userId: number): number[] {
  const rows = db
    .prepare(
      `SELECT CASE WHEN user_id = ? THEN friend_id ELSE user_id END AS fid
       FROM friendships
       WHERE status = 'accepted' AND (user_id = ? OR friend_id = ?)`
    )
    .all(userId, userId, userId) as { fid: number }[];
  return rows.map((r) => r.fid);
}
