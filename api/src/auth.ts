import type { FastifyReply, FastifyRequest } from 'fastify';
import { randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { db } from './db.js';
import { parseSocials } from './socials.js';

const SECRET =
  process.env.JWT_SECRET ||
  (process.env.NODE_ENV === 'production'
    ? (() => {
        throw new Error('生产环境必须设置 JWT_SECRET（docker-compose 的 .env 里配置）');
      })()
    : 'welog-dev-secret-change-me');
export const COOKIE = 'welog_token';
const MAX_AGE = 60 * 60 * 24 * 30; // 30 天

export function hashPassword(plain: string): string {
  return bcrypt.hashSync(plain, 10);
}

export function checkPassword(plain: string, hash: string): boolean {
  return bcrypt.compareSync(plain, hash);
}

/**
 * token 里带一个 session id，和 users.session_id 对比。
 * 同一个账号在新设备登录时会覆盖 session_id，旧设备的 token 立刻失效（被挤下线）。
 */
export function startSession(userId: number): string {
  const sid = randomUUID();
  db.prepare('UPDATE users SET session_id = ? WHERE id = ?').run(sid, userId);
  return sid;
}

export function signToken(userId: number, sid: string): string {
  return jwt.sign({ uid: userId, sid }, SECRET, { expiresIn: '30d' });
}

export function verifyToken(token: string): { uid: number; sid: string } | null {
  try {
    const payload = jwt.verify(token, SECRET) as { uid?: unknown; sid?: unknown };
    if (typeof payload?.uid !== 'number' || typeof payload?.sid !== 'string') return null;
    return { uid: payload.uid, sid: payload.sid };
  } catch {
    return null;
  }
}

/** token 有效且还是当前会话，才认这个用户 */
export function userIdFromToken(token: string | null): number | null {
  if (!token) return null;
  const t = verifyToken(token);
  if (!t) return null;
  const row = db.prepare('SELECT session_id AS sid FROM users WHERE id = ?').get(t.uid) as any;
  if (!row || row.sid !== t.sid) return null;
  return t.uid;
}

export function setAuthCookie(reply: FastifyReply, token: string): void {
  reply.setCookie(COOKIE, token, {
    path: '/',
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    maxAge: MAX_AGE,
  });
}

export function clearAuthCookie(reply: FastifyReply): void {
  reply.clearCookie(COOKIE, { path: '/' });
}

export function tokenFromRequest(req: FastifyRequest): string | null {
  const c = (req as any).cookies?.[COOKIE] as string | undefined;
  return c ?? null;
}

export function currentUserId(req: FastifyRequest): number | null {
  return userIdFromToken(tokenFromRequest(req));
}

/** 拿到当前登录用户（未登录返回 null） */
export function me(req: FastifyRequest) {
  const uid = currentUserId(req);
  if (!uid) return null;
  const row = db
    .prepare(
      `SELECT id, username, display_name AS displayName, bio, avatar, socials,
              avatar_ring AS avatarRing, title, created_at AS createdAt,
              email, email_verified_at AS emailVerifiedAt
       FROM users WHERE id = ?`
    )
    .get(uid) as any;
  if (!row) return null;
  return {
    ...row,
    email: row.email ?? null,
    emailVerified: !!row.emailVerifiedAt,
    socials: parseSocials(row.socials),
    avatarRing: !!row.avatarRing,
  };
}
