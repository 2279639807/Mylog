import type { FastifyInstance } from 'fastify';
import { createHash, randomInt } from 'node:crypto';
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
import { mailReady, sendMail } from '../mail.js';
import { consumeToken, issueToken, pruneTokens } from '../tokens.js';

/** 用户名只接受 11 位手机号或邮箱 */
const PHONE_RE = /^1[3-9]\d{9}$/;
const EMAIL_RE = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/;
const PASSWORD_MSG = '密码至少 8 位，且要同时包含字母和数字';

/** 站点地址：邮件里的链接跳回前端 */
const SITE_URL = (process.env.SITE_URL || 'http://localhost:5173').replace(/\/+$/, '');

function resetMail(token: string) {
  const link = `${SITE_URL}/reset?token=${encodeURIComponent(token)}`;
  return {
    subject: 'welog · 重置密码',
    text:
      `有人在 welog 申请重置这个邮箱的密码。\n\n` +
      `30 分钟内点开下面的链接设置新密码：\n${link}\n\n` +
      `如果不是你操作的，忽略这封邮件就行，密码不会变。`,
    html:
      `<div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;line-height:1.8;color:#2a4157">` +
      `<p>有人在 <b>welog</b> 申请重置这个邮箱的密码。</p>` +
      `<p>30 分钟内点开下面的按钮设置新密码：</p>` +
      `<p><a href="${link}" style="display:inline-block;padding:10px 18px;border-radius:12px;background:#4fc3e3;color:#fff;text-decoration:none">设置新密码</a></p>` +
      `<p style="color:#8398ab;font-size:12px">链接打不开就复制：${link}</p>` +
      `<p style="color:#8398ab;font-size:12px">如果不是你操作的，忽略这封邮件就行，密码不会变。</p>` +
      `</div>`,
  };
}

function verifyMail(token: string) {
  const link = `${SITE_URL}/verify-email?token=${encodeURIComponent(token)}`;
  return {
    subject: 'welog · 验证邮箱',
    text:
      `点开下面的链接，把这个邮箱绑定到你的 welog 账号：\n${link}\n\n` +
      `链接 24 小时内有效。如果不是你操作的，忽略这封邮件就行。`,
    html:
      `<div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;line-height:1.8;color:#2a4157">` +
      `<p>点下面的按钮，把这个邮箱绑定到你的 <b>welog</b> 账号：</p>` +
      `<p><a href="${link}" style="display:inline-block;padding:10px 18px;border-radius:12px;background:#4fc3e3;color:#fff;text-decoration:none">验证邮箱</a></p>` +
      `<p style="color:#8398ab;font-size:12px">链接 24 小时内有效。如果不是你操作的，忽略这封邮件就行。</p>` +
      `</div>`,
  };
}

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

function codeHash(code: string): string {
  return createHash('sha256').update(code).digest('hex');
}

function registerCodeMail(code: string) {
  return {
    subject: 'welog · 注册验证码',
    text:
      `你的 welog 注册验证码是：${code}\n\n` +
      `10 分钟内有效，只能使用一次。\n如果不是你操作的，忽略这封邮件就行。`,
    html:
      `<div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;line-height:1.8;color:#2a4157">` +
      `<p>你的 <b>welog</b> 注册验证码是：</p>` +
      `<p style="font-size:26px;font-weight:700;letter-spacing:6px;color:#2f9ec4">${code}</p>` +
      `<p style="color:#8398ab;font-size:12px">10 分钟内有效，只能使用一次。如果不是你操作的，忽略这封邮件就行。</p>` +
      `</div>`,
  };
}

/** 校验并作废注册验证码；错的次数超过 5 次就作废 */
function consumeEmailCode(email: string, code: string): boolean {
  const row = db
    .prepare(
      `SELECT id, code_hash AS hash, attempts FROM email_codes
       WHERE email = ? AND used_at IS NULL AND expires_at > datetime('now')
       ORDER BY id DESC LIMIT 1`
    )
    .get(email) as { id: number; hash: string; attempts: number } | undefined;
  if (!row || row.attempts >= 5) return false;

  if (row.hash !== codeHash(code)) {
    db.prepare('UPDATE email_codes SET attempts = attempts + 1 WHERE id = ?').run(row.id);
    return false;
  }
  db.prepare("UPDATE email_codes SET used_at = datetime('now') WHERE id = ?").run(row.id);
  return true;
}

export async function authRoutes(app: FastifyInstance) {
  /* 图形验证码：前端渲染 SVG，答案只存在服务端内存里，5 分钟过期、一次性 */
  app.get('/api/auth/captcha', async () => createCaptcha());

  /* 注册发邮箱验证码：同一邮箱 60 秒一次，同一 IP 每小时 10 次 */
  app.post('/api/auth/email-code', async (req, reply) => {
    if (!rateLimit(`mailcode:ip:${req.ip}`, 10, 60 * 60 * 1000)) {
      return reply.code(429).send({ error: '发送太频繁了，过一会儿再试' });
    }

    const body = (req.body ?? {}) as { email?: string };
    const email = String(body.email ?? '').trim().toLowerCase();
    if (!EMAIL_RE.test(email)) return reply.code(400).send({ error: '邮箱格式不正确' });

    if (!rateLimit(`mailcode:mail:${email}`, 1, 60 * 1000)) {
      return reply.code(429).send({ error: '这个邮箱刚发过，60 秒后再试' });
    }

    const taken = db.prepare('SELECT 1 FROM users WHERE email = ?').get(email);
    if (taken) return reply.code(409).send({ error: '这个邮箱已经绑定过账号了' });

    if (!mailReady && process.env.NODE_ENV === 'production') {
      return reply.code(503).send({ error: '站点还没配置发信服务，暂时不能注册' });
    }

    const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
    db.prepare('DELETE FROM email_codes WHERE email = ? AND used_at IS NULL').run(email);
    db.prepare(
      `INSERT INTO email_codes (email, code_hash, expires_at)
       VALUES (?, ?, datetime('now', '+10 minutes'))`
    ).run(email, codeHash(code));

    try {
      await sendMail({ to: email, ...registerCodeMail(code) });
    } catch (e) {
      req.log.error(e, 'send register code failed');
      return reply.code(502).send({ error: '验证码发送失败，稍后再试' });
    }
    return { ok: true };
  });

  app.post('/api/auth/register', async (req, reply) => {
    if (!rateLimit(`register:${req.ip}`, 8, 60 * 60 * 1000)) {
      return reply.code(429).send({ error: '注册太频繁了，过一会儿再试' });
    }

    const body = (req.body ?? {}) as {
      username?: string;
      password?: string;
      displayName?: string;
      email?: string;
      emailCode?: string;
      captchaId?: string;
      captchaCode?: string;
    };
    const username = (body.username ?? '').trim();
    const password = body.password ?? '';
    const email = String(body.email ?? '').trim().toLowerCase();
    const emailCode = String(body.emailCode ?? '').trim();

    if (!checkCaptcha(body.captchaId, body.captchaCode)) {
      return reply.code(400).send({ error: '验证码不正确' });
    }
    // 注册只收 11 位手机号；邮箱作为「已验证邮箱」单独填写
    if (!PHONE_RE.test(username)) {
      return reply.code(400).send({ error: '注册需要填写 11 位手机号' });
    }
    const pErr = passwordError(password);
    if (pErr) return reply.code(400).send({ error: pErr });
    if (!EMAIL_RE.test(email)) return reply.code(400).send({ error: '请填写正确的邮箱' });
    if (!/^\d{6}$/.test(emailCode)) {
      return reply.code(400).send({ error: '请填写 6 位邮箱验证码' });
    }

    const exists = db.prepare('SELECT id FROM users WHERE username = ?').get(username);
    if (exists) return reply.code(409).send({ error: '这个手机号已经注册过了' });

    if (db.prepare('SELECT 1 FROM users WHERE email = ?').get(email)) {
      return reply.code(409).send({ error: '这个邮箱已经绑定过账号了' });
    }

    if (!consumeEmailCode(email, emailCode)) {
      return reply.code(400).send({ error: '邮箱验证码不正确或已过期' });
    }

    let info;
    try {
      info = db
        .prepare(
          `INSERT INTO users (username, password_hash, display_name, email, email_verified_at)
           VALUES (?, ?, ?, ?, datetime('now'))`
        )
        .run(username, hashPassword(password), (body.displayName ?? '').trim() || username, email);
    } catch {
      // 并发下唯一索引兜底
      return reply.code(409).send({ error: '手机号或邮箱已经被使用了' });
    }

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

  /* ---------- 忘记密码：发重置邮件 ---------- */
  app.post('/api/auth/forgot', async (req, reply) => {
    if (!rateLimit(`forgot:${req.ip}`, 5, 60 * 60 * 1000)) {
      return reply.code(429).send({ error: '操作太频繁了，过一会儿再试' });
    }

    const body = (req.body ?? {}) as {
      email?: string;
      captchaId?: string;
      captchaCode?: string;
    };
    if (!checkCaptcha(body.captchaId, body.captchaCode)) {
      return reply.code(400).send({ error: '验证码不正确' });
    }

    const email = String(body.email ?? '').trim().toLowerCase();
    if (!EMAIL_RE.test(email)) {
      return reply.code(400).send({ error: '邮箱格式不正确' });
    }

    // 同一邮箱 1 分钟最多一封，防止被当成发信机
    if (rateLimit(`forgot:mail:${email}`, 1, 60 * 1000)) {
      const row = db
        .prepare('SELECT id FROM users WHERE email = ? AND email_verified_at IS NOT NULL')
        .get(email) as { id: number } | undefined;
      if (row) {
        try {
          pruneTokens();
          const raw = issueToken(row.id, 'reset_password', email);
          await sendMail({ to: email, ...resetMail(raw) });
        } catch (e) {
          req.log.error(e, 'send reset mail failed');
        }
      }
    }

    // 不管邮箱存不存在都返回同样结果，避免被用来探测账号
    return { ok: true };
  });

  /* ---------- 用邮件里的链接重置密码 ---------- */
  app.post('/api/auth/reset', async (req, reply) => {
    if (!rateLimit(`reset:${req.ip}`, 10, 60 * 60 * 1000)) {
      return reply.code(429).send({ error: '操作太频繁了，过一会儿再试' });
    }

    const body = (req.body ?? {}) as { token?: string; password?: string };
    const pErr = passwordError(body.password ?? '');
    if (pErr) return reply.code(400).send({ error: pErr });

    const row = consumeToken(body.token, 'reset_password');
    if (!row) {
      return reply.code(400).send({ error: '链接无效或已过期，请重新获取' });
    }

    db.prepare('UPDATE users SET password_hash = ?, session_id = NULL WHERE id = ?').run(
      hashPassword(body.password as string),
      row.userId
    );
    db.prepare("DELETE FROM auth_tokens WHERE user_id = ? AND kind = 'reset_password'").run(
      row.userId
    );
    // 密码变了，所有设备都下线
    closeUserSockets(row.userId);
    return { ok: true };
  });

  /* ---------- 绑定 / 更换邮箱：先发验证邮件 ---------- */
  app.post('/api/me/email', async (req, reply) => {
    const uid = currentUserId(req);
    if (!uid) return reply.code(401).send({ error: '请先登录' });
    if (!rateLimit(`bindmail:${uid}`, 5, 60 * 60 * 1000)) {
      return reply.code(429).send({ error: '发信太频繁了，过一会儿再试' });
    }

    const body = (req.body ?? {}) as { email?: string };
    const email = String(body.email ?? '').trim().toLowerCase();
    if (!EMAIL_RE.test(email)) {
      return reply.code(400).send({ error: '邮箱格式不正确' });
    }

    const taken = db
      .prepare('SELECT id FROM users WHERE email = ? AND id <> ?')
      .get(email, uid) as { id: number } | undefined;
    if (taken) return reply.code(409).send({ error: '这个邮箱已经绑定到其他账号了' });

    if (!mailReady && process.env.NODE_ENV === 'production') {
      return reply.code(503).send({ error: '站点还没配置发信服务，暂时不能绑定邮箱' });
    }

    try {
      pruneTokens();
      const raw = issueToken(uid, 'verify_email', email);
      await sendMail({ to: email, ...verifyMail(raw) });
    } catch (e) {
      req.log.error(e, 'send verify mail failed');
      return reply.code(502).send({ error: '验证邮件发送失败，稍后再试' });
    }

    return { ok: true, email };
  });

  /* ---------- 点邮件里的链接完成绑定（POST：防止邮件扫描器预取链接把 token 用掉） ---------- */
  app.post('/api/auth/verify-email', async (req, reply) => {
    const token = (req.body as any)?.token;
    const row = consumeToken(token, 'verify_email');
    if (!row || !row.email) {
      return reply.code(400).send({ error: '链接无效或已过期' });
    }

    const taken = db
      .prepare('SELECT id FROM users WHERE email = ? AND id <> ?')
      .get(row.email, row.userId) as { id: number } | undefined;
    if (taken) {
      return reply.code(409).send({ error: '这个邮箱已经绑定到其他账号了' });
    }

    db.prepare("UPDATE users SET email = ?, email_verified_at = datetime('now') WHERE id = ?").run(
      row.email,
      row.userId
    );
    return { ok: true, email: row.email };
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
