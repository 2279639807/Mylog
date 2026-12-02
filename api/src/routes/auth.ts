import type { FastifyInstance } from 'fastify';
import { db } from '../db.js';
import {
  checkPassword,
  clearAuthCookie,
  currentUserId,
  hashPassword,
  me,
  setAuthCookie,
  signToken,
  startSession,
} from '../auth.js';
import { closeUserSockets } from '../presence.js';
import { checkCaptcha, createCaptcha, rateLimit } from '../captcha.js';
import { parseSocials } from '../socials.js';

/** 用户名只接受 11 位手机号或邮箱 */
const PHONE_RE = /^1[3-9]\d{9}$/;
const EMAIL_RE = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/;
const PASSWORD_MSG = '密码至少 8 位，且要同时包含字母和数字';

function usernameError(value: string): string | null {
  if (!value) return '请填写用户名';
  if (PHONE_RE.test(value)) return null;
  if (value.length <= 60 && EMAIL_RE.test(value)) return null;
  return '用户名需为 11 位手机号或邮箱地址';
}

function passwordError(value: string): string | null {
  if (value.length < 8) return PASSWORD_MSG;
  if (!/[A-Za-z]/.test(value) || !/\d/.test(value)) return PASSWORD_MSG;
  return null;
}

function publicUser(row: any) {
  return {
    id: row.id,
    username: row.username,
    displayName: row.display_name ?? row.username,
    bio: row.bio ?? '',
    avatar: row.avatar ?? null,
    socials: parseSocials(row.socials),
    avatarRing: !!row.avatar_ring,
    title: row.title ?? null,
  };
}

export async function authRoutes(app: FastifyInstance) {
  /* 图形验证码：前端渲染 SVG，答案只存在服务端内存里，5 分钟过期、一次性 */
  app.get('/api/auth/captcha', async () => createCaptcha());

  app.post('/api/auth/register', async (req, reply) => {
    if (!rateLimit(`register:${req.ip}`, 8, 60 * 60 * 1000)) {
      return reply.code(429).send({ error: '注册太频繁了，过一会儿再试' });
    }

    const body = (req.body ?? {}) as {
      username?: string;
      password?: string;
      displayName?: string;
      captchaId?: string;
      captchaCode?: string;
    };
    const username = (body.username ?? '').trim();
    const password = body.password ?? '';

    if (!checkCaptcha(body.captchaId, body.captchaCode)) {
      return reply.code(400).send({ error: '验证码不正确' });
    }
    const uErr = usernameError(username);
    if (uErr) return reply.code(400).send({ error: uErr });
    const pErr = passwordError(password);
    if (pErr) return reply.code(400).send({ error: pErr });

    const exists = db.prepare('SELECT id FROM users WHERE username = ?').get(username);
    if (exists) return reply.code(409).send({ error: '这个用户名已经被使用了' });

    const info = db
      .prepare('INSERT INTO users (username, password_hash, display_name) VALUES (?, ?, ?)')
      .run(username, hashPassword(password), (body.displayName ?? '').trim() || username);

    const uid = Number(info.lastInsertRowid);
    const sid = startSession(uid);
    setAuthCookie(reply, signToken(uid, sid));
    const row = db.prepare('SELECT * FROM users WHERE id = ?').get(uid);
    return { user: publicUser(row) };
  });

  app.post('/api/auth/login', async (req, reply) => {
    // 同一 IP 5 分钟内最多 10 次，压住暴力破解
    if (!rateLimit(`login:${req.ip}`, 10, 5 * 60 * 1000)) {
      return reply.code(429).send({ error: '尝试次数太多，请 5 分钟后再试' });
    }

    const body = (req.body ?? {}) as {
      username?: string;
      password?: string;
      captchaId?: string;
      captchaCode?: string;
    };

    if (!checkCaptcha(body.captchaId, body.captchaCode)) {
      return reply.code(400).send({ error: '验证码不正确' });
    }

    const username = (body.username ?? '').trim();
    const row = db.prepare('SELECT * FROM users WHERE username = ?').get(username) as any;
    if (!row || !checkPassword(body.password ?? '', row.password_hash)) {
      return reply.code(401).send({ error: '用户名或密码不正确' });
    }
    // 单会话：新登录会顶掉旧会话，旧设备的 cookie 和 WebSocket 立即失效
    const sid = startSession(row.id);
    closeUserSockets(row.id);
    setAuthCookie(reply, signToken(row.id, sid));
    return { user: publicUser(row) };
  });

  app.post('/api/auth/logout', async (req, reply) => {
    // 退出时把当前会话作废，旧 token 立刻失效（被偷了也用不了）
    const uid = currentUserId(req);
    if (uid) db.prepare('UPDATE users SET session_id = NULL WHERE id = ?').run(uid);
    clearAuthCookie(reply);
    return { ok: true };
  });

  app.get('/api/auth/me', async (req) => {
    const user = me(req);
    if (!user) return { user: null };
    return { user };
  });

  app.patch('/api/auth/me', async (req, reply) => {
    const uid = currentUserId(req);
    if (!uid) return reply.code(401).send({ error: '请先登录' });
    const body = (req.body ?? {}) as {
      displayName?: string;
      bio?: string;
      avatar?: string;
      username?: string;
      socials?: unknown;
    };

    if (body.username !== undefined) {
      const username = String(body.username).trim();
      const current = db.prepare('SELECT username FROM users WHERE id = ?').get(uid) as any;
      // 老账号（welog 之类）不改用户名时放行，改才校验格式
      if (username !== current?.username) {
        const uErr = usernameError(username);
        if (uErr) return reply.code(400).send({ error: uErr });
        const dup = db
          .prepare('SELECT id FROM users WHERE username = ? AND id != ?')
          .get(username, uid);
        if (dup) return reply.code(409).send({ error: '这个用户名已经被使用了' });
      }
      db.prepare('UPDATE users SET username = ? WHERE id = ?').run(username, uid);
    }

    db.prepare(
      `UPDATE users SET
         display_name = COALESCE(?, display_name),
         bio          = COALESCE(?, bio),
         avatar       = COALESCE(?, avatar)
       WHERE id = ?`
    ).run(body.displayName ?? null, body.bio ?? null, body.avatar ?? null, uid);

    if (body.socials !== undefined) {
      db.prepare('UPDATE users SET socials = ? WHERE id = ?').run(
        JSON.stringify(parseSocials(body.socials)),
        uid
      );
    }

    return { user: me(req) };
  });

  /* 注销账号（不可恢复）：会连带删除文章、好友关系、聊天记录 */
  app.post('/api/auth/delete-account', async (req, reply) => {
    const uid = currentUserId(req);
    if (!uid) return reply.code(401).send({ error: '请先登录' });

    const body = (req.body ?? {}) as { password?: string };
    const row = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(uid) as any;
    if (!row || !checkPassword(body.password ?? '', row.password_hash)) {
      return reply.code(400).send({ error: '密码不正确' });
    }

    const total = (db.prepare('SELECT COUNT(*) AS n FROM users').get() as any).n;
    if (total <= 1) {
      return reply.code(400).send({ error: '至少要保留一个账号，不能注销最后一个' });
    }

    db.prepare('DELETE FROM users WHERE id = ?').run(uid);
    // 如果是站长注销，把站点所有权释放，否则站点会变成没人能管
    db.prepare('UPDATE site SET owner_id = NULL WHERE owner_id = ?').run(uid);
    closeUserSockets(uid);
    clearAuthCookie(reply);
    return { ok: true };
  });

  /* 修改密码 */
  app.post('/api/auth/password', async (req, reply) => {
    const uid = currentUserId(req);
    if (!uid) return reply.code(401).send({ error: '请先登录' });

    const body = (req.body ?? {}) as { oldPassword?: string; newPassword?: string };
    const row = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(uid) as any;
    if (!row || !checkPassword(body.oldPassword ?? '', row.password_hash)) {
      return reply.code(400).send({ error: '当前密码不正确' });
    }
    if (!body.newPassword) {
      return reply.code(400).send({ error: '请填写新密码' });
    }
    const pErr = passwordError(body.newPassword);
    if (pErr) return reply.code(400).send({ error: pErr });

    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(
      hashPassword(body.newPassword),
      uid
    );
    return { ok: true };
  });
}
