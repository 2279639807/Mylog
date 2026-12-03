import { createHash, randomBytes } from 'node:crypto';
import { db } from './db.js';

export type TokenKind = 'reset_password' | 'verify_email';

const TTL_MINUTES: Record<TokenKind, number> = {
  reset_password: 30,
  verify_email: 24 * 60,
};

export function hashToken(raw: string): string {
  return createHash('sha256').update(raw).digest('hex');
}

/**
 * 生成一次性 token：数据库里只存哈希，原文只出现在邮件链接里。
 * 同一用户同一用途只保留最新一条，旧链接立即失效。
 */
export function issueToken(userId: number, kind: TokenKind, email: string | null = null): string {
  const raw = randomBytes(32).toString('base64url');
  db.prepare('DELETE FROM auth_tokens WHERE user_id = ? AND kind = ?').run(userId, kind);
  db.prepare(
    `INSERT INTO auth_tokens (user_id, kind, token_hash, email, expires_at)
     VALUES (?, ?, ?, ?, datetime('now', ?))`
  ).run(userId, kind, hashToken(raw), email, `+${TTL_MINUTES[kind]} minutes`);
  return raw;
}

/** 校验并作废 token：返回 null 表示无效 / 过期 / 已用过 */
export function consumeToken(raw: unknown, kind: TokenKind) {
  const token = typeof raw === 'string' ? raw.trim() : '';
  if (!token || token.length > 200) return null;

  const row = db
    .prepare(
      `SELECT id, user_id AS userId, email
       FROM auth_tokens
       WHERE token_hash = ? AND kind = ? AND used_at IS NULL AND expires_at > datetime('now')`
    )
    .get(hashToken(token), kind) as
    | { id: number; userId: number; email: string | null }
    | undefined;
  if (!row) return null;

  db.prepare("UPDATE auth_tokens SET used_at = datetime('now') WHERE id = ?").run(row.id);
  return row;
}

/** 顺手清理过期 / 已用记录 */
export function pruneTokens(): void {
  db.prepare(
    "DELETE FROM auth_tokens WHERE used_at IS NOT NULL OR expires_at <= datetime('now')"
  ).run();
}
