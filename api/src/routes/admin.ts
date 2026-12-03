import type { FastifyInstance } from 'fastify';
import { db } from '../db.js';
import { currentUserId } from '../auth.js';
import { isSiteOwner } from './site.js';
import { maskUsername } from '../users.js';
import { closeUserSockets } from '../presence.js';

/**
 * 站长后台：只有站点所有者能进。
 * 目前只做「看所有用户 + 强制注销」，删除会按外键级联清掉文章 / 好友 / 消息 / 照片 / 歌。
 */
export async function adminRoutes(app: FastifyInstance) {
  app.get('/api/admin/users', async (req, reply) => {
    const uid = currentUserId(req);
    if (!isSiteOwner(uid)) return reply.code(403).send({ error: '只有站长可以访问' });

    const rows = db
      .prepare(
        `SELECT u.id, u.username, u.display_name AS displayName, u.avatar,
                u.created_at AS createdAt, u.email,
                (SELECT COUNT(*) FROM posts p
                  WHERE p.user_id = u.id AND p.status = 'published' AND p.hidden = 0) AS posts,
                (SELECT COUNT(*) FROM friendships f
                  WHERE (f.user_id = u.id OR f.friend_id = u.id) AND f.status = 'accepted') AS friends
         FROM users u
         ORDER BY u.id DESC`
      )
      .all() as any[];

    return {
      users: rows.map((r) => ({
        id: r.id,
        username: maskUsername(r.username),
        displayName: r.displayName ?? r.username,
        avatar: r.avatar ?? null,
        createdAt: r.createdAt,
        posts: r.posts,
        friends: r.friends,
        email: r.email ? maskUsername(r.email) : null,
        isOwner: r.id === uid,
      })),
    };
  });

  app.delete('/api/admin/users/:id', async (req, reply) => {
    const uid = currentUserId(req);
    if (!isSiteOwner(uid)) return reply.code(403).send({ error: '只有站长可以操作' });

    const id = Number((req.params as any).id);
    if (!id) return reply.code(400).send({ error: '参数不正确' });
    if (id === uid) return reply.code(400).send({ error: '不能注销自己的账号' });

    const row = db.prepare('SELECT id FROM users WHERE id = ?').get(id);
    if (!row) return reply.code(404).send({ error: '用户不存在' });

    db.prepare('DELETE FROM users WHERE id = ?').run(id);
    // 如果删的是站长自己的号（正常到不了这里），顺手释放站点所有权
    db.prepare('UPDATE site SET owner_id = NULL WHERE owner_id = ?').run(id);
    closeUserSockets(id);
    return { ok: true };
  });
}
