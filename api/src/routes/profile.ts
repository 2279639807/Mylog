import type { FastifyInstance } from 'fastify';
import { db, isFriend } from '../db.js';
import { currentUserId } from '../auth.js';
import { parseSocials } from '../socials.js';
import { maskUsername } from '../users.js';
import { isOnline, onlineCount, onlineIds } from '../presence.js';

export async function profileRoutes(app: FastifyInstance) {
  /* 当前在线的用户，首页「社区」的头像球用 */
  app.get('/api/online', async () => {
    const ids = onlineIds();
    const users = ids
      .slice(0, 12)
      .map((id) =>
        db
          .prepare(
            'SELECT id, username, display_name AS displayName, avatar FROM users WHERE id = ?'
          )
          .get(id)
      )
      .filter(Boolean);
    return { count: onlineCount(), users };
  });

  /* 用户名片：公开资料 + 文章 / 获赞 / 好友数 */
  app.get('/api/users/:id', async (req, reply) => {
    const id = Number((req.params as any).id);
    if (!id) return reply.code(400).send({ error: '参数不正确' });

    const row = db
      .prepare(
        `SELECT id, username, display_name AS displayName, bio, avatar, socials,
                avatar_ring AS avatarRing, title, created_at AS createdAt
         FROM users WHERE id = ?`
      )
      .get(id) as any;
    if (!row) return reply.code(404).send({ error: '用户不存在' });

    const uid = currentUserId(req);
    const count = (sql: string, ...args: any[]) => (db.prepare(sql).get(...args) as any).n as number;

    return {
      user: {
        ...row,
        username: maskUsername(row.username),
        avatarRing: !!row.avatarRing,
        title: row.title ?? null,
        socials: parseSocials(row.socials),
        online: isOnline(id),
        posts: count("SELECT COUNT(*) AS n FROM posts WHERE user_id = ? AND status = 'published'", id),
        likes: count(
          `SELECT COUNT(*) AS n FROM likes l JOIN posts p ON p.id = l.post_id
           WHERE p.user_id = ? AND p.status = 'published'`,
          id
        ),
        friends: count(
          `SELECT COUNT(*) AS n FROM friendships
           WHERE status = 'accepted' AND (user_id = ? OR friend_id = ?)`,
          id,
          id
        ),
        isFriend: !!uid && uid !== id && isFriend(uid, id),
      },
    };
  });
}
