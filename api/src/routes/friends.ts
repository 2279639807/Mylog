import type { FastifyInstance } from 'fastify';
import { db, isFriend } from '../db.js';
import { currentUserId } from '../auth.js';
import { isOnline, sendTo } from '../presence.js';
import { maskUsername } from '../users.js';

const friendSelect = `
  u.id, u.username, u.display_name AS displayName, u.bio, u.avatar
`;

/** 手机号 / 邮箱用户名不直接公开 */
function publicUser(r: any) {
  return { ...r, username: maskUsername(r.username) };
}

/** 推送好友事件时带上的「我」的公开信息 */
function whoAmI(uid: number) {
  return db
    .prepare('SELECT id, display_name AS displayName, avatar FROM users WHERE id = ?')
    .get(uid);
}

export async function friendRoutes(app: FastifyInstance) {
  /* 好友列表 + 在线状态 */
  app.get('/api/friends', async (req, reply) => {
    const uid = currentUserId(req);
    if (!uid) return reply.code(401).send({ error: '请先登录' });

    const rows = db
      .prepare(
        `SELECT ${friendSelect}
         FROM friendships f
         JOIN users u ON u.id = CASE WHEN f.user_id = ? THEN f.friend_id ELSE f.user_id END
         WHERE f.status = 'accepted' AND (f.user_id = ? OR f.friend_id = ?)
         ORDER BY u.display_name`
      )
      .all(uid, uid, uid) as any[];

    return { friends: rows.map((r) => ({ ...publicUser(r), online: isOnline(r.id) })) };
  });

  /* 收到的好友申请 */
  app.get('/api/friends/requests', async (req, reply) => {
    const uid = currentUserId(req);
    if (!uid) return reply.code(401).send({ error: '请先登录' });

    const rows = db
      .prepare(
        `SELECT f.id AS requestId, ${friendSelect}, f.created_at AS createdAt
         FROM friendships f JOIN users u ON u.id = f.user_id
         WHERE f.friend_id = ? AND f.status = 'pending'
         ORDER BY f.id DESC`
      )
      .all(uid) as any[];

    return { requests: rows.map(publicUser) };
  });

  /* 发起申请 */
  app.post('/api/friends/request', async (req, reply) => {
    const uid = currentUserId(req);
    if (!uid) return reply.code(401).send({ error: '请先登录' });
    const targetId = Number((req.body as any)?.userId);
    if (!targetId || targetId === uid) return reply.code(400).send({ error: '参数不正确' });
    if (!db.prepare('SELECT 1 FROM users WHERE id = ?').get(targetId)) {
      return reply.code(404).send({ error: '用户不存在' });
    }

    const existing = db
      .prepare(
        `SELECT id, user_id, status FROM friendships
         WHERE (user_id = ? AND friend_id = ?) OR (user_id = ? AND friend_id = ?)`
      )
      .get(uid, targetId, targetId, uid) as any;

    if (existing) {
      // 对方已经申请过我 → 直接互加
      if (existing.status === 'pending' && existing.user_id === targetId) {
        db.prepare("UPDATE friendships SET status = 'accepted' WHERE id = ?").run(existing.id);
        sendTo(targetId, { type: 'friend_accepted', by: whoAmI(uid) });
        return { ok: true, accepted: true };
      }
      return reply.code(409).send({ error: '已经是好友，或申请已存在' });
    }

    db.prepare('INSERT INTO friendships (user_id, friend_id) VALUES (?, ?)').run(uid, targetId);
    // 实时推给对方：在线的话立刻弹提示，不用刷新
    sendTo(targetId, { type: 'friend_request', from: whoAmI(uid) });
    return { ok: true };
  });

  /* 接受申请 */
  app.post('/api/friends/accept', async (req, reply) => {
    const uid = currentUserId(req);
    if (!uid) return reply.code(401).send({ error: '请先登录' });
    const requestId = Number((req.body as any)?.requestId);
    const row = db
      .prepare(
        "SELECT id, user_id AS requesterId FROM friendships WHERE id = ? AND friend_id = ? AND status = 'pending'"
      )
      .get(requestId, uid) as any;
    if (!row) return reply.code(404).send({ error: '申请不存在' });
    db.prepare("UPDATE friendships SET status = 'accepted' WHERE id = ?").run(requestId);
    sendTo(row.requesterId, { type: 'friend_accepted', by: whoAmI(uid) });
    return { ok: true };
  });

  /* 删除好友 / 忽略申请 */
  app.delete('/api/friends/:id', async (req, reply) => {
    const uid = currentUserId(req);
    if (!uid) return reply.code(401).send({ error: '请先登录' });
    const id = Number((req.params as any).id);
    const info = db
      .prepare('DELETE FROM friendships WHERE id = ? AND (user_id = ? OR friend_id = ?)')
      .run(id, uid, uid);
    if (!info.changes) return reply.code(404).send({ error: '不存在' });
    return { ok: true };
  });

  /* 搜索用户 */
  app.get('/api/users/search', async (req, reply) => {
    const uid = currentUserId(req);
    if (!uid) return reply.code(401).send({ error: '请先登录' });
    const q = String((req.query as any).q ?? '').trim();
    if (!q) return { users: [] };

    const rows = db
      .prepare(
        `SELECT ${friendSelect} FROM users u
         WHERE u.id != ? AND (u.username LIKE ? OR u.display_name LIKE ?)
         LIMIT 10`
      )
      .all(uid, `%${q}%`, `%${q}%`) as any[];

    return {
      users: rows.map((r) => ({
        ...publicUser(r),
        isFriend: isFriend(uid, r.id),
        online: isOnline(r.id),
      })),
    };
  });
}
